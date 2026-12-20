import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  can,
  type EvidenceItem,
  type EvidenceKind,
  isStaff,
  type Jurisdiction,
  OPEN_SUBMISSION_STATUSES,
  type ProjectDetail,
  ProjectMeasurementsSchema,
  type ProjectReview,
  ProjectSetupSchema,
  type User,
} from '@greenforce/shared';
import type { Evidence, Project } from '../../generated/prisma/client.js';
import { dateOnly, todayIso } from '../../common/clock.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import type { EvaluationInput, RuleSignOffRecord } from '../compliance/engine/types.js';
import {
  MATERIAL_INCLUDE,
  type SelectedMaterial,
  toEngineMaterial,
  toSelectedMaterial,
} from '../materials/material-mapper.js';
import { toPropertyRecord } from '../properties/properties.service.js';
import {
  SUBMISSION_INCLUDE,
  type SubmissionWithRelations,
  toProjectReview,
} from '../submissions/submission-mapper.js';

export type ProjectRow = Project;
export type ProjectAccess = 'read' | 'write';

const EVIDENCE_INCLUDE = {
  uploadedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
} as const;

/** Data access for projects, the access rules around them, and the state the compliance engine evaluates. */
@Injectable()
export class ProjectsRepository {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  /**
   * The single access rule for projects:
   * - clients see their organisation's projects (others → 404, no existence leak) and may write with `project.edit`
   *   while no submission is open (409 while Green Wave reviews a locked snapshot);
   * - Green Wave staff may read every project but never edit one (403).
   */
  async findAccessible(projectId: string, user: User, access: ProjectAccess = 'read'): Promise<ProjectRow> {
    const row = await this.db.project.findUnique({ where: { id: projectId } });
    if (!row) throw new NotFoundException('Project not found');
    if (isStaff(user.role)) {
      if (access === 'write')
        throw new ForbiddenException('Green Wave staff review projects but do not edit them');
      return row;
    }
    if (row.organizationId !== user.organization.id) throw new NotFoundException('Project not found');
    if (access === 'write') {
      if (!can(user.role, 'project.edit'))
        throw new ForbiddenException('Your role does not allow this action');
      await this.assertUnlocked(row.id);
    }
    return row;
  }

  /** 409 while a submission is open: the reviewer must check exactly what the client sent. */
  async assertUnlocked(projectId: string): Promise<void> {
    const open = await this.db.submission.findFirst({
      where: { projectId, status: { in: [...OPEN_SUBMISSION_STATUSES] } },
      select: { number: true },
    });
    if (open) {
      throw new ConflictException(
        `The project is read-only while Green Wave reviews submission #${open.number}. Withdraw the submission to make changes.`,
      );
    }
  }

  listAccessible(user: User): Promise<ProjectRow[]> {
    return this.db.project.findMany({
      where: isStaff(user.role) ? {} : { organizationId: user.organization.id },
      orderBy: { updatedAt: 'desc' },
    });
  }

  latestSubmission(projectId: string): Promise<SubmissionWithRelations | null> {
    return this.db.submission.findFirst({
      where: { projectId },
      orderBy: { number: 'desc' },
      include: SUBMISSION_INCLUDE,
    });
  }

  async review(projectId: string): Promise<ProjectReview> {
    const [latest, verified] = await Promise.all([
      this.latestSubmission(projectId),
      this.db.passportSnapshot.findFirst({
        where: { projectId, status: 'VERIFIED' },
        orderBy: { version: 'desc' },
        select: { version: true },
      }),
    ]);
    return toProjectReview(latest, verified?.version ?? null);
  }

  async detail(row: ProjectRow): Promise<ProjectDetail> {
    const [property, organization, review] = await Promise.all([
      this.db.property.findUniqueOrThrow({ where: { id: row.propertyId } }),
      this.db.organization.findUniqueOrThrow({
        where: { id: row.organizationId },
        select: { id: true, name: true },
      }),
      this.review(row.id),
    ]);
    return {
      id: row.id,
      name: row.name,
      jurisdiction: row.jurisdiction as Jurisdiction,
      property: toPropertyRecord(property),
      setup: ProjectSetupSchema.parse(row.setup),
      measurements: ProjectMeasurementsSchema.parse(row.measurements),
      organization,
      review,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async evidenceFor(projectId: string): Promise<EvidenceItem[]> {
    const rows = await this.db.evidence.findMany({
      where: { projectId },
      include: EVIDENCE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toEvidenceItem);
  }

  async findEvidence(projectId: string, evidenceId: string): Promise<Evidence & EvidenceRelations> {
    const row = await this.db.evidence.findFirst({
      where: { id: evidenceId, projectId },
      include: EVIDENCE_INCLUDE,
    });
    if (!row) throw new NotFoundException('Evidence not found');
    return row;
  }

  async selectedMaterials(projectId: string, today = todayIso()): Promise<SelectedMaterial[]> {
    const rows = await this.db.projectMaterial.findMany({
      where: { projectId },
      include: {
        material: { include: MATERIAL_INCLUDE },
        replaces: { select: { id: true, name: true, gwp: true } },
      },
      orderBy: { selectedAt: 'asc' },
    });
    return rows.map((row) => toSelectedMaterial(row, today));
  }

  async ruleSignOffs(): Promise<Map<string, RuleSignOffRecord>> {
    const rows = await this.db.ruleSignOff.findMany({
      include: { signedOffBy: { select: { name: true } } },
      orderBy: { signedOffAt: 'asc' },
    });
    // Later sign-offs win, so the map holds the latest per rule.
    return new Map(
      rows.map((row) => [
        row.ruleId,
        {
          version: row.version,
          signedOffBy: row.signedOffBy.name,
          signedOffAt: row.signedOffAt.toISOString(),
          nextReviewAt: dateOnly(row.nextReviewAt),
        },
      ]),
    );
  }

  /** Everything the engine needs for one project, read in one place. */
  async evaluationInput(
    row: ProjectRow,
  ): Promise<{ input: EvaluationInput; detail: ProjectDetail; selected: SelectedMaterial[] }> {
    const today = todayIso();
    const [detail, items, selected, ruleSignOffs] = await Promise.all([
      this.detail(row),
      this.evidenceFor(row.id),
      this.selectedMaterials(row.id, today),
      this.ruleSignOffs(),
    ]);
    return {
      detail,
      selected,
      input: {
        projectId: row.id,
        setup: detail.setup,
        measurements: detail.measurements,
        property: { data: detail.property.data, overlays: detail.property.overlays },
        evidence: items,
        selectedMaterials: selected.map(toEngineMaterial),
        ruleSignOffs,
        today,
      },
    };
  }

  async touch(projectId: string): Promise<void> {
    await this.db.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  }
}

type EvidenceRelations = { uploadedBy: { name: string }; reviewedBy: { name: string } | null };

export function toEvidenceItem(row: Evidence & EvidenceRelations): EvidenceItem {
  return {
    id: row.id,
    ruleId: row.ruleId,
    requirementKey: row.requirementKey,
    kind: row.kind as EvidenceKind,
    source: row.source as EvidenceItem['source'],
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    note: row.note,
    materialId: row.materialId,
    reviewStatus: row.reviewStatus,
    reviewNote: row.reviewNote,
    reviewedBy: row.reviewedBy?.name ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    uploadedBy: row.uploadedBy.name,
    createdAt: row.createdAt.toISOString(),
  };
}
