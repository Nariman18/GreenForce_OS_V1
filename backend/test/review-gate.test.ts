import type { ComplianceResult, ProjectSetup } from '@greenforce/shared';
import { describe, expect, it } from 'vitest';
import { addBusinessDays, hoursUntil } from '../src/common/business-days.js';
import { loadConfig } from '../src/config/env.js';
import { demoPdf } from '../src/db/seed/demo-pdf.js';
import { evaluate } from '../src/modules/compliance/engine/engine.js';
import type { EngineMaterial, EvaluationInput } from '../src/modules/compliance/engine/types.js';
import { energyClassScale, normaliseEnergyClass } from '../src/modules/integrations/eprel.client.js';
import { toEcovadisRating } from '../src/modules/integrations/ecovadis.client.js';
import { DEMO_PROPERTIES } from '../src/modules/properties/demo/fixtures.js';
import { SealService } from '../src/modules/seal/seal.service.js';
import { entryChecklist, requiresSecondApproval } from '../src/modules/submissions/submissions.service.js';
import { limitScore } from '../src/modules/sustainability/sustainability-score.js';

const NORDHAVN: ProjectSetup = {
  jurisdiction: 'DK',
  projectNature: 'new_build',
  buildingType: 'office',
  heating: 'district_heating',
  fundingRoute: 'private',
  constructionClass: 'CC3',
  fireClass: 'BK3',
  exemptUse: 'none',
  applicationDate: '2025-09-15',
  grossFloorAreaM2: 4200,
};

function nordhavn(extra: Partial<EvaluationInput> = {}): EvaluationInput {
  const property = DEMO_PROPERTIES.find((candidate) => candidate.sourceRef === 'dk-nordhavn-sandkaj-7')!;
  return {
    projectId: '00000000-0000-4000-8000-000000000001',
    setup: NORDHAVN,
    measurements: { jurisdiction: 'DK', lcaGwpTotal: 8.1, energyDemandKwh: 38.5 },
    property: { data: property.data, overlays: property.overlays },
    evidence: [],
    selectedMaterials: [],
    ruleSignOffs: new Map(),
    today: '2026-11-23',
    ...extra,
  };
}

const rule = (result: ComplianceResult, id: string) => result.rules.find((entry) => entry.ruleId === id)!;

const concrete = (overrides: Partial<EngineMaterial> = {}): EngineMaterial => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  name: 'Low-carbon ready-mix C30/37 (CEM II/C-M)',
  category: 'concrete',
  gwp: 182,
  gwpUnit: 'kg CO₂e/m³',
  epdValid: true,
  supplierCounted: true,
  attributes: {},
  quantity: 1450,
  replaced: { name: 'Standard ready-mix C30/37 (CEM I)', gwp: 291 },
  ...overrides,
});

describe('swap to recommended (P1-07)', () => {
  it('re-runs the climate check with the swapped material and moves the result under the limit', () => {
    const before = rule(evaluate(nordhavn()), 'DK-LCA-LIMIT');
    expect(before.verdict).toBe('FAILS');

    const after = rule(evaluate(nordhavn({ selectedMaterials: [concrete()] })), 'DK-LCA-LIMIT');
    expect(after.check?.measured).toBeCloseTo(7.35, 2);
    expect(after.check?.status).toBe('PASS');
    expect(after.check?.explanation).toContain('adjusted for material swaps');
  });

  it('ignores swaps without a recorded quantity', () => {
    const result = rule(
      evaluate(nordhavn({ selectedMaterials: [concrete({ quantity: null })] })),
      'DK-LCA-LIMIT',
    );
    expect(result.check?.measured).toBe(8.1);
  });
});

describe('rule provenance (P1-10)', () => {
  it('shows the signed-off version and next review only when the sign-off matches the code version', () => {
    const signOff = {
      signedOffBy: 'Head',
      signedOffAt: '2026-11-01T09:00:00.000Z',
      nextReviewAt: '2027-11-01',
    };
    const current = evaluate(
      nordhavn({ ruleSignOffs: new Map([['DK-LCA-LIMIT', { version: '2025.07', ...signOff }]]) }),
    );
    expect(rule(current, 'DK-LCA-LIMIT').provenance).toMatchObject({
      version: '2025.07',
      status: 'SIGNED_OFF',
      nextReviewAt: '2027-11-01',
    });
    const stale = evaluate(
      nordhavn({ ruleSignOffs: new Map([['DK-LCA-LIMIT', { version: '2024.01', ...signOff }]]) }),
    );
    expect(rule(stale, 'DK-LCA-LIMIT').provenance.status).toBe('NOT_SIGNED_OFF');
  });
});

describe('funding (P1-08)', () => {
  it('qualifies a private Danish new build with declared LCA and energy for the EIFO green loan', () => {
    const eifo = rule(evaluate(nordhavn()), 'DK-FUND-EIFO');
    expect(eifo.applicability).toBe('APPLIES');
    expect(eifo.criteria.every((criterion) => criterion.status === 'MET')).toBe(true);
    expect(eifo.evidence.map((entry) => entry.requirement.key)).toEqual([
      'investment-plan',
      'green-effect',
      'co-financing',
      'company-documents',
    ]);
    expect(rule(evaluate(nordhavn()), 'DK-FUND-LBF').applicability).toBe('SET_ASIDE');
  });
});

describe('review gate', () => {
  it('requires a second approver for CC3+ or BK3+ only', () => {
    expect(requiresSecondApproval(NORDHAVN)).toBe(true);
    expect(requiresSecondApproval({ ...NORDHAVN, constructionClass: 'CC2', fireClass: 'BK3' })).toBe(true);
    expect(requiresSecondApproval({ ...NORDHAVN, constructionClass: 'CC2', fireClass: 'BK2' })).toBe(false);
    expect(requiresSecondApproval({ jurisdiction: 'DE' })).toBe(false);
  });

  it('lists what blocks submission in the entry checklist', () => {
    const checklist = entryChecklist(evaluate(nordhavn()), 2);
    expect(checklist.ready).toBe(false);
    const unmet = checklist.items.filter((item) => !item.met).map((item) => item.key);
    expect(unmet).toEqual(expect.arrayContaining(['evidence_provided', 'no_failures', 'not_locked']));
    expect(checklist.items.find((item) => item.key === 'no_failures')?.details[0]).toMatch(/^DK-|BR18/);
  });

  it('sets the decision deadline 5 business days out, skipping weekends', () => {
    const friday = new Date('2026-11-20T10:00:00.000Z');
    expect(addBusinessDays(friday, 5).toISOString()).toBe('2026-11-27T10:00:00.000Z');
    expect(hoursUntil(new Date('2026-11-23T10:00:00.000Z'), friday)).toBe(72);
  });
});

describe('sustainability score (§3)', () => {
  it('scores a measured value against its limit', () => {
    expect(limitScore(3.75, 7.5)).toBe(100);
    expect(limitScore(7.5, 7.5)).toBe(40);
    expect(limitScore(10, 7.5)).toBeCloseTo(0);
    expect(limitScore(12, 7.5)).toBe(0);
  });
});

describe('EPREL energy classes', () => {
  it('decodes EPREL class ranges and normalises a class on its own scale', () => {
    expect(energyClassScale('A_G')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(energyClassScale('APPP_D')).toEqual(['A+++', 'A++', 'A+', 'A', 'B', 'C', 'D']);
    expect(normaliseEnergyClass('A', ['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe(100);
    expect(normaliseEnergyClass('F', ['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe(17);
    expect(normaliseEnergyClass(null, ['A'])).toBeNull();
  });
});

describe('EcoVadis scorecard mapping', () => {
  it('reads the overall score and the four themes', () => {
    expect(
      toEcovadisRating({ globalScore: 62, themes: { ENV: 70, LAB: 58, ETH: 61, SUP: 28 }, medal: 'Silver' }),
    ).toMatchObject({ overallScore: 62, environment: 70, sustainableProcurement: 28, medal: 'Silver' });
    expect(() => toEcovadisRating({})).toThrow(/no overall score/);
  });
});

describe('passport seal', () => {
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256',
  });
  const sealer = new SealService(config);
  const payload = {
    greenforceId: 'GF-DK-0000-0001',
    version: 1,
    fingerprint: 'a'.repeat(64),
    sealedAt: '2026-11-23T10:00:00.000Z',
  };

  it('signs with Ed25519, verifies, and rejects a changed fingerprint', async () => {
    const seal = await sealer.seal(payload);
    expect(seal).toMatchObject({ level: 'ADVANCED', algorithm: 'Ed25519', keyId: sealer.keyId });
    expect(await sealer.verify(seal, payload)).toBe(true);
    expect(await sealer.verify(seal, { ...payload, fingerprint: 'b'.repeat(64) })).toBe(false);
    expect(sealer.jwks().keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519', kid: sealer.keyId });
  });
});

describe('sample PDFs (P2-11)', () => {
  it('builds a multi-page PDF marked as a demo document', () => {
    const pdf = demoPdf({
      title: 'LCA report',
      reference: 'Doc. X-001',
      issuer: 'Demo consultancy',
      subject: 'Demo project',
      sections: Array.from({ length: 12 }, (_, index) => ({
        heading: `Section ${index + 1}`,
        lines: Array.from({ length: 4 }, () =>
          'A long line of report text that should wrap across the page. '.repeat(3),
        ),
      })),
    }).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toMatch(/\/Count [2-9]/);
    expect(pdf).toContain('DEMO DOCUMENT');
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
