import type { Type } from '@nestjs/common';
import type { ProjectMeasurements, ProjectSetup, Role, User } from '@greenforce/shared';
import bcrypt from 'bcryptjs';
import type { AppConfig } from '../../config/env.js';
import { BCRYPT_ROUNDS, toUser } from '../../modules/auth/auth.service.js';
import { rulesetFor } from '../../modules/compliance/engine/engine.js';
import { EvidenceService } from '../../modules/evidence/evidence.service.js';
import { FileStorageService } from '../../modules/evidence/file-storage.service.js';
import { MaterialsService } from '../../modules/materials/materials.service.js';
import { ProjectsService } from '../../modules/projects/projects.service.js';
import { SubmissionsService } from '../../modules/submissions/submissions.service.js';
import { toDateColumn } from '../../common/clock.js';
import type { Database } from '../prisma.js';
import { MATERIALS, SUPPLIERS } from './catalog.js';
import { type DemoDocument, demoPdf } from './demo-pdf.js';

/** Resolves providers from the Nest container (an application context or a ModuleRef). */
export interface ServiceResolver {
  get<T>(type: Type<T>, options: { strict: false }): T;
}

interface DemoEvidence extends Omit<DemoDocument, 'subject'> {
  ruleId: string;
  requirementKey: string;
}

interface DemoProject {
  name: string;
  jurisdiction: 'DK' | 'DE';
  sourceRef: string;
  setup: ProjectSetup;
  measurements: ProjectMeasurements;
  materials: { name: string; quantity?: number; spendAmount?: number }[];
  evidence: DemoEvidence[];
  /** Submit for Green Wave review after seeding, so the admin queue has work. */
  submit?: string;
}

const CLIENT_ORG = {
  name: 'Nariman Inc. Builders (demo)',
  kind: 'CLIENT',
  tier: 'BLOOM',
  country: 'DK',
} as const;
const GREEN_WAVE_ORG = { name: 'Green Wave (demo)', kind: 'GREEN_WAVE', tier: null, country: 'DK' } as const;

/** Demo Green Wave staff; all share DEMO_USER_PASSWORD. Neutral names — these are role accounts, not people. */
export const DEMO_STAFF: { email: string; name: string; role: Role }[] = [
  { email: 'head.compliance@greenforce.dev', name: 'Head of Compliance (demo)', role: 'GW_HEAD' },
  { email: 'analyst@greenforce.dev', name: 'Compliance Analyst (demo)', role: 'GW_ANALYST' },
  { email: 'gw-admin@greenforce.dev', name: 'Green Wave Admin (demo)', role: 'GW_ADMIN' },
];

/** Rule packs Green Wave has signed off in the demo (Germany stays a demonstration pack without sign-off). */
const SIGNED_OFF_JURISDICTIONS = ['DK'] as const;
const SIGN_OFF_REVIEW_MONTHS = 12;

const DEMO_ISSUER = 'Nordic Building Consult ApS (fictitious demo consultancy)';

const DEMO_PROJECTS: DemoProject[] = [
  {
    name: 'Tingbjerg Block C — social housing renovation',
    jurisdiction: 'DK',
    sourceRef: 'dk-tingbjerg-12',
    setup: {
      jurisdiction: 'DK',
      projectNature: 'major_renovation',
      buildingType: 'multi_storey_residential',
      heating: 'district_heating',
      fundingRoute: 'social_housing',
      constructionClass: 'CC2',
      fireClass: 'BK2',
      exemptUse: 'none',
      applicationDate: '2026-03-02',
      grossFloorAreaM2: 6840,
    },
    measurements: { jurisdiction: 'DK', energyLabelClass: 'D', energyLabelNumber: '311845207' },
    materials: [
      { name: 'Stone wool batt 37', quantity: 2900, spendAmount: 410_000 },
      { name: 'Triple-glazed timber-aluminium window', quantity: 612, spendAmount: 2_350_000 },
    ],
    evidence: [
      {
        ruleId: 'DK-FUND-LBF',
        requirementKey: 'helhedsplan',
        title: 'Helhedsplan — Tingbjerg Block C',
        reference: 'Doc. TB-C-HP-001 · Rev. B · 2026-01-20',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Background',
            lines: [
              'Block C (1958) comprises 96 dwellings over four storeys. The comprehensive plan addresses moisture damage, poor thermal performance and missing step-free access.',
            ],
          },
          {
            heading: 'Scope of works',
            lines: [
              '- External wall insulation, 200 mm stone wool with ventilated cladding.',
              '- Replacement of all windows with triple-glazed timber-aluminium units.',
              '- Balanced mechanical ventilation with heat recovery in every dwelling.',
              '- Two new lifts and step-free entrances.',
            ],
          },
          {
            heading: 'Phasing',
            lines: ['Phase 1 (2026): stairwells A–C. Phase 2 (2027): stairwells D–F. Completion Q2 2028.'],
          },
          {
            heading: 'Expected effect',
            lines: ['Energy label improvement from D to B; heating demand reduced by approx. 45 %.'],
          },
        ],
      },
      {
        ruleId: 'DK-FUND-LBF',
        requirementKey: 'condition-survey',
        title: 'Technical condition survey',
        reference: 'Doc. TB-C-TS-004 · Rev. A · 2025-11-14',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Method',
            lines: [
              'Visual inspection of all stairwells, moisture measurements in 24 points, thermography of gables.',
            ],
          },
          {
            heading: 'Findings',
            lines: [
              '- Moisture damage in north and east gable walls (up to 22 % wood moisture equivalent).',
              '- Single-glazed stairwell windows with failed putty.',
              '- Exhaust-only ventilation; condensation reported in 31 dwellings.',
            ],
          },
          { heading: 'Conclusion', lines: ['The building envelope requires renovation within five years.'] },
        ],
      },
      {
        ruleId: 'DK-FUND-LBF',
        requirementKey: 'financing',
        title: 'Financing plan and budget',
        reference: 'Doc. TB-C-FIN-002 · 2026-01-27',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Budget',
            lines: ['Total construction cost DKK 148.6 m incl. VAT; consultancy and contingency DKK 21.3 m.'],
          },
          {
            heading: 'Financing',
            lines: [
              '- Mortgage loan with Landsbyggefonden support: DKK 132.0 m.',
              '- Department own funds: DKK 9.4 m.',
              '- Municipal guarantee requested for the remaining loan.',
            ],
          },
          { heading: 'Rent consequence', lines: ['Average rent increase 4.8 % after completion.'] },
        ],
      },
      {
        ruleId: 'DK-FUND-LBF',
        requirementKey: 'tenant-approval',
        title: 'Department meeting resolution',
        reference: 'Minutes · Department meeting · 2026-02-11',
        issuer: 'Tingbjerg Block C tenants’ board (demo)',
        sections: [
          {
            heading: 'Resolution',
            lines: [
              'The department meeting approved the comprehensive plan: 71 votes for, 12 against, 4 abstentions.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-FUND-LBF',
        requirementKey: 'municipal-approval',
        title: 'Municipal approval of the renovation project',
        reference: 'Københavns Kommune (demo) · Case 2026-0412 · 2026-02-24',
        issuer: 'Municipal housing administration (demo)',
        sections: [
          {
            heading: 'Decision',
            lines: [
              'The municipality approves the project and the guarantee for the remaining loan, subject to Landsbyggefonden support.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-ENERGY-RENO',
        requirementKey: 'u-values',
        title: 'U-value documentation for renewed building parts',
        reference: 'Doc. TB-C-EN-007 · Rev. A · 2026-01-30',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Calculated U-values (DS 418)',
            lines: [
              '- External walls after renovation: U = 0.18 W/m²K (BR18 requirement 0.18).',
              '- Windows: Uw = 0.78 W/m²K; energy gain Eref = 12 kWh/m² per year.',
              '- Roof: U = 0.12 W/m²K.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-ENERGY-RENO',
        requirementKey: 'product-data',
        title: 'Product data sheets — insulation and windows',
        reference: 'Doc. TB-C-PD-003 · 2026-01-30',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Products',
            lines: [
              '- Stone wool batt 37 (λD = 0.037 W/mK, Euroclass A1).',
              '- Triple-glazed timber-aluminium window, Ug = 0.5 W/m²K.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-STRUCT',
        requirementKey: 'structural-report',
        title: 'Structural documentation report — balconies and lift shafts',
        reference: 'Doc. TB-C-K-002 · Rev. A · 2026-01-22',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Scope',
            lines: [
              'New lift shafts in in-situ concrete and replacement balconies on steel brackets; existing load-bearing walls retained.',
            ],
          },
          {
            heading: 'Basis of design',
            lines: ['Eurocodes with Danish national annexes; construction class CC2.'],
          },
        ],
      },
      {
        ruleId: 'DK-STRUCT',
        requirementKey: 'certified-engineer',
        title: 'Statement by certified structural engineer',
        reference: 'Statement · 2026-01-22',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Statement',
            lines: [
              'The structural documentation has been prepared by a certified structural engineer (certification class 2, demo).',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-FIRE',
        requirementKey: 'fire-strategy',
        title: 'Fire strategy report',
        reference: 'Doc. TB-C-BR-001 · Rev. B · 2026-01-25',
        issuer: DEMO_ISSUER,
        sections: [
          { heading: 'Classification', lines: ['Fire class BK2; use category 4 (dwellings).'] },
          {
            heading: 'Strategy',
            lines: [
              '- Escape routes via two independent stairwells per block section.',
              '- New external insulation and cladding class A2-s1,d0 or better.',
              '- Fire-stopping at every storey in the ventilated cavity.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-FIRE',
        requirementKey: 'certified-fire',
        title: 'Statement by certified fire consultant',
        reference: 'Statement · 2026-01-25',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Statement',
            lines: [
              'The fire documentation has been prepared by a certified fire consultant (fire class 2, demo).',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-FIRE',
        requirementKey: 'fire-resistance',
        title: 'Fire-resistance documentation of products',
        reference: 'Doc. TB-C-BR-004 · 2026-01-26',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Products',
            lines: [
              '- Stone wool batt 37: Euroclass A1 (EN 13501-1).',
              '- Cavity fire barriers: EI 30 per tested system.',
            ],
          },
        ],
      },
    ],
    submit: 'Ready for the Landsbyggefonden application — please review.',
  },
  {
    name: 'Nordhavn Pier 7 — office new build',
    jurisdiction: 'DK',
    sourceRef: 'dk-nordhavn-sandkaj-7',
    setup: {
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
    },
    measurements: {
      jurisdiction: 'DK',
      lcaGwpTotal: 8.1,
      lcaConstructionProcess: 1.2,
      energyDemandKwh: 38.5,
    },
    // 1 450 m³ of CEM I concrete: swapping to the low-carbon mix lowers the LCA to ≈ 7.35, under the 7.5 limit.
    materials: [
      { name: 'Standard ready-mix C30/37 (CEM I)', quantity: 1450, spendAmount: 2_610_000 },
      { name: 'CLT panel, spruce (5-layer)', quantity: 820, spendAmount: 4_920_000 },
    ],
    evidence: [
      {
        ruleId: 'DK-LCA-DOC',
        requirementKey: 'lca-report',
        title: 'LCAbyg report — Nordhavn Pier 7',
        reference: 'Doc. NH7-LCA-001 · Rev. C · 2025-08-29',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Scope and method',
            lines: [
              'Whole-building LCA in LCAbyg per BR18 §297, reference period 50 years, modules A1–A3, B4, B6, C3–C4.',
            ],
          },
          {
            heading: 'Result',
            lines: [
              '- Total: 8.1 kg CO₂e/m² per year (BR18 limit for this application: 7.5).',
              '- Largest contributor: ready-mix concrete C30/37 CEM I in core and foundations (1 450 m³).',
            ],
          },
          {
            heading: 'Recommendation',
            lines: [
              'Replacing CEM I concrete with a CEM II/C-M mix reduces the result to approx. 7.35 kg CO₂e/m² per year.',
            ],
          },
        ],
      },
      {
        ruleId: 'DK-STRUCT',
        requirementKey: 'structural-report',
        title: 'Structural documentation report',
        reference: 'Doc. NH7-K-010 · Rev. B · 2025-08-15',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Structural system',
            lines: ['Hybrid concrete core with CLT floor slabs on glulam beams; construction class CC3.'],
          },
          {
            heading: 'Basis of design',
            lines: ['Eurocodes with Danish national annexes; consequence class CC3, KFI = 1.1.'],
          },
        ],
      },
      {
        ruleId: 'DK-FUND-EIFO',
        requirementKey: 'investment-plan',
        title: 'Investment budget and financing plan',
        reference: 'Doc. NH7-FIN-001 · 2025-10-02',
        issuer: DEMO_ISSUER,
        sections: [
          {
            heading: 'Investment',
            lines: ['Total investment DKK 186 m excl. VAT; requested EIFO green loan DKK 60 m.'],
          },
          {
            heading: 'Financing split',
            lines: [
              '- Bank construction loan: DKK 80 m.',
              '- EIFO green loan: DKK 60 m.',
              '- Equity: DKK 46 m.',
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Berlin Mitte Offices — Invalidenstraße 7',
    jurisdiction: 'DE',
    sourceRef: 'de-berlin-invalidenstrasse-7',
    setup: {
      jurisdiction: 'DE',
      projectNature: 'new_build',
      buildingType: 'office',
      fundingRoute: 'private',
      buildingClass: 'GK5',
      applicationDate: '2026-03-01',
      grossFloorAreaM2: 11700,
      energyTargetKwh: 50,
    },
    measurements: { jurisdiction: 'DE', energyDemandKwh: 68 },
    materials: [{ name: 'Recycled-content steel sections S355 (EAF)', quantity: 940 }],
    evidence: [
      {
        ruleId: 'DE-ENERGY',
        requirementKey: 'energy-report',
        title: 'Energy design report — Berlin Mitte Offices',
        reference: 'Doc. BMO-EN-002 · 2026-02-10',
        issuer: 'Spree Energieplanung GmbH (fictitious demo consultancy)',
        sections: [
          {
            heading: 'Result',
            lines: [
              'Design demand: 68 kWh/m² per year. Project target: 50 kWh/m² per year (not a statutory threshold).',
            ],
          },
        ],
      },
      {
        ruleId: 'DE-FIRE',
        requirementKey: 'fire-strategy',
        title: 'Fire strategy — Berlin Mitte Offices',
        reference: 'Doc. BMO-BS-001 · 2026-02-12',
        issuer: 'Spree Energieplanung GmbH (fictitious demo consultancy)',
        sections: [
          {
            heading: 'Classification',
            lines: ['Building class GK5 declared. State-specific requirements require professional review.'],
          },
        ],
      },
    ],
  },
];

export interface SeedResult {
  user: User;
  projects: number;
  materials: number;
}

/**
 * Removes all stored files and every project, property and catalog row. Users and organisations stay so a reset keeps
 * the current session valid; rule sign-offs are governance records and stay too.
 * Files go first: if that fails, the database is left untouched.
 */
export async function clearDemoData(db: Database, storage: FileStorageService): Promise<void> {
  await storage.clear();
  // Deleting projects cascades to evidence, submissions, passport versions, shares, selections, products and history.
  await db.$transaction([
    db.project.deleteMany(),
    db.property.deleteMany(),
    db.material.deleteMany(),
    db.supplier.deleteMany(),
  ]);
}

function upsertOrganization(db: Database, org: typeof CLIENT_ORG | typeof GREEN_WAVE_ORG) {
  return db.organization.upsert({ where: { name: org.name }, update: org, create: org });
}

async function upsertUser(
  db: Database,
  passwordHash: string,
  profile: { email: string; name: string; role: Role; organizationId: string },
) {
  const email = profile.email.toLowerCase();
  const data = {
    name: profile.name,
    role: profile.role,
    organizationId: profile.organizationId,
    passwordHash,
  };
  return db.user.upsert({
    where: { email },
    update: data,
    create: { email, ...data },
    include: { organization: true },
  });
}

/** The demo client admin and the Green Wave staff accounts. */
async function upsertDemoUsers(db: Database, config: AppConfig): Promise<{ client: User; head: User }> {
  if (!config.DEMO_USER_PASSWORD) throw new Error('DEMO_USER_PASSWORD must be set to seed the demo accounts');
  const passwordHash = await bcrypt.hash(config.DEMO_USER_PASSWORD, BCRYPT_ROUNDS);
  const [clientOrg, greenWave] = await Promise.all([
    upsertOrganization(db, CLIENT_ORG),
    upsertOrganization(db, GREEN_WAVE_ORG),
  ]);
  const client = await upsertUser(db, passwordHash, {
    email: config.DEMO_USER_EMAIL,
    name: 'Nariman Aliyev',
    role: 'CLIENT_ADMIN',
    organizationId: clientOrg.id,
  });
  const staff = [];
  for (const member of DEMO_STAFF) {
    staff.push(await upsertUser(db, passwordHash, { ...member, organizationId: greenWave.id }));
  }
  return { client: toUser(client), head: toUser(staff[0]!) };
}

/**
 * For a database that already holds demo data (e.g. one created before the review gate): adds the Green Wave
 * organisation and any missing staff account, and returns the Head of Compliance. Existing users, including the
 * demo client and staff whose password was changed, are left exactly as they are.
 */
async function ensureDemoStaff(db: Database, config: AppConfig): Promise<User> {
  const greenWave = await db.organization.upsert({
    where: { name: GREEN_WAVE_ORG.name },
    update: {},
    create: GREEN_WAVE_ORG,
  });
  const existing = new Set(
    (await db.user.findMany({ where: { email: { in: DEMO_STAFF.map((member) => member.email) } } })).map(
      (user) => user.email,
    ),
  );
  const missing = DEMO_STAFF.filter((member) => !existing.has(member.email));
  if (missing.length > 0) {
    if (!config.DEMO_USER_PASSWORD)
      throw new Error('DEMO_USER_PASSWORD must be set to seed the demo accounts');
    const passwordHash = await bcrypt.hash(config.DEMO_USER_PASSWORD, BCRYPT_ROUNDS);
    for (const member of missing) {
      await db.user.create({ data: { ...member, organizationId: greenWave.id, passwordHash } });
    }
  }
  const head = await db.user.findUniqueOrThrow({
    where: { email: DEMO_STAFF[0]!.email },
    include: { organization: true },
  });
  return toUser(head);
}

/** Head of Compliance sign-off for the Danish rule pack (kept if already signed off). */
async function seedRuleSignOffs(db: Database, head: User): Promise<void> {
  const signedOffAt = new Date();
  const nextReviewAt = new Date(signedOffAt);
  nextReviewAt.setUTCMonth(nextReviewAt.getUTCMonth() + SIGN_OFF_REVIEW_MONTHS);
  for (const jurisdiction of SIGNED_OFF_JURISDICTIONS) {
    const ruleset = rulesetFor(jurisdiction);
    for (const rule of ruleset.rules) {
      const version = rule.version ?? ruleset.version;
      await db.ruleSignOff.upsert({
        where: { ruleId_version: { ruleId: rule.id, version } },
        update: {},
        create: {
          ruleId: rule.id,
          version,
          signedOffById: head.id,
          signedOffAt,
          nextReviewAt: toDateColumn(nextReviewAt.toISOString().slice(0, 10)),
          note: 'Demo sign-off of the Danish rule interpretation.',
        },
      });
    }
  }
}

async function seedCatalog(db: Database): Promise<Map<string, string>> {
  const supplierIds = new Map<string, string>();
  for (const { documentationValidTo, additionalInfoNote, ...supplier } of SUPPLIERS) {
    const row = await db.supplier.create({
      data: {
        ...supplier,
        documentationValidTo: toDateColumn(documentationValidTo),
        additionalInfoRequired: Boolean(additionalInfoNote),
        additionalInfoNote: additionalInfoNote ?? null,
      },
    });
    supplierIds.set(supplier.name, row.id);
  }
  const materialIds = new Map<string, string>();
  for (const material of MATERIALS) {
    const row = await db.material.create({
      data: {
        supplierId: supplierIds.get(material.supplier)!,
        name: material.name,
        manufacturer: material.manufacturer,
        category: material.category,
        description: material.description,
        declaredUnit: material.declaredUnit,
        gwp: material.gwp,
        gwpUnit: material.gwpUnit,
        epdNumber: material.epd?.number ?? null,
        epdProgramOperator: material.epd?.programOperator ?? null,
        epdValidFrom: material.epd ? toDateColumn(material.epd.validFrom) : null,
        epdValidTo: material.epd ? toDateColumn(material.epd.validTo) : null,
        attributes: material.attributes,
        regions: material.regions,
      },
    });
    materialIds.set(material.name, row.id);
  }
  return materialIds;
}

/**
 * Seeds organisations, demo accounts, rule sign-offs, the catalog and demo projects — through the real services
 * (resolved from the Nest container) so history, hashes, validation and the review gate match what users produce.
 * Idempotent: if the catalog already exists it keeps all data and only adds missing Green Wave staff accounts and
 * rule sign-offs (returns null), unless `reset` is set, in which case demo data is replaced.
 */
export async function seedDemo(
  db: Database,
  config: AppConfig,
  services: ServiceResolver,
  options: { reset?: boolean } = {},
): Promise<SeedResult | null> {
  const resolve = <T>(type: Type<T>) => services.get(type, { strict: false });
  if (options.reset) await clearDemoData(db, resolve(FileStorageService));
  else if ((await db.supplier.count()) > 0) {
    await seedRuleSignOffs(db, await ensureDemoStaff(db, config));
    return null;
  }

  const { client, head } = await upsertDemoUsers(db, config);
  await seedRuleSignOffs(db, head);
  const materialIds = await seedCatalog(db);

  const projects = resolve(ProjectsService);
  const materials = resolve(MaterialsService);
  const evidence = resolve(EvidenceService);
  const submissions = resolve(SubmissionsService);

  for (const demo of DEMO_PROJECTS) {
    const project = await projects.create(client, {
      jurisdiction: demo.jurisdiction,
      sourceRef: demo.sourceRef,
      name: demo.name,
    });
    await projects.updateSetup(client, project.id, demo.setup);
    await projects.updateMeasurements(client, project.id, demo.measurements);
    for (const { name, quantity, spendAmount } of demo.materials) {
      await materials.select(client, project.id, materialIds.get(name)!, { quantity, spendAmount });
    }
    for (const { ruleId, requirementKey, ...document } of demo.evidence) {
      const data = demoPdf({ ...document, subject: `${demo.name} — ${project.property.address}` });
      await evidence.upload(
        client,
        project.id,
        { ruleId, requirementKey },
        {
          originalname: `${document.title}.pdf`,
          mimetype: 'application/pdf',
          size: data.length,
          buffer: data,
        },
      );
    }
    if (demo.submit) await submissions.submit(client, project.id, { message: demo.submit });
  }

  const projectCount = await db.project.count({ where: { organizationId: client.organization.id } });
  return { user: client, projects: projectCount, materials: MATERIALS.length };
}
