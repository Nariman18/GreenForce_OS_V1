import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  can,
  type ChangeRequestItem,
  type DecisionMessageRequest,
  type EvidenceReviewRequest,
  isStaff,
  OPEN_SUBMISSION_STATUSES,
  type PassportContent,
  PassportContentSchema,
  type QueueItem,
  type QueueQuery,
  REJECT_REASON_LABELS,
  type RejectRequest,
  type RuleReview,
  type RuleReviewRequest,
  type SubmissionStatus,
  type SubmissionSummary,
  type User,
  type ReviewWorkspace,
} from '@greenforce/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { type Database, type DbClient, PRISMA } from '../../db/prisma.js';
import { AuditService, type AuditEventType } from '../audit/audit.service.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import { PassportService } from '../passport/passport.service.js';
import { SustainabilityService } from '../sustainability/sustainability.module.js';
import { SUBMISSION_INCLUDE, toSubmissionSummary } from './submission-mapper.js';

const QUEUE_INCLUDE = {
  ...SUBMISSION_INCLUDE,
  project: {
    include: {
      property: { select: { greenforceId: true } },
      organization: { select: { id: true, name: true, tier: true } },
      evidence: { select: { reviewStatus: true } },
    },
  },
} as const satisfies Prisma.SubmissionInclude;

type QueueRow = Prisma.SubmissionGetPayload<{ include: typeof QUEUE_INCLUDE }>;

/** Statuses in which reviewers may still decide individual items. */
const REVIEWABLE: SubmissionStatus[] = ['SUBMITTED', 'IN_REVIEW'];
const OPEN = [...OPEN_SUBMISSION_STATUSES];

const QUEUE_FILTERS: Record<QueueQuery['tab'], Prisma.SubmissionWhereInput> = {
  action: { status: { in: OPEN } },
  new: { status: 'SUBMITTED', resubmission: false },
  in_review: { status: { in: ['IN_REVIEW', 'AWAITING_SECOND_APPROVAL'] } },
  resubmitted: { status: { in: OPEN }, resubmission: true },
  waiting: { status: 'CHANGES_REQUESTED' },
  decided: { status: { in: ['APPROVED', 'REJECTED', 'WITHDRAWN'] } },
};

const snapshotOf = (row: { snapshotContent: unknown }): PassportContent =>
  PassportContentSchema.parse(row.snapshotContent);

/**
 * Green Wave side of the review gate (CTO feedback §2): queue, workspace, item-level review of the locked snapshot,
 * and the decision (approve — with a second approver for CC3+/BK3+ —, request changes, reject). Every action is
 * audited against the snapshot fingerprint.
 */
@Injectable()
export class ReviewService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly compliance: ComplianceService,
    private readonly passports: PassportService,
    private readonly sustainability: SustainabilityService,
    private readonly audit: AuditService,
  ) {}

  async queue(query: QueueQuery): Promise<QueueItem[]> {
    const rows = await this.db.submission.findMany({
      where: QUEUE_FILTERS[query.tab],
      include: QUEUE_INCLUDE,
      orderBy: query.tab === 'decided' ? { decidedAt: 'desc' } : { dueAt: 'asc' },
      take: 200,
    });
    const now = new Date();
    return Promise.all(rows.map((row) => this.toQueueItem(row, now)));
  }

  async workspace(user: User, submissionId: string): Promise<ReviewWorkspace> {
    const row = await this.find(submissionId);
    const snapshot = snapshotOf(row);
    const [stored, { result }, queueItem] = await Promise.all([
      this.db.submissionRuleReview.findMany({
        where: { submissionId },
        include: { reviewedBy: { select: { name: true } } },
      }),
      this.compliance.evaluateRow(row.project),
      this.toQueueItem(row, new Date()),
    ]);
    const byRule = new Map(stored.map((review) => [review.ruleId, review]));
    const ruleReviews: RuleReview[] = snapshot.applicableRules.map((rule) => {
      const review = byRule.get(rule.ruleId);
      return {
        ruleId: rule.ruleId,
        decision: review?.decision ?? 'PENDING',
        note: review?.note ?? null,
        reviewedBy: review?.reviewedBy.name ?? null,
        reviewedAt: review?.reviewedAt.toISOString() ?? null,
      };
    });
    return {
      queueItem,
      ruleReviews,
      readiness: result.readiness,
      canDecide: await this.canDecide(user, row),
    };
  }

  async assign(user: User, submissionId: string, assigneeId: string | null): Promise<SubmissionSummary> {
    const row = await this.find(submissionId);
    this.assertStatus(row, OPEN);
    let summary = 'Reviewer unassigned';
    if (assigneeId) {
      const assignee = await this.db.user.findUnique({ where: { id: assigneeId } });
      if (!assignee || !isStaff(assignee.role) || !can(assignee.role, 'review.read')) {
        throw new BadRequestException('Assign the submission to a Green Wave reviewer');
      }
      summary = `Assigned to ${assignee.name}`;
    }
    await this.transition(row.id, OPEN, {
      assigneeId,
      ...(assigneeId && row.status === 'SUBMITTED' ? { status: 'IN_REVIEW' } : {}),
    });
    await this.log(user, row, 'review.assigned', summary, { assigneeId });
    return this.summary(row.id);
  }

  async reviewRule(
    user: User,
    submissionId: string,
    ruleId: string,
    request: RuleReviewRequest,
  ): Promise<RuleReview> {
    const row = await this.find(submissionId);
    this.assertStatus(row, REVIEWABLE);
    const rule = snapshotOf(row).applicableRules.find((entry) => entry.ruleId === ruleId);
    if (!rule) throw new NotFoundException(`Rule ${ruleId} is not part of this submission`);
    const data = {
      decision: request.decision,
      note: request.note || null,
      reviewedById: user.id,
      reviewedAt: new Date(),
    };
    const review = await this.db.submissionRuleReview.upsert({
      where: { submissionId_ruleId: { submissionId, ruleId } },
      create: { submissionId, ruleId, ...data },
      update: data,
    });
    await this.startReview(user, row);
    await this.log(user, row, 'review.rule', `${rule.code} ${request.decision.toLowerCase()}`, {
      ruleId,
      decision: request.decision,
      ...(request.note ? { note: request.note } : {}),
    });
    return {
      ruleId,
      decision: review.decision,
      note: review.note,
      reviewedBy: user.name,
      reviewedAt: review.reviewedAt.toISOString(),
    };
  }

  /** Verify or reject one document of the locked snapshot (the only way evidence becomes VERIFIED). */
  async reviewEvidence(
    user: User,
    submissionId: string,
    evidenceId: string,
    request: EvidenceReviewRequest,
  ): Promise<void> {
    const row = await this.find(submissionId);
    this.assertStatus(row, REVIEWABLE);
    const item = snapshotOf(row).evidence.find((entry) => entry.id === evidenceId);
    if (!item) throw new NotFoundException('This document is not part of the submission');
    await this.db.evidence.update({
      where: { id: evidenceId },
      data: {
        reviewStatus: request.status,
        reviewNote: request.note || null,
        reviewedById: request.status === 'PROVIDED' ? null : user.id,
        reviewedAt: request.status === 'PROVIDED' ? null : new Date(),
      },
    });
    await this.startReview(user, row);
    await this.log(user, row, 'review.evidence', `${item.fileName} ${request.status.toLowerCase()}`, {
      evidenceId,
      sha256: item.sha256,
      status: request.status,
      ...(request.note ? { note: request.note } : {}),
    });
  }

  /** Reviewer shortcut for the alias route PATCH /projects/:id/evidence/:evidenceId/verify. */
  async reviewProjectEvidence(
    user: User,
    projectId: string,
    evidenceId: string,
    request: EvidenceReviewRequest,
  ) {
    const open = await this.db.submission.findFirst({
      where: { projectId, status: { in: REVIEWABLE } },
      select: { id: true },
    });
    if (!open) throw new ConflictException('Documents are verified while their project is under review');
    return this.reviewEvidence(user, open.id, evidenceId, request);
  }

  /** Accepts every still-pending rule that passes or is confirmed in the snapshot. */
  async acceptPassing(user: User, submissionId: string): Promise<number> {
    const row = await this.find(submissionId);
    this.assertStatus(row, REVIEWABLE);
    const decided = new Set(
      (
        await this.db.submissionRuleReview.findMany({
          where: { submissionId },
          select: { ruleId: true, decision: true },
        })
      )
        .filter((review) => review.decision !== 'PENDING')
        .map((review) => review.ruleId),
    );
    const passing = snapshotOf(row).applicableRules.filter(
      (rule) => (rule.verdict === 'PASSES' || rule.verdict === 'CONFIRMED') && !decided.has(rule.ruleId),
    );
    if (!passing.length) return 0;
    const reviewedAt = new Date();
    await this.db.$transaction(
      passing.map((rule) =>
        this.db.submissionRuleReview.upsert({
          where: { submissionId_ruleId: { submissionId, ruleId: rule.ruleId } },
          create: {
            submissionId,
            ruleId: rule.ruleId,
            decision: 'ACCEPTED',
            reviewedById: user.id,
            reviewedAt,
          },
          update: { decision: 'ACCEPTED', note: null, reviewedById: user.id, reviewedAt },
        }),
      ),
    );
    await this.startReview(user, row);
    await this.log(user, row, 'review.rule', `${passing.length} passing rule(s) accepted`, {
      ruleIds: passing.map((rule) => rule.ruleId),
    });
    return passing.length;
  }

  async approve(
    user: User,
    submissionId: string,
    request: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    const row = await this.find(submissionId);
    const blockers = await this.approvalBlockers(row);
    if (blockers.length) throw new ConflictException(`Cannot approve yet — ${blockers.join('; ')}`);

    if (row.requiresSecondApproval) {
      await this.transition(row.id, REVIEWABLE, {
        status: 'AWAITING_SECOND_APPROVAL',
        firstApproverId: user.id,
        firstApprovedAt: new Date(),
        decisionMessage: request.message || null,
      });
      await this.log(
        user,
        row,
        'review.first_approval',
        `First approval of submission #${row.number}; a second approver must countersign`,
      );
      return this.summary(row.id);
    }
    return this.finalApproval(
      user,
      row,
      REVIEWABLE,
      { approverId: user.id, countersignerId: null },
      request.message,
    );
  }

  async secondApprove(
    user: User,
    submissionId: string,
    request: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    const row = await this.find(submissionId);
    this.assertStatus(row, ['AWAITING_SECOND_APPROVAL']);
    if (row.firstApproverId === user.id) {
      throw new ForbiddenException('The second approval must come from a different approver');
    }
    return this.finalApproval(
      user,
      row,
      ['AWAITING_SECOND_APPROVAL'],
      { approverId: row.firstApproverId!, countersignerId: user.id },
      request.message ?? row.decisionMessage ?? undefined,
    );
  }

  /** Sends queried rules and rejected documents back to the client and unlocks the project. */
  async requestChanges(
    user: User,
    submissionId: string,
    request: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    const row = await this.find(submissionId);
    this.assertStatus(row, OPEN);
    const items = await this.changeRequestItems(row);
    if (!items.length) {
      throw new BadRequestException(
        'Query a rule or reject a document first, so the client knows what to change',
      );
    }
    await this.transition(row.id, OPEN, {
      status: 'CHANGES_REQUESTED',
      changeRequests: items,
      decisionMessage: request.message || null,
      decidedAt: new Date(),
    });
    await this.log(user, row, 'review.changes_requested', `Changes requested on ${items.length} item(s)`, {
      items: items.length,
    });
    return this.summary(row.id);
  }

  async reject(user: User, submissionId: string, request: RejectRequest): Promise<SubmissionSummary> {
    const row = await this.find(submissionId);
    this.assertStatus(row, OPEN);
    await this.transition(row.id, OPEN, {
      status: 'REJECTED',
      rejectReason: request.reason,
      decisionMessage: request.note,
      decidedAt: new Date(),
    });
    await this.log(
      user,
      row,
      'review.rejected',
      `Submission #${row.number} rejected: ${REJECT_REASON_LABELS[request.reason]}`,
      {
        reason: request.reason,
      },
    );
    return this.summary(row.id);
  }

  /* ── internals ───────────────────────────────────────────────────── */

  private async find(submissionId: string): Promise<QueueRow> {
    const row = await this.db.submission.findUnique({ where: { id: submissionId }, include: QUEUE_INCLUDE });
    if (!row) throw new NotFoundException('Submission not found');
    return row;
  }

  private async summary(submissionId: string): Promise<SubmissionSummary> {
    return toSubmissionSummary(
      await this.db.submission.findUniqueOrThrow({
        where: { id: submissionId },
        include: SUBMISSION_INCLUDE,
      }),
    );
  }

  private assertStatus(row: { status: SubmissionStatus; number: number }, allowed: SubmissionStatus[]): void {
    if (!allowed.includes(row.status)) {
      throw new ConflictException(
        `Submission #${row.number} is ${row.status.toLowerCase().replaceAll('_', ' ')}`,
      );
    }
  }

  /** Compare-and-set on status, so two reviewers cannot both decide the same submission. */
  private async transition(
    submissionId: string,
    from: SubmissionStatus[],
    data: Prisma.SubmissionUncheckedUpdateManyInput,
    db: DbClient = this.db,
  ): Promise<void> {
    const { count } = await db.submission.updateMany({
      where: { id: submissionId, status: { in: from } },
      data,
    });
    if (!count) throw new ConflictException('The submission changed meanwhile — refresh and try again');
  }

  /** The first item decision moves a new submission into review and assigns it to that reviewer if unassigned. */
  private async startReview(user: User, row: QueueRow): Promise<void> {
    if (row.status !== 'SUBMITTED') return;
    await this.db.submission.updateMany({
      where: { id: row.id, status: 'SUBMITTED' },
      data: { status: 'IN_REVIEW', assigneeId: row.assigneeId ?? user.id },
    });
  }

  private async finalApproval(
    user: User,
    row: QueueRow,
    from: SubmissionStatus[],
    approvers: { approverId: string; countersignerId: string | null },
    message: string | undefined,
  ): Promise<SubmissionSummary> {
    const passport = await this.db.$transaction(async (tx) => {
      await this.transition(
        row.id,
        from,
        {
          status: 'APPROVED',
          firstApproverId: approvers.approverId,
          secondApproverId: approvers.countersignerId,
          decisionMessage: message || null,
          decidedAt: new Date(),
        },
        tx,
      );
      return this.passports.issueVerified(row.project, { submissionId: row.id, ...approvers }, tx);
    });
    await this.log(
      user,
      row,
      'review.approved',
      `Submission #${row.number} approved — verified passport v${passport.version} issued${approvers.countersignerId ? ' (countersigned)' : ''}`,
      { passportVersion: passport.version, passportFingerprint: passport.fingerprint },
    );
    return this.summary(row.id);
  }

  /**
   * Why the submission cannot be approved yet (empty = ready): every snapshot rule accepted, every required document
   * verified (an earlier rejected file does not block once its replacement is verified), and no rule failing.
   */
  private async approvalBlockers(row: QueueRow): Promise<string[]> {
    if (!REVIEWABLE.includes(row.status))
      return [`submission is ${row.status.toLowerCase().replaceAll('_', ' ')}`];
    const snapshot = snapshotOf(row);
    const [reviews, { result }] = await Promise.all([
      this.db.submissionRuleReview.findMany({ where: { submissionId: row.id, decision: 'ACCEPTED' } }),
      this.compliance.evaluateRow(row.project),
    ]);
    const accepted = new Set(reviews.map((review) => review.ruleId));
    const blockers: string[] = [];
    const openRules = snapshot.applicableRules.filter((rule) => !accepted.has(rule.ruleId)).length;
    if (openRules) blockers.push(`${openRules} rule(s) not accepted`);
    const unverified = result.rules
      .filter((rule) => rule.applicability === 'APPLIES')
      .flatMap((rule) => rule.evidence)
      .filter((entry) => entry.status !== 'VERIFIED').length;
    if (unverified) blockers.push(`${unverified} required document(s) not verified`);
    if (result.rules.some((rule) => rule.verdict === 'FAILS')) blockers.push('a rule fails');
    return blockers;
  }

  private async canDecide(user: User, row: QueueRow): Promise<ReviewWorkspace['canDecide']> {
    const open = OPEN.includes(row.status);
    const blockers = await this.approvalBlockers(row);
    const reasons = [...blockers];
    const hasChanges = (await this.changeRequestItems(row)).length > 0;
    const secondApprove =
      row.status === 'AWAITING_SECOND_APPROVAL' &&
      can(user.role, 'review.secondApprove') &&
      row.firstApproverId !== user.id;
    if (row.status === 'AWAITING_SECOND_APPROVAL' && row.firstApproverId === user.id) {
      reasons.push('You gave the first approval — a different approver must countersign');
    }
    return {
      approve: blockers.length === 0 && can(user.role, 'review.approve'),
      requestChanges: open && hasChanges && can(user.role, 'review.requestChanges'),
      reject: open && can(user.role, 'review.reject'),
      secondApprove,
      reasons,
    };
  }

  private async changeRequestItems(row: QueueRow): Promise<ChangeRequestItem[]> {
    const snapshot = snapshotOf(row);
    const [queried, rejected] = await Promise.all([
      this.db.submissionRuleReview.findMany({ where: { submissionId: row.id, decision: 'QUERIED' } }),
      this.db.evidence.findMany({
        // Only documents rejected during this submission (older rejections were already sent back).
        where: {
          id: { in: snapshot.evidence.map((item) => item.id) },
          reviewStatus: 'REJECTED',
          reviewedAt: { gte: row.submittedAt },
        },
      }),
    ]);
    const titles = new Map(
      snapshot.applicableRules.map((rule) => [rule.ruleId, `${rule.code} — ${rule.title}`]),
    );
    return [
      ...queried.map((review) => ({
        kind: 'rule' as const,
        ruleId: review.ruleId,
        evidenceId: null,
        title: titles.get(review.ruleId) ?? review.ruleId,
        note: review.note,
      })),
      ...rejected.map((item) => ({
        kind: 'evidence' as const,
        ruleId: item.ruleId,
        evidenceId: item.id,
        title: item.fileName,
        note: item.reviewNote,
      })),
    ];
  }

  private async toQueueItem(row: QueueRow, now: Date): Promise<QueueItem> {
    const { project } = row;
    const sustainability = await this.sustainability.forRow(project).catch(() => null);
    return {
      submission: toSubmissionSummary(row, now),
      projectName: project.name,
      greenforceId: project.property.greenforceId,
      jurisdiction: project.jurisdiction as QueueItem['jurisdiction'],
      organization: project.organization,
      documents: {
        verified: project.evidence.filter((item) => item.reviewStatus === 'VERIFIED').length,
        total: project.evidence.length,
      },
      sustainability: sustainability ? { score: sustainability.score, grade: sustainability.grade } : null,
    };
  }

  private log(
    user: User,
    row: QueueRow,
    type: AuditEventType,
    summary: string,
    data?: Prisma.InputJsonObject,
  ): Promise<void> {
    return this.audit.record(row.projectId, user.id, type, summary, {
      submissionId: row.id,
      snapshotFingerprint: row.snapshotFingerprint,
      data,
    });
  }
}
