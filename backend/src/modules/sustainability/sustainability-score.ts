import {
  type ComplianceResult,
  gradeForScore,
  type ProjectProduct,
  SUSTAINABILITY_PILLARS,
  type SustainabilityPillar,
  type SustainabilityPillarKey,
  type SustainabilityScore,
  UNRATED_SUPPLIER_SCORE,
  WEAK_THEME_PENALTY,
  WEAK_THEME_THRESHOLD,
} from '@greenforce/shared';
import type { SelectedMaterial } from '../materials/material-mapper.js';

const LCA_LIMIT_RULE = 'DK-LCA-LIMIT';
/** Score used for embodied carbon when the project has no LCA duty (e.g. most renovations). */
const NO_LCA_DUTY_SCORE = 70;
/** Score used for operational energy when no energy calculation exists yet. */
const NO_ENERGY_DATA_SCORE = 50;

const clamp = (value: number) => Math.min(100, Math.max(0, value));
const round = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Measured value against its limit: half the limit or better scores 100, exactly at the limit 40, and the score
 * reaches 0 at a third above the limit.
 */
export const limitScore = (measured: number, limit: number): number =>
  clamp(100 - (measured / limit - 0.5) * 120);

export interface SustainabilityInput {
  result: ComplianceResult;
  selected: SelectedMaterial[];
  products: ProjectProduct[];
}

/**
 * GreenForce sustainability grade A–G (CTO feedback §3) — an illustrative preview, kept outside the passport fingerprint.
 * Embodied carbon 35% · operational energy 25% · supplier ESG 25% · verified documentation 15%.
 */
export function scoreSustainability({
  result,
  selected,
  products,
}: SustainabilityInput): SustainabilityScore {
  const flags: string[] = [];
  const applicable = result.rules.filter((rule) => rule.applicability === 'APPLIES');

  /* 1. Embodied carbon: LCA vs limit (70%) + share of selected materials with a valid EPD (30%). */
  const lcaRule = applicable.find((rule) => rule.ruleId === LCA_LIMIT_RULE);
  const lcaCheck = lcaRule?.check;
  let lcaScore = NO_LCA_DUTY_SCORE;
  let lcaInput = 'No LCA duty for this project — neutral 70.';
  if (lcaRule) {
    if (lcaCheck?.measured != null && lcaCheck.limit) {
      lcaScore = limitScore(lcaCheck.measured, lcaCheck.limit);
      lcaInput = `LCA ${lcaCheck.measured} vs limit ${lcaCheck.limit} ${lcaCheck.unit} → ${Math.round(lcaScore)}.`;
    } else {
      lcaScore = 0;
      lcaInput = 'LCA required but no result declared → 0.';
      flags.push('The LCA result is not declared.');
    }
  }
  const withEpd = selected.filter(({ material }) => material.epd?.valid).length;
  const epdShare = selected.length ? withEpd / selected.length : 0;
  const embodied = 0.7 * lcaScore + 0.3 * epdShare * 100;

  /* 2. Operational energy: demand vs frame/target (60%) + EPREL classes normalised (40%). */
  const energyCheck = applicable.find(
    (rule) => rule.category === 'energy' && rule.check?.measured != null && rule.check.limit,
  )?.check;
  const energyScore = energyCheck ? limitScore(energyCheck.measured!, energyCheck.limit!) : null;
  const classes = products.flatMap((product) =>
    product.normalisedScore === null ? [] : [product.normalisedScore],
  );
  const eprelScore = classes.length ? mean(classes) : null;
  if (energyScore === null) flags.push('No energy calculation is declared yet.');
  const operational =
    energyScore !== null && eprelScore !== null
      ? 0.6 * energyScore + 0.4 * eprelScore
      : (energyScore ?? eprelScore ?? NO_ENERGY_DATA_SCORE);

  /* 3. Supplier ESG: spend-weighted EcoVadis overall; unrated = 25; any theme below 30 costs 5 points. */
  const bySupplier = new Map<
    string,
    { name: string; weight: number; score: number; weak: boolean; rated: boolean }
  >();
  const anySpend = selected.some((entry) => entry.spendAmount);
  for (const { material, spendAmount } of selected) {
    const { supplier } = material;
    const weight = anySpend ? (spendAmount ?? 0) : 1;
    const themes = supplier.esg ? Object.values(supplier.esg.themes).filter((value) => value !== null) : [];
    const current = bySupplier.get(supplier.id);
    bySupplier.set(supplier.id, {
      name: supplier.name,
      weight: (current?.weight ?? 0) + weight,
      score: supplier.esg?.overallScore ?? UNRATED_SUPPLIER_SCORE,
      weak: themes.some((value) => value < WEAK_THEME_THRESHOLD),
      rated: Boolean(supplier.esg),
    });
  }
  const suppliers = [...bySupplier.values()].filter((entry) => entry.weight > 0);
  const totalWeight = suppliers.reduce((sum, entry) => sum + entry.weight, 0);
  for (const entry of suppliers) {
    if (!entry.rated)
      flags.push(`${entry.name} has no EcoVadis rating (counted as ${UNRATED_SUPPLIER_SCORE}).`);
    else if (entry.weak)
      flags.push(`${entry.name} scores below ${WEAK_THEME_THRESHOLD} on an EcoVadis theme.`);
  }
  const weakCount = suppliers.filter((entry) => entry.weak).length;
  const esg = totalWeight
    ? clamp(
        suppliers.reduce((sum, entry) => sum + entry.score * entry.weight, 0) / totalWeight -
          WEAK_THEME_PENALTY * weakCount,
      )
    : 0;

  /* 4. Verified documentation: verified = 1, provided = 0.5. */
  const { proofProvided, proofVerified } = result.readiness;
  const documentation = proofProvided.total
    ? (100 * (proofVerified.done + 0.5 * (proofProvided.done - proofVerified.done))) / proofProvided.total
    : 100;

  const values: Record<SustainabilityPillarKey, { score: number; inputs: string[] }> = {
    embodiedCarbon: {
      score: embodied,
      inputs: [lcaInput, `${withEpd} of ${selected.length} selected materials have a valid EPD.`],
    },
    operationalEnergy: {
      score: operational,
      inputs: [
        energyCheck
          ? `Energy demand ${energyCheck.measured} vs ${energyCheck.limit} ${energyCheck.unit} → ${Math.round(energyScore!)}.`
          : 'No energy calculation declared.',
        classes.length
          ? `${classes.length} EPREL product(s), average class score ${Math.round(eprelScore!)}.`
          : 'No EPREL-registered products listed.',
      ],
    },
    supplierEsg: {
      score: esg,
      inputs: [
        suppliers.length
          ? `${suppliers.filter((entry) => entry.rated).length} of ${suppliers.length} suppliers rated by EcoVadis, ${anySpend ? 'spend-weighted' : 'equally weighted (no spend recorded)'}.`
          : 'No materials selected.',
      ],
    },
    verifiedDocumentation: {
      score: documentation,
      inputs: [
        `${proofVerified.done} verified and ${proofProvided.done - proofVerified.done} provided of ${proofProvided.total} required documents.`,
      ],
    },
  };

  const pillars: SustainabilityPillar[] = SUSTAINABILITY_PILLARS.map((pillar) => ({
    key: pillar.key,
    label: pillar.label,
    weight: pillar.weight,
    score: round(clamp(values[pillar.key].score)),
    inputs: values[pillar.key].inputs,
  }));
  const score = Math.round(pillars.reduce((sum, pillar) => sum + pillar.weight * pillar.score, 0));
  return {
    score,
    grade: gradeForScore(score),
    pillars,
    flags,
    preview: true,
    note: 'Illustrative preview — weights are not yet signed off. GreenForce grade, not an EcoVadis medal; kept outside the passport fingerprint.',
  };
}
