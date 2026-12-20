import { z } from 'zod';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema } from './common.js';

/* ── EPREL (EU product database for energy labelling) ─────────────────── */

/** A model as returned by the live EPREL public API (only the fields GreenForce uses). */
export const EprelProductSchema = z.object({
  registrationNumber: z.string(),
  productGroup: z.string(),
  productGroupName: z.string().nullable(),
  supplierOrTrademark: z.string().nullable(),
  modelIdentifier: z.string().nullable(),
  /** Display form, e.g. "A++" or "F". Null for product groups without an energy class. */
  energyClass: z.string().nullable(),
  /** The label scale for this product group, best class first, e.g. ["A","B",…,"G"]. */
  scale: z.array(z.string()),
  status: z.string().nullable(),
  fetchedAt: IsoDateTimeSchema,
  url: z.url(),
});
export type EprelProduct = z.infer<typeof EprelProductSchema>;

export const ProjectProductSchema = z.object({
  id: IdSchema,
  registrationNumber: z.string(),
  label: z.string(),
  product: EprelProductSchema.nullable(),
  /** Class normalised to its own scale: best = 100, worst = 0. Null when EPREL has no class. */
  normalisedScore: z.number().min(0).max(100).nullable(),
  lookupError: z.string().nullable(),
});
export type ProjectProduct = z.infer<typeof ProjectProductSchema>;

export const AddProjectProductRequestSchema = z.object({
  registrationNumber: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/, 'An EPREL registration number is digits only'),
  label: z.string().trim().min(2).max(120),
});
export type AddProjectProductRequest = z.infer<typeof AddProjectProductRequestSchema>;

export const ProjectProductParamsSchema = z.object({ id: IdSchema, productId: IdSchema });

/* ── EcoVadis (supplier ESG ratings — company level, licence required) ── */

export const SupplierEsgRatingSchema = z.object({
  source: z.literal('ECOVADIS'),
  overallScore: z.number().min(0).max(100),
  themes: z.object({
    environment: z.number().min(0).max(100).nullable(),
    laborHumanRights: z.number().min(0).max(100).nullable(),
    ethics: z.number().min(0).max(100).nullable(),
    sustainableProcurement: z.number().min(0).max(100).nullable(),
  }),
  medal: z.string().nullable(),
  validUntil: IsoDateSchema.nullable(),
  fetchedAt: IsoDateTimeSchema,
});
export type SupplierEsgRating = z.infer<typeof SupplierEsgRatingSchema>;

/* ── Status of external integrations (shown in the admin portal) ─────── */

export const IntegrationStatusSchema = z.object({
  eprel: z.object({ lookup: z.boolean(), search: z.boolean(), note: z.string() }),
  ecovadis: z.object({ configured: z.boolean(), lastSyncAt: IsoDateTimeSchema.nullable(), note: z.string() }),
  seal: z.object({
    level: z.enum(['ADVANCED', 'QUALIFIED']),
    provider: z.string(),
    keyId: z.string(),
    note: z.string(),
  }),
});
export type IntegrationStatus = z.infer<typeof IntegrationStatusSchema>;

export const SyncResultSchema = z.object({
  configured: z.boolean(),
  updated: z.number().int(),
  failed: z.array(z.object({ supplier: z.string(), error: z.string() })),
});
export type SyncResult = z.infer<typeof SyncResultSchema>;
