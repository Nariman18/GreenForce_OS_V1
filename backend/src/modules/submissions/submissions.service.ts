import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import {
  type ComplianceResult,
  type EntryChecklist,
  OPEN_SUBMISSION_STATUSES,
  type ProjectSetup,
  REVIEW_SLA,
  type SubmissionSummary,
  type SubmitForReviewRequest,
  type User,
} from '@greenforce/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { addBusinessDays } from '../../common/business-days.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import { PassportService } from '../passport/passport.service.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { SUBMISSION_INCLUDE, toSubmissionSummary } from './submission-mapper.js';

/** Higher-consequence projects (CC3+ or BK3+) need a second Green Wave approver (CTO feedback §2). */
export function requiresSecondApproval(setup: ProjectSetup): boolean {
  if (setup.jurisdiction !== 'DK') return false;
  return (
    ['CC3', 'CC4'].includes(setup.constructionClass ?? '') || ['BK3', 'BK4'].includes(setup.fireClass ?? '')
  );
}

/** Entry checklist: what must be true before a project can be submitted for Green Wave review. */
export function entryChecklist(
  result: ComplianceResult,
  openSubmissionNumber: number | null,
): EntryChecklist {
  const undecided = result.rules.filter(
    (rule) => rule.verdict === 'CANT_DECIDE' || rule.applicability === 'UNDECIDED',
  );
  const missing = result.rules
    .filter((rule) => rule.applicability === 'APPLIES')
    .flatMap((rule) =>
      rule.evidence
        .filter((entry) => entry.status === 'MISSING' || entry.status === 'REJECTED')
        .map(
          (entry) =>
            `${rule.code}: ${entry.requirement.title}${entry.status === 'REJECTED' ? ' (rejected)' : ''}`,
        ),
    );
  const failing = result.rules.filter((rule) => rule.verdict === 'FAILS');
  const items: EntryChecklist['items'] = [
    {
      key: 'rules_decided',
      label: 'Every rule can be decided',
      met: undecided.length === 0,
      details: undecided.map((rule) => `${rule.code}: ${rule.missingFacts.join(', ') || rule.reason}`),
    },
    {
      key: 'evidence_provided',
      label: 'Every required document is provided',
      met: missing.length === 0,
      details: missing,
    },
    {
      key: 'no_failures',
      label: 'No rule fails',
      met: failing.length === 0,
      details: failing.map((rule) => `${rule.code}: ${rule.check?.explanation ?? rule.title}`),
    },
    {
      key: 'not_locked',
      label: 'No submission is already under review',
      met: openSubmissionNumber === null,
      details: openSubmissionNumber === null ? [] : [`Submission #${openSubmissionNumber} is under review.`],
    },
  ];
  return { ready: items.every((item) => item.met), items };
}

/** Client side of the review gate: entry checklist, submit (locks a snapshot), withdraw, history. */
@Injectable()
export class SubmissionsService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly compliance: ComplianceService,
    private readonly repository: ProjectsRepository,
    private readonly passports: PassportService,
    private readonly audit: AuditService,
  ) {}

  async checklist(user: User, projectId: string): Promise<EntryChecklist> {
    const { row, result } = await this.compliance.evaluateFor(projectId, user);
    return entryChecklist(result, await this.openSubmissionNumber(row.id));
  }

  async list(user: User, projectId: string): Promise<SubmissionSummary[]> {
    await this.repository.findAccessible(projectId, user);
    const rows = await this.db.submission.findMany({
      where: { projectId },
      include: SUBMISSION_INCLUDE,
      orderBy: { number: 'desc' },
    });
    const now = new Date();
    return rows.map((row) => toSubmissionSummary(row, now));
  }

  /** "Submit for Green Wave review": freezes the passport content, fingerprints it and locks the project. */
  async submit(user: User, projectId: string, request: SubmitForReviewRequest): Promise<SubmissionSummary> {
    const { row, result } = await this.compliance.evaluateFor(projectId, user, 'write');
    const checklist = entryChecklist(result, null);
    if (!checklist.ready) {
      const unmet = checklist.items
        .filter((item) => !item.met)
        .map((item) => `${item.label.toLowerCase()} (${item.details.join(', ')})`);
      throw new BadRequestException(`Not ready to submit — ${unmet.join('; ')}`);
    }
    const { content, fingerprint } = await this.passports.contentFor(row);
    const latest = await this.repository.latestSubmission(projectId);
    const submittedAt = new Date();

    let created;
    try {
      created = await this.db.submission.create({
        data: {
          projectId,
          number: (latest?.number ?? 0) + 1,
          resubmission: latest?.status === 'CHANGES_REQUESTED',
          snapshotContent: content,
          snapshotFingerprint: fingerprint,
          requiresSecondApproval: requiresSecondApproval(content.setup),
          submittedById: user.id,
          submittedAt,
          clientMessage: request.message || null,
          dueAt: addBusinessDays(submittedAt, REVIEW_SLA.businessDays),
        },
        include: SUBMISSION_INCLUDE,
      });
    } catch (error) {
      // Unique (project, number): a concurrent submit won.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('The project was just submitted — refresh to see its status');
      }
      throw error;
    }
    await this.audit.record(
      projectId,
      user.id,
      'submission.submitted',
      `Submission #${created.number}${created.resubmission ? ' (resubmission)' : ''} sent for Green Wave review`,
      { submissionId: created.id, snapshotFingerprint: fingerprint },
    );
    return toSubmissionSummary(created);
  }

  /** Withdraws the open submission (before a final decision) and unlocks the project. */
  async withdraw(user: User, projectId: string): Promise<SubmissionSummary> {
    await this.repository.findAccessible(projectId, user);
    const open = await this.db.submission.findFirst({
      where: { projectId, status: { in: [...OPEN_SUBMISSION_STATUSES] } },
    });
    if (!open) throw new ConflictException('There is no submission under review to withdraw');
    const { count } = await this.db.submission.updateMany({
      where: { id: open.id, status: { in: [...OPEN_SUBMISSION_STATUSES] } },
      data: { status: 'WITHDRAWN', decidedAt: new Date() },
    });
    if (!count)
      throw new ConflictException('The submission was decided meanwhile — refresh to see its status');
    await this.audit.record(
      projectId,
      user.id,
      'submission.withdrawn',
      `Submission #${open.number} withdrawn`,
      {
        submissionId: open.id,
        snapshotFingerprint: open.snapshotFingerprint,
      },
    );
    const row = await this.db.submission.findUniqueOrThrow({
      where: { id: open.id },
      include: SUBMISSION_INCLUDE,
    });
    return toSubmissionSummary(row);
  }

  private async openSubmissionNumber(projectId: string): Promise<number | null> {
    const open = await this.db.submission.findFirst({
      where: { projectId, status: { in: [...OPEN_SUBMISSION_STATUSES] } },
      select: { number: true },
    });
    return open?.number ?? null;
  }
}
