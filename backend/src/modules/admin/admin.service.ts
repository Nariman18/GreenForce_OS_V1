import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AdminOverview,
  type AdminSupplier,
  type AuditEvent,
  can,
  type IntegrationStatus,
  JURISDICTIONS,
  OPEN_SUBMISSION_STATUSES,
  type OrganizationSummary,
  PERMISSIONS,
  REVIEW_SLA,
  type RuleLibraryEntry,
  type SignOffRequest,
  STAFF_ROLES,
  type TeamResponse,
  type User,
} from '@greenforce/shared';
import { todayIso } from '../../common/clock.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { rulesetFor } from '../compliance/engine/engine.js';
import { EcovadisService } from '../integrations/ecovadis.service.js';
import { EprelClient } from '../integrations/eprel.client.js';
import { toSupplier } from '../materials/material-mapper.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { SealService } from '../seal/seal.service.js';

const HOUR_MS = 3_600_000;
const OPEN = [...OPEN_SUBMISSION_STATUSES];

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

/** Green Wave admin console (CTO feedback §3): overview, network and governance. */
@Injectable()
export class AdminService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly repository: ProjectsRepository,
    private readonly audit: AuditService,
    private readonly ecovadis: EcovadisService,
    private readonly eprel: EprelClient,
    private readonly sealer: SealService,
  ) {}

  async overview(now: Date = new Date()): Promise<AdminOverview> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const atRiskBefore = new Date(now.getTime() + REVIEW_SLA.atRiskHours * HOUR_MS);
    const [byStatus, approvedThisMonth, atRisk, overdue, decided] = await Promise.all([
      this.db.submission.groupBy({ by: ['status'], _count: true }),
      this.db.submission.count({ where: { status: 'APPROVED', decidedAt: { gte: monthStart } } }),
      this.db.submission.count({ where: { status: { in: OPEN }, dueAt: { gte: now, lt: atRiskBefore } } }),
      this.db.submission.count({ where: { status: { in: OPEN }, dueAt: { lt: now } } }),
      this.db.submission.findMany({
        where: { status: { in: ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'] }, decidedAt: { not: null } },
        select: { submittedAt: true, decidedAt: true },
        orderBy: { decidedAt: 'desc' },
        take: 500,
      }),
    ]);
    const count = (...statuses: string[]) =>
      byStatus.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row._count, 0);
    const hours = median(
      decided.map((row) => (row.decidedAt!.getTime() - row.submittedAt.getTime()) / HOUR_MS),
    );
    return {
      awaitingReview: count('SUBMITTED'),
      inReview: count('IN_REVIEW', 'AWAITING_SECOND_APPROVAL'),
      waitingOnClient: count('CHANGES_REQUESTED'),
      approvedThisMonth,
      atRisk,
      overdue,
      medianDecisionHours: hours === null ? null : Math.round(hours * 10) / 10,
    };
  }

  async organizations(): Promise<OrganizationSummary[]> {
    const rows = await this.db.organization.findMany({
      include: {
        _count: { select: { users: true, projects: true } },
        projects: {
          select: {
            submissions: { where: { status: { in: OPEN } }, select: { id: true } },
            snapshots: { where: { status: 'VERIFIED' }, select: { id: true } },
          },
        },
      },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind,
      tier: row.tier,
      country: row.country,
      members: row._count.users,
      projects: row._count.projects,
      inReview: row.projects.reduce((sum, project) => sum + project.submissions.length, 0),
      verifiedPassports: row.projects.reduce((sum, project) => sum + project.snapshots.length, 0),
    }));
  }

  async team(user: User): Promise<TeamResponse> {
    const rows = await this.db.user.findMany({
      where: { role: { in: [...STAFF_ROLES] } },
      include: {
        organization: { select: { name: true } },
        _count: { select: { assignments: { where: { status: { in: OPEN } } } } },
      },
      orderBy: [{ role: 'desc' }, { name: 'asc' }],
    });
    return {
      members: rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        organization: row.organization.name,
        openAssignments: row._count.assignments,
      })),
      permissions: PERMISSIONS.filter((permission) => can(user.role, permission)),
    };
  }

  auditLog(limit: number): Promise<AuditEvent[]> {
    return this.audit.listAll(limit);
  }

  /** Every rule in code with its current version and Head of Compliance sign-off (P1-10). */
  async rules(today = todayIso()): Promise<RuleLibraryEntry[]> {
    const signOffs = await this.repository.ruleSignOffs();
    return JURISDICTIONS.flatMap((jurisdiction) => {
      const ruleset = rulesetFor(jurisdiction);
      return ruleset.rules.map((rule) => {
        const version = rule.version ?? ruleset.version;
        const signOff = signOffs.get(rule.id);
        const current = signOff?.version === version ? signOff : null;
        return {
          ruleId: rule.id,
          code: rule.code,
          title: rule.title,
          category: rule.category,
          jurisdiction,
          version,
          status: !current ? 'NOT_SIGNED_OFF' : current.nextReviewAt < today ? 'REVIEW_DUE' : 'SIGNED_OFF',
          signedOffBy: current?.signedOffBy ?? null,
          signedOffAt: current?.signedOffAt ?? null,
          nextReviewAt: current?.nextReviewAt ?? null,
        };
      });
    });
  }

  /** Signs off the rule version that is in code; re-signing the same version records a new review date. */
  async signOff(user: User, ruleId: string, request: SignOffRequest): Promise<RuleLibraryEntry> {
    const today = todayIso();
    const entry = (await this.rules(today)).find((rule) => rule.ruleId === ruleId);
    if (!entry) throw new NotFoundException(`Rule ${ruleId} not found`);
    if (entry.version !== request.version) {
      throw new BadRequestException(`Rule ${ruleId} is at version ${entry.version} — sign off that version`);
    }
    if (request.nextReviewAt <= today)
      throw new BadRequestException('The next review date must be in the future');
    const data = {
      signedOffById: user.id,
      signedOffAt: new Date(),
      nextReviewAt: new Date(`${request.nextReviewAt}T00:00:00Z`),
      note: request.note || null,
    };
    await this.db.ruleSignOff.upsert({
      where: { ruleId_version: { ruleId, version: request.version } },
      create: { ruleId, version: request.version, ...data },
      update: data,
    });
    await this.audit.record(
      null,
      user.id,
      'rule.signed_off',
      `${entry.code} v${request.version} signed off`,
      {
        data: { ruleId, version: request.version, nextReviewAt: request.nextReviewAt },
      },
    );
    return (await this.rules(today)).find((rule) => rule.ruleId === ruleId)!;
  }

  async suppliers(): Promise<AdminSupplier[]> {
    const today = todayIso();
    const rows = await this.db.supplier.findMany({
      include: {
        esgRating: true,
        materials: { select: { _count: { select: { projects: true } } } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      ...toSupplier(row, today),
      ecovadisId: row.ecovadisId,
      materials: row.materials.length,
      projects: row.materials.reduce((sum, material) => sum + material._count.projects, 0),
    }));
  }

  async linkEcovadis(user: User, supplierId: string, ecovadisId: string | null): Promise<AdminSupplier> {
    await this.ecovadis.link(user, supplierId, ecovadisId);
    await this.audit.record(
      null,
      user.id,
      'supplier.ecovadis_linked',
      ecovadisId ? `Supplier linked to EcoVadis ${ecovadisId}` : 'Supplier unlinked from EcoVadis',
      { data: { supplierId, ecovadisId } },
    );
    return (await this.suppliers()).find((supplier) => supplier.id === supplierId)!;
  }

  integrations(): IntegrationStatus {
    const lastSync = this.ecovadis.lastSync;
    return {
      eprel: {
        lookup: true,
        search: this.eprel.searchEnabled,
        note: this.eprel.searchEnabled
          ? 'Live EPREL lookup and search (API key configured).'
          : 'Live EPREL lookup by registration number. Search needs an EPREL API key.',
      },
      ecovadis: {
        configured: this.ecovadis.configured,
        lastSyncAt: lastSync?.toISOString() ?? null,
        note: this.ecovadis.configured
          ? 'Ratings are fetched from the licensed EcoVadis API for linked suppliers.'
          : 'No EcoVadis API licence configured — suppliers show as "Not rated" and count 25 in the sustainability score.',
      },
      seal: {
        level: this.sealer.qualified ? 'QUALIFIED' : 'ADVANCED',
        provider: this.sealer.provider,
        keyId: this.sealer.qualified ? 'QTSP credential' : this.sealer.keyId,
        note: this.sealer.qualified
          ? 'Qualified electronic seal through the configured QTSP (CSC API v2).'
          : 'Advanced electronic seal under GreenForce’s own Ed25519 key; qualified seal is ready once a QTSP is configured.',
      },
    };
  }
}
