import { z } from 'zod';
import { CLIENT_TIERS, ROLES } from '../constants/access.js';
import {
  EVIDENCE_REVIEW_STATUSES,
  PROJECT_REVIEW_STATES,
  REJECT_REASONS,
  RULE_REVIEW_DECISIONS,
  SUBMISSION_STATUSES,
} from '../constants/workflow.js';
import { IdSchema, IsoDateTimeSchema, JurisdictionSchema } from './common.js';
import { ReadinessSchema } from './readiness.js';
import { SustainabilityScoreSchema } from './sustainability.js';

export const SubmissionStatusSchema = z.enum(SUBMISSION_STATUSES);
export const ProjectReviewStateSchema = z.enum(PROJECT_REVIEW_STATES);
export const RuleReviewDecisionSchema = z.enum(RULE_REVIEW_DECISIONS);
export const EvidenceReviewStatusSchema = z.enum(EVIDENCE_REVIEW_STATUSES);
export const RejectReasonSchema = z.enum(REJECT_REASONS);
export const RoleSchema = z.enum(ROLES);
export const ClientTierSchema = z.enum(CLIENT_TIERS);

export const PersonRefSchema = z.object({ id: IdSchema, name: z.string(), role: RoleSchema });
export type PersonRef = z.infer<typeof PersonRefSchema>;

/** Why a project cannot be submitted yet (empty list = ready). */
export const EntryChecklistItemSchema = z.object({
  key: z.enum(['rules_decided', 'evidence_provided', 'no_failures', 'not_locked']),
  label: z.string(),
  met: z.boolean(),
  details: z.array(z.string()),
});
export const EntryChecklistSchema = z.object({
  ready: z.boolean(),
  items: z.array(EntryChecklistItemSchema),
});
export type EntryChecklist = z.infer<typeof EntryChecklistSchema>;

export const RuleReviewSchema = z.object({
  ruleId: z.string(),
  decision: RuleReviewDecisionSchema,
  note: z.string().nullable(),
  reviewedBy: z.string().nullable(),
  reviewedAt: IsoDateTimeSchema.nullable(),
});
export type RuleReview = z.infer<typeof RuleReviewSchema>;

/** An item the client must fix after "Request changes". */
export const ChangeRequestItemSchema = z.object({
  kind: z.enum(['rule', 'evidence']),
  ruleId: z.string(),
  evidenceId: IdSchema.nullable(),
  title: z.string(),
  note: z.string().nullable(),
});
export type ChangeRequestItem = z.infer<typeof ChangeRequestItemSchema>;

export const SubmissionSummarySchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  number: z.number().int().positive(),
  status: SubmissionStatusSchema,
  resubmission: z.boolean(),
  snapshotFingerprint: z.string(),
  submittedBy: z.string(),
  submittedAt: IsoDateTimeSchema,
  dueAt: IsoDateTimeSchema,
  /** Hours until the deadline (negative when overdue); null once decided. */
  hoursRemaining: z.number().nullable(),
  atRisk: z.boolean(),
  assignee: PersonRefSchema.nullable(),
  requiresSecondApproval: z.boolean(),
  firstApprover: PersonRefSchema.nullable(),
  secondApprover: PersonRefSchema.nullable(),
  decidedAt: IsoDateTimeSchema.nullable(),
  decisionMessage: z.string().nullable(),
  rejectReason: RejectReasonSchema.nullable(),
  changeRequests: z.array(ChangeRequestItemSchema),
  passportVersion: z.number().int().nullable(),
});
export type SubmissionSummary = z.infer<typeof SubmissionSummarySchema>;

/** Review state of a project, embedded in project detail/summary for the client and staff. */
export const ProjectReviewSchema = z.object({
  state: ProjectReviewStateSchema,
  locked: z.boolean(),
  current: SubmissionSummarySchema.nullable(),
  verifiedPassportVersion: z.number().int().nullable(),
});
export type ProjectReview = z.infer<typeof ProjectReviewSchema>;

/** One row of the Green Wave review queue. */
export const QueueItemSchema = z.object({
  submission: SubmissionSummarySchema,
  projectName: z.string(),
  greenforceId: z.string(),
  jurisdiction: JurisdictionSchema,
  organization: z.object({ id: IdSchema, name: z.string(), tier: ClientTierSchema.nullable() }),
  documents: z.object({ verified: z.number().int(), total: z.number().int() }),
  sustainability: SustainabilityScoreSchema.pick({ score: true, grade: true }).nullable(),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export const ReviewWorkspaceSchema = z.object({
  queueItem: QueueItemSchema,
  ruleReviews: z.array(RuleReviewSchema),
  readiness: ReadinessSchema,
  canDecide: z.object({
    approve: z.boolean(),
    requestChanges: z.boolean(),
    reject: z.boolean(),
    secondApprove: z.boolean(),
    reasons: z.array(z.string()),
  }),
});
export type ReviewWorkspace = z.infer<typeof ReviewWorkspaceSchema>;

/* Requests */

export const SubmitForReviewRequestSchema = z
  .object({ message: z.string().trim().max(1000).optional() })
  .default({});
export type SubmitForReviewRequest = z.infer<typeof SubmitForReviewRequestSchema>;

export const AssignRequestSchema = z.object({ assigneeId: IdSchema.nullable() });
export type AssignRequest = z.infer<typeof AssignRequestSchema>;

export const RuleReviewRequestSchema = z
  .object({ decision: RuleReviewDecisionSchema, note: z.string().trim().max(1000).optional() })
  .refine((body) => body.decision !== 'QUERIED' || Boolean(body.note), {
    message: 'A query needs a note the client can act on',
    path: ['note'],
  });
export type RuleReviewRequest = z.infer<typeof RuleReviewRequestSchema>;

export const EvidenceReviewRequestSchema = z
  .object({ status: EvidenceReviewStatusSchema, note: z.string().trim().max(1000).optional() })
  .refine((body) => body.status !== 'REJECTED' || Boolean(body.note), {
    message: 'A rejected document needs a note the client can act on',
    path: ['note'],
  });
export type EvidenceReviewRequest = z.infer<typeof EvidenceReviewRequestSchema>;

export const DecisionMessageRequestSchema = z
  .object({ message: z.string().trim().max(2000).optional() })
  .default({});
export type DecisionMessageRequest = z.infer<typeof DecisionMessageRequestSchema>;

export const RejectRequestSchema = z.object({
  reason: RejectReasonSchema,
  note: z.string().trim().min(5, 'A note for the client is required').max(2000),
});
export type RejectRequest = z.infer<typeof RejectRequestSchema>;

export const QueueQuerySchema = z.object({
  tab: z.enum(['action', 'new', 'in_review', 'resubmitted', 'waiting', 'decided']).default('action'),
});
export type QueueQuery = z.infer<typeof QueueQuerySchema>;

export const SubmissionParamsSchema = z.object({ submissionId: IdSchema });
