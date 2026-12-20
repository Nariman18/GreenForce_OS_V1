import {
  type ChangeRequestItem,
  ChangeRequestItemSchema,
  isOpenSubmission,
  type PersonRef,
  type ProjectReview,
  type ProjectReviewState,
  REVIEW_SLA,
  type SubmissionSummary,
} from '@greenforce/shared';
import { z } from 'zod';
import type { Prisma, Submission, User } from '../../generated/prisma/client.js';
import { hoursUntil } from '../../common/business-days.js';

/** Relations every submission read needs; pass to Prisma `include`. */
export const SUBMISSION_INCLUDE = {
  submittedBy: true,
  assignee: true,
  firstApprover: true,
  secondApprover: true,
  passport: { select: { version: true } },
} as const satisfies Prisma.SubmissionInclude;

export type SubmissionWithRelations = Submission & {
  submittedBy: User;
  assignee: User | null;
  firstApprover: User | null;
  secondApprover: User | null;
  passport: { version: number } | null;
};

export const toPersonRef = (user: User | null): PersonRef | null =>
  user ? { id: user.id, name: user.name, role: user.role } : null;

export const parseChangeRequests = (value: unknown): ChangeRequestItem[] =>
  value == null ? [] : z.array(ChangeRequestItemSchema).parse(value);

export function toSubmissionSummary(row: SubmissionWithRelations, now: Date = new Date()): SubmissionSummary {
  const open = isOpenSubmission(row.status);
  const hoursRemaining = open ? hoursUntil(row.dueAt, now) : null;
  return {
    id: row.id,
    projectId: row.projectId,
    number: row.number,
    status: row.status,
    resubmission: row.resubmission,
    snapshotFingerprint: row.snapshotFingerprint,
    submittedBy: row.submittedBy.name,
    submittedAt: row.submittedAt.toISOString(),
    dueAt: row.dueAt.toISOString(),
    hoursRemaining,
    atRisk: hoursRemaining !== null && hoursRemaining < REVIEW_SLA.atRiskHours,
    assignee: toPersonRef(row.assignee),
    requiresSecondApproval: row.requiresSecondApproval,
    firstApprover: toPersonRef(row.firstApprover),
    secondApprover: toPersonRef(row.secondApprover),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionMessage: row.decisionMessage,
    rejectReason: row.rejectReason,
    changeRequests: parseChangeRequests(row.changeRequests),
    passportVersion: row.passport?.version ?? null,
  };
}

const STATE_BY_STATUS: Record<SubmissionSummary['status'], ProjectReviewState> = {
  SUBMITTED: 'AWAITING_REVIEW',
  IN_REVIEW: 'AWAITING_REVIEW',
  AWAITING_SECOND_APPROVAL: 'AWAITING_REVIEW',
  CHANGES_REQUESTED: 'CHANGES_REQUESTED',
  APPROVED: 'VERIFIED',
  REJECTED: 'NOT_APPROVED',
  WITHDRAWN: 'IN_PROGRESS',
};

/** The project's review state from its latest submission (none → in progress). */
export function toProjectReview(
  latest: SubmissionWithRelations | null,
  verifiedPassportVersion: number | null,
  now: Date = new Date(),
): ProjectReview {
  return {
    state: latest ? STATE_BY_STATUS[latest.status] : 'IN_PROGRESS',
    locked: latest ? isOpenSubmission(latest.status) : false,
    current: latest ? toSubmissionSummary(latest, now) : null,
    verifiedPassportVersion,
  };
}
