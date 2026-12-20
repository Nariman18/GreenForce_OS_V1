import { z } from 'zod';

export const ReadinessPartSchema = z.object({
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  /** 0–100. When total is 0 the component is treated as complete (100). */
  pct: z.number().min(0).max(100),
});
export type ReadinessPart = z.infer<typeof ReadinessPartSchema>;

/**
 * Compliance readiness (CTO feedback P0-03). Proof and computed checks carry the weight, a verified document counts
 * fully and a provided one half, and the overall score is capped while any rule fails.
 */
export const READINESS_WEIGHTS = { rulesDecided: 0.2, proof: 0.4, checksPassing: 0.4 } as const;
export const READINESS_FAILURE_CAP = 60;

export const ReadinessSchema = z.object({
  rulesDecided: ReadinessPartSchema,
  /** Required documents provided (uploaded/linked), whether or not Green Wave has verified them yet. */
  proofProvided: ReadinessPartSchema,
  /** Required documents verified by a Green Wave reviewer. */
  proofVerified: ReadinessPartSchema,
  checksPassing: ReadinessPartSchema,
  overall: z.number().min(0).max(100),
  /** True when the overall score was capped because at least one rule fails. */
  capped: z.boolean(),
});
export type Readiness = z.infer<typeof ReadinessSchema>;
