import { z } from 'zod';
import { ORGANIZATION_KINDS, PERMISSIONS } from '../constants/access.js';
import { RULE_CATEGORIES } from '../constants/domain.js';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema, JurisdictionSchema } from './common.js';
import { SupplierSchema } from './materials.js';
import { ClientTierSchema, RoleSchema } from './review.js';

export const AdminOverviewSchema = z.object({
  awaitingReview: z.number().int(),
  inReview: z.number().int(),
  waitingOnClient: z.number().int(),
  approvedThisMonth: z.number().int(),
  atRisk: z.number().int(),
  overdue: z.number().int(),
  /** Median hours from submission to decision over decided submissions; null when none are decided yet. */
  medianDecisionHours: z.number().nullable(),
});
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

export const OrganizationSummarySchema = z.object({
  id: IdSchema,
  name: z.string(),
  kind: z.enum(ORGANIZATION_KINDS),
  tier: ClientTierSchema.nullable(),
  country: z.string().nullable(),
  members: z.number().int(),
  projects: z.number().int(),
  inReview: z.number().int(),
  verifiedPassports: z.number().int(),
});
export type OrganizationSummary = z.infer<typeof OrganizationSummarySchema>;

export const TeamMemberSchema = z.object({
  id: IdSchema,
  name: z.string(),
  email: z.email(),
  role: RoleSchema,
  organization: z.string(),
  openAssignments: z.number().int(),
});
export type TeamMember = z.infer<typeof TeamMemberSchema>;

export const TeamResponseSchema = z.object({
  members: z.array(TeamMemberSchema),
  permissions: z.array(z.enum(PERMISSIONS)),
});
export type TeamResponse = z.infer<typeof TeamResponseSchema>;

/** One rule in the rule library: the version in code, and its sign-off (if any). */
export const RuleLibraryEntrySchema = z.object({
  ruleId: z.string(),
  code: z.string(),
  title: z.string(),
  category: z.enum(RULE_CATEGORIES),
  jurisdiction: JurisdictionSchema,
  version: z.string(),
  status: z.enum(['SIGNED_OFF', 'NOT_SIGNED_OFF', 'REVIEW_DUE']),
  signedOffBy: z.string().nullable(),
  signedOffAt: IsoDateTimeSchema.nullable(),
  nextReviewAt: IsoDateSchema.nullable(),
});
export type RuleLibraryEntry = z.infer<typeof RuleLibraryEntrySchema>;

export const SignOffRequestSchema = z.object({
  version: z.string().min(1).max(40),
  nextReviewAt: IsoDateSchema,
  note: z.string().trim().max(1000).optional(),
});
export type SignOffRequest = z.infer<typeof SignOffRequestSchema>;

export const RuleParamsSchema = z.object({ ruleId: z.string().regex(/^[A-Z]{2}-[A-Z0-9-]+$/) });

export const AdminSupplierSchema = SupplierSchema.extend({
  ecovadisId: z.string().nullable(),
  materials: z.number().int(),
  projects: z.number().int(),
});
export type AdminSupplier = z.infer<typeof AdminSupplierSchema>;

export const LinkEcovadisRequestSchema = z.object({
  ecovadisId: z.string().trim().min(1).max(64).nullable(),
});
export type LinkEcovadisRequest = z.infer<typeof LinkEcovadisRequestSchema>;

export const SupplierParamsSchema = z.object({ supplierId: IdSchema });

export const AuditQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(500).default(200) });
export type AuditQuery = z.infer<typeof AuditQuerySchema>;
