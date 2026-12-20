import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable, UnsupportedMediaTypeException } from '@nestjs/common';
import type {
  EvidenceItem,
  EvidenceRequirement,
  LinkMaterialEvidenceRequest,
  UploadEvidenceFields,
  User,
} from '@greenforce/shared';
import { sha256Hex } from '../../common/hash.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import { ProjectsRepository, toEvidenceItem } from '../projects/projects.repository.js';
import { canonicalJson } from '../passport/fingerprint.js';
import { contentMatchesType, isAllowedMimeType } from './content-sniffing.js';
import { FileStorageService } from './file-storage.service.js';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface EvidenceDownload {
  fileName: string;
  mimeType: string;
  data: Buffer;
}

const EVIDENCE_INCLUDE = {
  uploadedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
} as const;

/** Keeps a readable, header-safe file name. */
const sanitiseFileName = (name: string) =>
  name
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .slice(0, 120) || 'evidence';

/**
 * Client-side evidence: upload, link a catalog material, remove and download. Verification is NOT here — only Green
 * Wave reviewers can verify or reject evidence (see SubmissionsService).
 */
@Injectable()
export class EvidenceService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly compliance: ComplianceService,
    private readonly repository: ProjectsRepository,
    private readonly storage: FileStorageService,
    private readonly audit: AuditService,
  ) {}

  /** Finds a requirement on a rule that currently applies; evidence for anything else is rejected. */
  private async requirementFor(projectId: string, user: User, ruleId: string, requirementKey: string) {
    const evaluation = await this.compliance.evaluateFor(projectId, user, 'write');
    const rule = evaluation.result.rules.find((entry) => entry.ruleId === ruleId);
    if (!rule || rule.applicability !== 'APPLIES') {
      throw new BadRequestException(`Rule ${ruleId} does not currently apply to this project`);
    }
    const entry = rule.evidence.find((candidate) => candidate.requirement.key === requirementKey);
    if (!entry) throw new BadRequestException(`Rule ${ruleId} has no requirement "${requirementKey}"`);
    return { evaluation, rule, requirement: entry.requirement };
  }

  async upload(
    user: User,
    projectId: string,
    fields: UploadEvidenceFields,
    file: UploadedFile | undefined,
  ): Promise<EvidenceItem> {
    if (!file) throw new BadRequestException('Attach a file in the "file" field');
    if (!isAllowedMimeType(file.mimetype)) {
      throw new UnsupportedMediaTypeException('Upload a PDF, PNG, JPEG, CSV, XLSX or DOCX file');
    }
    if (!contentMatchesType(file.mimetype, file.buffer)) {
      throw new UnsupportedMediaTypeException('File content does not match its declared type');
    }
    const { rule, requirement } = await this.requirementFor(
      projectId,
      user,
      fields.ruleId,
      fields.requirementKey,
    );

    const id = randomUUID();
    const storagePath = await this.storage.save(projectId, id, file.buffer);
    try {
      const row = await this.db.evidence.create({
        data: {
          id,
          projectId,
          ruleId: rule.ruleId,
          requirementKey: requirement.key,
          kind: requirement.kind,
          source: 'upload',
          fileName: sanitiseFileName(file.originalname),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          sha256: sha256Hex(file.buffer),
          storagePath,
          note: fields.note || null,
          uploadedById: user.id,
        },
        include: EVIDENCE_INCLUDE,
      });
      await this.audit.record(
        projectId,
        user.id,
        'evidence.uploaded',
        `${requirement.title} uploaded for ${rule.code}`,
        {
          data: { evidenceId: id, sha256: row.sha256 },
        },
      );
      return toEvidenceItem(row);
    } catch (error) {
      await this.storage.remove(storagePath);
      throw error;
    }
  }

  /** Uses a selected catalog material's EPD / product data as evidence; fingerprints the record it relied on. */
  async linkMaterial(
    user: User,
    projectId: string,
    request: LinkMaterialEvidenceRequest,
  ): Promise<EvidenceItem> {
    const { evaluation, rule, requirement } = await this.requirementFor(
      projectId,
      user,
      request.ruleId,
      request.requirementKey,
    );
    const material = evaluation.selected.find((entry) => entry.material.id === request.materialId)?.material;
    if (!material) throw new BadRequestException('Select the material for this project before linking it');
    assertMaterialSatisfies(requirement, material.category, material.epd?.valid ?? false);

    const record = canonicalJson({
      material: {
        id: material.id,
        name: material.name,
        manufacturer: material.manufacturer,
        category: material.category,
      },
      epd: material.epd,
      gwp: material.gwp,
      gwpUnit: material.gwpUnit,
      attributes: material.attributes,
      supplier: { name: material.supplier.name, result: material.supplier.result },
    });
    const label = requirement.kind === 'EPD' ? `EPD ${material.epd!.number}` : 'product data';
    const row = await this.db.evidence.create({
      data: {
        projectId,
        ruleId: rule.ruleId,
        requirementKey: requirement.key,
        kind: requirement.kind,
        source: 'catalog',
        fileName: `${material.name} — ${label}.json`,
        mimeType: 'application/json',
        sizeBytes: Buffer.byteLength(record),
        sha256: sha256Hex(record),
        materialId: material.id,
        note: `Linked from the GreenForce material catalog (${material.supplier.name}).`,
        uploadedById: user.id,
      },
      include: EVIDENCE_INCLUDE,
    });
    await this.audit.record(
      projectId,
      user.id,
      'evidence.linked',
      `${material.name} linked as ${requirement.title}`,
      {
        data: { evidenceId: row.id, materialId: material.id },
      },
    );
    return toEvidenceItem(row);
  }

  async remove(user: User, projectId: string, evidenceId: string): Promise<void> {
    await this.repository.findAccessible(projectId, user, 'write');
    await this.repository.findEvidence(projectId, evidenceId);
    const row = await this.db.evidence.delete({ where: { id: evidenceId } });
    if (row.storagePath) await this.storage.remove(row.storagePath);
    await this.audit.record(projectId, user.id, 'evidence.removed', `${row.fileName} removed`, {
      data: { evidenceId, sha256: row.sha256 },
    });
  }

  async download(user: User, projectId: string, evidenceId: string): Promise<EvidenceDownload> {
    await this.repository.findAccessible(projectId, user);
    const row = await this.repository.findEvidence(projectId, evidenceId);
    if (row.storagePath) {
      return {
        fileName: row.fileName,
        mimeType: row.mimeType,
        data: await this.storage.read(row.storagePath),
      };
    }
    // Catalog evidence: return the material record it was linked from.
    const selected = await this.repository.selectedMaterials(projectId);
    const material = selected.find((entry) => entry.material.id === row.materialId)?.material ?? null;
    return {
      fileName: row.fileName,
      mimeType: 'application/json',
      data: Buffer.from(JSON.stringify({ evidence: toEvidenceItem(row), material }, null, 2)),
    };
  }
}

function assertMaterialSatisfies(
  requirement: EvidenceRequirement,
  category: string,
  epdValid: boolean,
): void {
  if (!requirement.materialCategories?.some((allowed) => allowed === category)) {
    throw new BadRequestException(
      `"${requirement.title}" cannot be satisfied by a ${category.replace('_', ' ')} product`,
    );
  }
  if (requirement.kind === 'EPD' && !epdValid) {
    throw new BadRequestException('This material has no valid EPD to link');
  }
}
