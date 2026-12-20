/**
 * The one workflow list used everywhere (dashboard strip, project tabs, admin overview): steps 1–7 are built by the
 * client, 8 is the Green Wave review gate, 9 is the verified passport.
 */
export const WORKFLOW_STEPS = [
  { key: 'property', step: 1, label: 'Property' },
  { key: 'setup', step: 2, label: 'Setup' },
  { key: 'requirements', step: 3, label: 'Requirements' },
  { key: 'evidence', step: 4, label: 'Evidence' },
  { key: 'materials', step: 5, label: 'Materials & suppliers' },
  { key: 'funding', step: 6, label: 'Funding' },
  { key: 'passport', step: 7, label: 'Passport (draft)' },
  { key: 'review', step: 8, label: 'Green Wave review' },
  { key: 'verified', step: 9, label: 'Verified passport' },
] as const;
export type WorkflowStepKey = (typeof WORKFLOW_STEPS)[number]['key'];

/** Submission lifecycle (CTO feedback §2). */
export const SUBMISSION_STATUSES = [
  'SUBMITTED',
  'IN_REVIEW',
  'AWAITING_SECOND_APPROVAL',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

/** Statuses during which the project is locked (read-only, writes return 409). */
export const OPEN_SUBMISSION_STATUSES: readonly SubmissionStatus[] = [
  'SUBMITTED',
  'IN_REVIEW',
  'AWAITING_SECOND_APPROVAL',
];
export const isOpenSubmission = (status: SubmissionStatus): boolean =>
  OPEN_SUBMISSION_STATUSES.includes(status);

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  SUBMITTED: 'New submission',
  IN_REVIEW: 'In review',
  AWAITING_SECOND_APPROVAL: 'Awaiting 2nd approval',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

/** What the client sees for its project as a whole. */
export const PROJECT_REVIEW_STATES = [
  'IN_PROGRESS',
  'AWAITING_REVIEW',
  'CHANGES_REQUESTED',
  'VERIFIED',
  'NOT_APPROVED',
] as const;
export type ProjectReviewState = (typeof PROJECT_REVIEW_STATES)[number];

export const PROJECT_REVIEW_STATE_LABELS: Record<ProjectReviewState, string> = {
  IN_PROGRESS: 'In progress',
  AWAITING_REVIEW: 'Awaiting Green Wave review',
  CHANGES_REQUESTED: 'Changes requested',
  VERIFIED: 'Verified',
  NOT_APPROVED: 'Not approved',
};

export const RULE_REVIEW_DECISIONS = ['PENDING', 'ACCEPTED', 'QUERIED'] as const;
export type RuleReviewDecision = (typeof RULE_REVIEW_DECISIONS)[number];

export const EVIDENCE_REVIEW_STATUSES = ['PROVIDED', 'VERIFIED', 'REJECTED'] as const;
export type EvidenceReviewStatus = (typeof EVIDENCE_REVIEW_STATUSES)[number];

export const EVIDENCE_REVIEW_STATUS_LABELS: Record<EvidenceReviewStatus, string> = {
  PROVIDED: 'Awaiting verification',
  VERIFIED: 'Verified by Green Wave',
  REJECTED: 'Rejected by Green Wave',
};

export const REJECT_REASONS = [
  'EVIDENCE_PROPERTY_MISMATCH',
  'OUT_OF_SCOPE',
  'SUSPECTED_ALTERED_DOCUMENT',
  'DUPLICATE_SUBMISSION',
  'OTHER',
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

export const REJECT_REASON_LABELS: Record<RejectReason, string> = {
  EVIDENCE_PROPERTY_MISMATCH: 'Evidence does not match the property',
  OUT_OF_SCOPE: 'Out of scope for GreenForce review',
  SUSPECTED_ALTERED_DOCUMENT: 'Suspected altered or falsified document',
  DUPLICATE_SUBMISSION: 'Duplicate submission',
  OTHER: 'Other',
};

/** Review deadline: a decision within 5 business days, flagged when less than 60 hours remain. */
export const REVIEW_SLA = { businessDays: 5, atRiskHours: 60 } as const;
