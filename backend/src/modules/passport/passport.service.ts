import { GoneException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type LivePassport,
  type PassportContent,
  PassportContentSchema,
  type PassportVerification,
  type PassportVersion,
  type PassportVersionSummary,
  type User,
} from '@greenforce/shared';
import { type Database, type DbClient, PRISMA } from '../../db/prisma.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import type { ProjectRow } from '../projects/projects.repository.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { ProductsService } from '../integrations/products.service.js';
import { SealService } from '../seal/seal.service.js';
import { fingerprint } from './fingerprint.js';
import { buildPassportContent } from './passport-content.js';
import {
  PASSPORT_INCLUDE,
  type PassportRow,
  sealOf,
  sealPayloadOf,
  toVersionSummary,
} from './passport-mapper.js';

/** Who approved a submission, for the verified version it issues. */
export interface Approval {
  submissionId: string;
  approverId: string;
  countersignerId: string | null;
}

/**
 * Passports: the client's live record is always a DRAFT ("not verified"); VERIFIED versions are issued only when Green
 * Wave approves a submission, chained by fingerprint and sealed.
 */
@Injectable()
export class PassportService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly compliance: ComplianceService,
    private readonly repository: ProjectsRepository,
    private readonly products: ProductsService,
    private readonly sealer: SealService,
  ) {}

  /** The current content of a project, as it would be submitted or issued. */
  async contentFor(row: ProjectRow): Promise<{ content: PassportContent; fingerprint: string }> {
    const [evaluation, products] = await Promise.all([
      this.compliance.evaluateRow(row),
      this.products.forProject(row.id),
    ]);
    const content = buildPassportContent({ evaluation, products });
    return { content, fingerprint: fingerprint(content) };
  }

  async live(user: User, projectId: string): Promise<LivePassport> {
    const row = await this.repository.findAccessible(projectId, user);
    const [{ content, fingerprint: print }, latest] = await Promise.all([
      this.contentFor(row),
      this.latestVerified(projectId),
    ]);
    return {
      content,
      fingerprint: print,
      generatedAt: new Date().toISOString(),
      draft: true,
      latestVerified: latest,
      changedSinceLatestVerified: latest ? latest.fingerprint !== print : true,
    };
  }

  async versions(user: User, projectId: string): Promise<PassportVersionSummary[]> {
    await this.repository.findAccessible(projectId, user);
    const rows = await this.db.passportSnapshot.findMany({
      where: { projectId },
      include: PASSPORT_INCLUDE,
      orderBy: { version: 'desc' },
    });
    return rows.map(toVersionSummary);
  }

  async version(user: User, projectId: string, version: number): Promise<PassportVersion> {
    await this.repository.findAccessible(projectId, user);
    return toVersion(await this.findVersion(projectId, version));
  }

  async findVersion(projectId: string, version: number): Promise<PassportRow> {
    const row = await this.db.passportSnapshot.findUnique({
      where: { projectId_version: { projectId, version } },
      include: PASSPORT_INCLUDE,
    });
    if (!row) throw new NotFoundException(`Passport version ${version} not found`);
    return row;
  }

  /**
   * Issues the next VERIFIED version from the project's current state (the locked snapshot plus Green Wave's
   * verifications), chained to the previous fingerprint and sealed. Called by the review gate on final approval,
   * inside its transaction (`db`).
   */
  async issueVerified(
    row: ProjectRow,
    approval: Approval,
    db: DbClient = this.db,
  ): Promise<PassportVersionSummary> {
    const { content, fingerprint: print } = await this.contentFor(row);
    const previous = await db.passportSnapshot.findFirst({
      where: { projectId: row.id },
      orderBy: { version: 'desc' },
      select: { version: true, fingerprint: true },
    });
    const version = (previous?.version ?? 0) + 1;
    const seal = await this.sealer.seal({
      greenforceId: content.greenforceId,
      version,
      fingerprint: print,
      sealedAt: new Date().toISOString(),
    });
    const created = await db.passportSnapshot.create({
      data: {
        projectId: row.id,
        version,
        status: 'VERIFIED',
        fingerprint: print,
        previousFingerprint: previous?.fingerprint ?? null,
        readinessOverall: content.readiness.overall,
        content,
        issuedById: approval.approverId,
        countersignedById: approval.countersignerId,
        submissionId: approval.submissionId,
        sealLevel: seal.level,
        sealProvider: seal.provider,
        sealAlgorithm: seal.algorithm,
        sealKeyId: seal.keyId,
        sealSignature: seal.signature,
        sealedAt: new Date(seal.sealedAt),
      },
      include: PASSPORT_INCLUDE,
    });
    return toVersionSummary(created);
  }

  /** Public verification of a version: the content still hashes to its fingerprint and the seal verifies. */
  async verification(row: PassportRow): Promise<PassportVerification> {
    const content = PassportContentSchema.parse(row.content);
    const seal = sealOf(row);
    return {
      greenforceId: content.greenforceId,
      projectName: content.projectName,
      version: row.version,
      status: row.status,
      issuedAt: row.issuedAt.toISOString(),
      approvedBy: row.issuedBy.name,
      countersignedBy: row.countersigner?.name ?? null,
      fingerprint: row.fingerprint,
      contentIntact: fingerprint(row.content) === row.fingerprint,
      seal,
      sealValid: seal
        ? await this.sealer.verify(seal, sealPayloadOf(row, content.greenforceId, seal))
        : false,
      euCore: content.euCore,
      nationalPack: content.nationalPack,
    };
  }

  async findByGreenforceId(greenforceId: string, version: number): Promise<PassportRow> {
    const row = await this.db.passportSnapshot.findFirst({
      where: { version, status: 'VERIFIED', project: { property: { greenforceId } } },
      include: PASSPORT_INCLUDE,
    });
    if (!row) throw new NotFoundException('No verified passport with this GreenForce ID and version');
    return row;
  }

  private async latestVerified(projectId: string): Promise<PassportVersionSummary | null> {
    const row = await this.db.passportSnapshot.findFirst({
      where: { projectId, status: 'VERIFIED' },
      include: PASSPORT_INCLUDE,
      orderBy: { version: 'desc' },
    });
    return row ? toVersionSummary(row) : null;
  }
}

export function toVersion(row: PassportRow): PassportVersion {
  const content = PassportContentSchema.safeParse(row.content);
  if (!content.success) {
    // Only legacy self-issued versions can predate the current content format.
    throw new GoneException(
      `Passport v${row.version} is a legacy unverified version in an earlier format; only its fingerprint is kept.`,
    );
  }
  return { ...toVersionSummary(row), content: content.data };
}
