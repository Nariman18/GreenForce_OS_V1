import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, JurisdictionSchema } from './common.js';
import {
  ComplianceSummarySchema,
  EditionSchema,
  EvidenceItemSchema,
  RuleEvaluationSchema,
} from './compliance.js';
import { ProjectMeasurementsSchema, ProjectSetupSchema } from './project.js';
import { PropertyRecordSchema } from './property.js';
import { ReadinessSchema } from './readiness.js';

export const PassportMaterialSchema = z.object({
  id: IdSchema,
  name: z.string(),
  category: z.string(),
  supplier: z.string(),
  epdNumber: z.string().nullable(),
  epdValid: z.boolean(),
  gwp: z.number().nullable(),
  gwpUnit: z.string(),
});

export const PassportStatementSchema = z.object({
  headline: z.string(),
  paragraphs: z.array(z.string()),
  audience: z.array(z.string()),
});
export type PassportStatement = z.infer<typeof PassportStatementSchema>;

/**
 * EU core — the same fields in every member state (CTO feedback §4). Values are taken from the project record and
 * live sources; a field the project has not provided is null with a status, never invented.
 */
export const EU_CORE_VERSION = 'eu-core/1';

export const EuCoreSchema = z.object({
  version: z.literal(EU_CORE_VERSION),
  propertyIdentity: z.object({
    greenforceId: z.string(),
    nationalScheme: z.string(),
    nationalId: z.string(),
  }),
  energyPerformance: z.object({
    nationalClass: z.string().nullable(),
    certificateNumber: z.string().nullable(),
    basis: z.string(),
  }),
  lifeCycleGwp: z.object({
    status: z.enum(['DECLARED', 'NOT_REQUIRED', 'MISSING']),
    kgCo2ePerM2PerYear: z.number().nullable(),
    kgCo2ePerM2Over50Years: z.number().nullable(),
    basis: z.string(),
  }),
  constructionProducts: z.object({
    selected: z.number().int(),
    withValidEpd: z.number().int(),
    basis: z.string(),
  }),
  energyRelatedProducts: z.array(
    z.object({
      registrationNumber: z.string(),
      label: z.string(),
      productGroup: z.string().nullable(),
      energyClass: z.string().nullable(),
      scale: z.string().nullable(),
    }),
  ),
  supplierEsg: z.object({ suppliers: z.number().int(), rated: z.number().int(), source: z.string() }),
  evidence: z.object({
    documents: z.number().int(),
    verified: z.number().int(),
    fingerprint: z.literal('SHA-256'),
  }),
});
export type EuCore = z.infer<typeof EuCoreSchema>;

export const NationalPackSchema = z.object({
  country: JurisdictionSchema,
  pack: z.string(),
  edition: z.string().nullable(),
  status: z.enum(['LIVE', 'DEMO']),
});
export type NationalPack = z.infer<typeof NationalPackSchema>;

/** The content that is fingerprinted. Deterministic for a given project state. */
export const PassportContentSchema = z.object({
  greenforceId: z.string(),
  projectId: IdSchema,
  projectName: z.string(),
  jurisdiction: JurisdictionSchema,
  property: PropertyRecordSchema,
  setup: ProjectSetupSchema,
  measurements: ProjectMeasurementsSchema,
  edition: EditionSchema.nullable(),
  summary: ComplianceSummarySchema,
  readiness: ReadinessSchema,
  applicableRules: z.array(RuleEvaluationSchema),
  setAsideRules: z.array(RuleEvaluationSchema),
  undecidedRules: z.array(RuleEvaluationSchema),
  evidence: z.array(EvidenceItemSchema),
  materials: z.array(PassportMaterialSchema),
  euCore: EuCoreSchema,
  nationalPack: NationalPackSchema,
  statement: PassportStatementSchema,
  disclaimer: z.string(),
});
export type PassportContent = z.infer<typeof PassportContentSchema>;

/* ── Seal ─────────────────────────────────────────────────────────────── */

export const SEAL_LEVELS = ['ADVANCED', 'QUALIFIED'] as const;

export const PassportSealSchema = z.object({
  level: z.enum(SEAL_LEVELS),
  provider: z.string(),
  algorithm: z.string(),
  keyId: z.string(),
  /** Base64 signature over the seal payload (passport fingerprint + version + GreenForce ID + issue time). */
  signature: z.string(),
  sealedAt: IsoDateTimeSchema,
});
export type PassportSeal = z.infer<typeof PassportSealSchema>;

/* ── Passport versions ────────────────────────────────────────────────── */

/**
 * VERIFIED versions are issued only by a Green Wave approval. LEGACY_UNVERIFIED versions were self-issued by clients
 * before the review gate existed and carry no verification.
 */
export const PassportVersionStatusSchema = z.enum(['VERIFIED', 'LEGACY_UNVERIFIED']);

export const PassportVersionSummarySchema = z.object({
  id: IdSchema,
  version: z.number().int().positive(),
  status: PassportVersionStatusSchema,
  fingerprint: z.string(),
  previousFingerprint: z.string().nullable(),
  readinessOverall: z.number(),
  submissionNumber: z.number().int().nullable(),
  approvedBy: z.string(),
  countersignedBy: z.string().nullable(),
  issuedAt: IsoDateTimeSchema,
  seal: PassportSealSchema.nullable(),
});
export type PassportVersionSummary = z.infer<typeof PassportVersionSummarySchema>;

export const PassportVersionSchema = PassportVersionSummarySchema.extend({ content: PassportContentSchema });
export type PassportVersion = z.infer<typeof PassportVersionSchema>;

/** The client's live record: always a DRAFT, watermarked "not verified" until Green Wave approves a submission. */
export const LivePassportSchema = z.object({
  content: PassportContentSchema,
  fingerprint: z.string(),
  generatedAt: IsoDateTimeSchema,
  draft: z.literal(true),
  latestVerified: PassportVersionSummarySchema.nullable(),
  changedSinceLatestVerified: z.boolean(),
});
export type LivePassport = z.infer<typeof LivePassportSchema>;

export const VersionParamsSchema = z.object({
  id: IdSchema,
  version: z.coerce.number().int().positive(),
});

/* ── Public verification & share links ────────────────────────────────── */

export const PassportVerificationSchema = z.object({
  greenforceId: z.string(),
  projectName: z.string(),
  version: z.number().int(),
  status: PassportVersionStatusSchema,
  issuedAt: IsoDateTimeSchema,
  approvedBy: z.string(),
  countersignedBy: z.string().nullable(),
  fingerprint: z.string(),
  /** The stored content still hashes to the recorded fingerprint. */
  contentIntact: z.boolean(),
  seal: PassportSealSchema.nullable(),
  /** The seal signature verifies against the published GreenForce key. */
  sealValid: z.boolean(),
  euCore: EuCoreSchema,
  nationalPack: NationalPackSchema,
});
export type PassportVerification = z.infer<typeof PassportVerificationSchema>;

export const PassportShareSchema = z.object({
  id: IdSchema,
  version: z.number().int(),
  /** Only returned once, when the link is created. */
  url: z.string().nullable(),
  label: z.string(),
  createdBy: z.string(),
  createdAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
  revokedAt: IsoDateTimeSchema.nullable(),
  accessCount: z.number().int(),
  lastAccessAt: IsoDateTimeSchema.nullable(),
});
export type PassportShare = z.infer<typeof PassportShareSchema>;

export const CreateShareRequestSchema = z.object({
  version: z.number().int().positive(),
  label: z.string().trim().min(2).max(120),
  expiresInDays: z.number().int().min(1).max(365).default(30),
});
export type CreateShareRequest = z.infer<typeof CreateShareRequestSchema>;

export const ShareAccessSchema = z.object({
  at: IsoDateTimeSchema,
  userAgent: z.string().nullable(),
});
export type ShareAccess = z.infer<typeof ShareAccessSchema>;

export const SharedPassportSchema = z.object({
  verification: PassportVerificationSchema,
  content: PassportContentSchema,
  sharedBy: z.string(),
  label: z.string(),
  expiresAt: IsoDateTimeSchema,
});
export type SharedPassport = z.infer<typeof SharedPassportSchema>;

export const ShareParamsSchema = z.object({ id: IdSchema, shareId: IdSchema });
export const ShareTokenParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/) });
export const VerifyParamsSchema = z.object({
  greenforceId: z.string().regex(/^GF-[A-Z]{2}-[0-9A-Z]{4}-[0-9A-Z]{4}$/),
  version: z.coerce.number().int().positive(),
});

/* ── Audit ────────────────────────────────────────────────────────────── */

export const AuditEventSchema = z.object({
  id: IdSchema,
  type: z.string(),
  summary: z.string(),
  actor: z.string(),
  /** Null for governance events (rule sign-off, supplier ratings). */
  projectId: IdSchema.nullable(),
  projectName: z.string().nullable(),
  snapshotFingerprint: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;
