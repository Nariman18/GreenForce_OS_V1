import {
  EU_CORE_VERSION,
  type EuCore,
  JURISDICTION_LABELS,
  type NationalPack,
  type PassportContent,
  type PassportStatement,
  type ProjectProduct,
  REGULATORY_DISCLAIMER,
  VERDICT_LABELS,
} from '@greenforce/shared';
import type { ProjectEvaluation } from '../compliance/compliance.service.js';
import { rulesetFor } from '../compliance/engine/engine.js';

/** Danish LCA reference period (BR18 §297): kg CO₂e/m²/year × 50 years. */
const LCA_REFERENCE_YEARS = 50;
const DK_LCA_RULE = 'DK-LCA-DOC';

/** Everything the passport is built from: the evaluation plus the project's EPREL-registered products. */
export interface PassportInput {
  evaluation: ProjectEvaluation;
  products: ProjectProduct[];
}

/** Deterministic passport content: no timestamps of its own, so equal project state ⇒ equal fingerprint. */
export function buildPassportContent({ evaluation, products }: PassportInput): PassportContent {
  const { detail, result, input, selected } = evaluation;
  return {
    greenforceId: detail.property.greenforceId,
    projectId: detail.id,
    projectName: detail.name,
    jurisdiction: detail.jurisdiction,
    property: detail.property,
    setup: detail.setup,
    measurements: detail.measurements,
    edition: result.edition,
    summary: result.summary,
    readiness: result.readiness,
    applicableRules: result.rules.filter((rule) => rule.applicability === 'APPLIES'),
    setAsideRules: result.rules.filter((rule) => rule.applicability === 'SET_ASIDE'),
    undecidedRules: result.rules.filter((rule) => rule.applicability === 'UNDECIDED'),
    evidence: input.evidence,
    materials: selected.map(({ material }) => ({
      id: material.id,
      name: material.name,
      category: material.category,
      supplier: material.supplier.name,
      epdNumber: material.epd?.number ?? null,
      epdValid: material.epd?.valid ?? false,
      gwp: material.gwp,
      gwpUnit: material.gwpUnit,
    })),
    euCore: buildEuCore(evaluation, products),
    nationalPack: buildNationalPack(evaluation),
    statement: buildStatement(evaluation),
    disclaimer: REGULATORY_DISCLAIMER,
  };
}

/** EU core (CTO feedback §4): the same fields in every member state; nothing is filled in that was not provided. */
function buildEuCore(
  { detail, result, input, selected }: ProjectEvaluation,
  products: ProjectProduct[],
): EuCore {
  const { property, measurements } = detail;
  const data = property.data;
  const suppliers = new Map(selected.map(({ material }) => [material.supplier.id, material.supplier]));

  const lca = (() => {
    if (measurements.jurisdiction !== 'DK') {
      return {
        status: 'NOT_REQUIRED' as const,
        kgCo2ePerM2PerYear: null,
        kgCo2ePerM2Over50Years: null,
        basis: 'No life-cycle GWP requirement is modelled in this national pack.',
      };
    }
    const declared = measurements.lcaGwpTotal;
    if (declared !== undefined) {
      return {
        status: 'DECLARED' as const,
        kgCo2ePerM2PerYear: declared,
        kgCo2ePerM2Over50Years: Math.round(declared * LCA_REFERENCE_YEARS * 10) / 10,
        basis: 'Declared LCA result (BR18 §297, 50-year reference period).',
      };
    }
    const required = result.rules.find((rule) => rule.ruleId === DK_LCA_RULE)?.applicability === 'APPLIES';
    return {
      status: required ? ('MISSING' as const) : ('NOT_REQUIRED' as const),
      kgCo2ePerM2PerYear: null,
      kgCo2ePerM2Over50Years: null,
      basis: required
        ? 'An LCA is required (BR18 §297) but no result is declared yet.'
        : 'No LCA is required for this project.',
    };
  })();

  return {
    version: EU_CORE_VERSION,
    propertyIdentity: {
      greenforceId: property.greenforceId,
      nationalScheme:
        data.jurisdiction === 'DK' ? 'BFE number (Danish property register)' : 'ALKIS cadastral parcel',
      nationalId: data.jurisdiction === 'DK' ? data.bfeNumber : data.cadastralParcel,
    },
    energyPerformance:
      measurements.jurisdiction === 'DK' && measurements.energyLabelClass
        ? {
            nationalClass: measurements.energyLabelClass,
            certificateNumber: measurements.energyLabelNumber ?? null,
            basis: 'Danish energy label (energimærke) as declared by the client.',
          }
        : {
            nationalClass: null,
            certificateNumber: null,
            basis: 'No energy performance certificate declared.',
          },
    lifeCycleGwp: lca,
    constructionProducts: {
      selected: selected.length,
      withValidEpd: selected.filter(({ material }) => material.epd?.valid).length,
      basis: 'Selected products with environmental product declarations (EN 15804).',
    },
    energyRelatedProducts: products.map((product) => ({
      registrationNumber: product.registrationNumber,
      label: product.label,
      productGroup: product.product?.productGroupName ?? product.product?.productGroup ?? null,
      energyClass: product.product?.energyClass ?? null,
      scale: product.product?.scale.length
        ? `${product.product.scale[0]}–${product.product.scale.at(-1)}`
        : null,
    })),
    supplierEsg: {
      suppliers: suppliers.size,
      rated: [...suppliers.values()].filter((supplier) => supplier.esg).length,
      source: 'EcoVadis company-level ratings',
    },
    evidence: {
      documents: input.evidence.length,
      verified: input.evidence.filter((item) => item.reviewStatus === 'VERIFIED').length,
      fingerprint: 'SHA-256',
    },
  };
}

function buildNationalPack({ detail, result }: ProjectEvaluation): NationalPack {
  const ruleset = rulesetFor(detail.jurisdiction);
  const isDemo = detail.jurisdiction !== 'DK' || detail.property.source.isDemo;
  return {
    country: detail.jurisdiction,
    pack: `${JURISDICTION_LABELS[detail.jurisdiction]} rule pack ${ruleset.version}`,
    edition: result.edition?.name ?? null,
    status: isDemo ? 'DEMO' : 'LIVE',
  };
}

function buildStatement({ detail, result, input }: ProjectEvaluation): PassportStatement {
  const { summary, readiness, edition, fixList } = result;
  const property = detail.property;
  const open = fixList.length;
  const verified = input.evidence.filter((item) => item.reviewStatus === 'VERIFIED').length;
  const counts = Object.entries(summary.verdictCounts)
    .filter(([, count]) => count > 0)
    .map(([verdict, count]) => `${VERDICT_LABELS[verdict as keyof typeof VERDICT_LABELS]}: ${count}`)
    .join(', ');

  const paragraphs = [
    `This statement records the compliance status of "${detail.name}" at ${property.address} (${JURISDICTION_LABELS[detail.jurisdiction]}), GreenForce ID ${property.greenforceId}, parcel ${property.parcelId}.`,
    edition
      ? `Requirements were evaluated against ${edition.name}, in force on the declared ${edition.basisLabel.toLowerCase()} of ${edition.basisDate}.`
      : `No regulatory edition could be resolved yet: ${result.editionNote ?? 'the governing date has not been declared'}.`,
    `GreenForce checked ${summary.checked} rules: ${summary.applies} apply, ${summary.setAside} were set aside with reasons, and ${summary.undecided} cannot be decided yet. Verdicts: ${counts || 'none'}.`,
    `Readiness is ${readiness.overall}%${readiness.capped ? ' (capped while a rule fails)' : ''} — rules decided ${readiness.rulesDecided.pct}%, documents provided ${readiness.proofProvided.done}/${readiness.proofProvided.total}, verified by Green Wave ${readiness.proofVerified.done}/${readiness.proofVerified.total}, computed checks passing ${readiness.checksPassing.pct}%.`,
    `${input.evidence.length} evidence item(s) are recorded, each identified by a SHA-256 fingerprint; ${verified} verified by a Green Wave reviewer.`,
    open === 0
      ? 'There are no open compliance actions at the time of this statement.'
      : `${open} action(s) remain open, led by: ${fixList
          .slice(0, 3)
          .map((item) => `${item.title} (${VERDICT_LABELS[item.verdict]})`)
          .join('; ')}.`,
  ];

  return {
    headline: open === 0 ? 'Compliance pack complete' : `Compliance in progress — ${open} open action(s)`,
    paragraphs,
    audience: ['Owner', 'Lender', 'Plan checker / building authority'],
  };
}
