import { z } from 'zod';

/**
 * GreenForce sustainability grade (CTO feedback §3) — an ILLUSTRATIVE PREVIEW until the weights are signed off.
 * It is shown next to readiness but kept outside the passport fingerprint. EcoVadis rates companies (a supplier
 * input), EPREL covers energy-labelled products only, and the A–G grade is GreenForce's own, not an EcoVadis medal.
 */
export const SUSTAINABILITY_GRADES = [
  { grade: 'A', min: 85 },
  { grade: 'B', min: 75 },
  { grade: 'C', min: 65 },
  { grade: 'D', min: 55 },
  { grade: 'E', min: 45 },
  { grade: 'F', min: 35 },
  { grade: 'G', min: 0 },
] as const;
export type SustainabilityGrade = (typeof SUSTAINABILITY_GRADES)[number]['grade'];

export const gradeForScore = (score: number): SustainabilityGrade =>
  SUSTAINABILITY_GRADES.find((band) => score >= band.min)!.grade;

export const SUSTAINABILITY_PILLARS = [
  { key: 'embodiedCarbon', label: 'Embodied carbon', weight: 0.35 },
  { key: 'operationalEnergy', label: 'Operational energy', weight: 0.25 },
  { key: 'supplierEsg', label: 'Supplier ESG', weight: 0.25 },
  { key: 'verifiedDocumentation', label: 'Verified documentation', weight: 0.15 },
] as const;
export type SustainabilityPillarKey = (typeof SUSTAINABILITY_PILLARS)[number]['key'];

/** Score assumed for a supplier without an EcoVadis rating, and the penalty when any theme is below 30. */
export const UNRATED_SUPPLIER_SCORE = 25;
export const WEAK_THEME_THRESHOLD = 30;
export const WEAK_THEME_PENALTY = 5;

export const SustainabilityPillarSchema = z.object({
  key: z.enum(
    SUSTAINABILITY_PILLARS.map((pillar) => pillar.key) as [
      SustainabilityPillarKey,
      ...SustainabilityPillarKey[],
    ],
  ),
  label: z.string(),
  weight: z.number(),
  score: z.number().min(0).max(100),
  inputs: z.array(z.string()),
});
export type SustainabilityPillar = z.infer<typeof SustainabilityPillarSchema>;

export const SustainabilityScoreSchema = z.object({
  score: z.number().min(0).max(100),
  grade: z.enum(
    SUSTAINABILITY_GRADES.map((band) => band.grade) as [SustainabilityGrade, ...SustainabilityGrade[]],
  ),
  pillars: z.array(SustainabilityPillarSchema),
  flags: z.array(z.string()),
  preview: z.literal(true),
  note: z.string(),
});
export type SustainabilityScore = z.infer<typeof SustainabilityScoreSchema>;
