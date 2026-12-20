import { createHash } from 'node:crypto';
import {
  type ComplianceResult,
  type EntryChecklist,
  type EvidenceItem,
  type LivePassport,
  type PassportShare,
  type PassportVerification,
  type ProjectDetail,
  type ProjectMaterialsResponse,
  type ProjectSummary,
  type QueueItem,
  type ReviewWorkspace,
  SESSION_COOKIE_NAME,
  type SustainabilityScore,
} from '@greenforce/shared';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { demoPdf } from '../src/db/seed/demo-pdf.js';
import { DEMO_STAFF } from '../src/db/seed/seed.js';
import { createTestApp, DEMO_EMAIL, DEMO_PASSWORD, type TestContext } from './test-app.js';

const API = '/api/v1';
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let head: ReturnType<typeof request.agent>;
let analyst: ReturnType<typeof request.agent>;
let gwAdmin: ReturnType<typeof request.agent>;
let projectId: string;

const http = () => ctx.app.getHttpServer();
const staffEmail = (role: string) => DEMO_STAFF.find((member) => member.role === role)!.email;
const sampleDoc = (title: string) =>
  demoPdf({ title, reference: 'Doc. TEST-1', issuer: 'Test', subject: 'Test project', sections: [] });

async function login(email: string) {
  const session = request.agent(http());
  await session.post(`${API}/auth/login`).send({ email, password: DEMO_PASSWORD }).expect(200);
  return session;
}

async function projectNamed(prefix: string): Promise<string> {
  const list = (await agent.get(`${API}/projects`).expect(200)).body as ProjectSummary[];
  return list.find((project) => project.name.startsWith(prefix))!.id;
}

beforeAll(async () => {
  ctx = await createTestApp();
  agent = await login(DEMO_EMAIL);
  head = await login(staffEmail('GW_HEAD'));
  analyst = await login(staffEmail('GW_ANALYST'));
  gwAdmin = await login(staffEmail('GW_ADMIN'));
});

afterAll(async () => {
  await ctx?.close();
});

describe('health & docs', () => {
  it('reports the database as up without a session', async () => {
    const res = await request(http()).get(`${API}/health`).expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up', demoMode: false });
  });

  it('serves an OpenAPI document generated from the shared Zod schemas', async () => {
    const res = await request(http()).get('/api/docs/openapi.json').expect(200);
    const login = res.body.paths[`${API}/auth/login`].post;
    expect(JSON.stringify(login.requestBody)).toContain('email');
  });
});

describe('auth', () => {
  it('rejects requests without a session in the ApiError shape', async () => {
    const res = await request(http()).get(`${API}/projects`).expect(401);
    expect(res.body).toEqual({ statusCode: 401, error: 'Unauthorized', message: 'Sign in to continue' });
  });

  it('validates the login body with the shared schema', async () => {
    const res = await request(http()).post(`${API}/auth/login`).send({ email: 'nope' }).expect(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.details).toEqual(expect.arrayContaining([expect.stringMatching(/^email:/)]));
  });

  it('rejects a wrong password and sets an httpOnly cookie on success', async () => {
    await request(http())
      .post(`${API}/auth/login`)
      .send({ email: DEMO_EMAIL, password: 'wrong-password' })
      .expect(401);
    const res = await request(http())
      .post(`${API}/auth/login`)
      .send({ email: DEMO_EMAIL.toUpperCase(), password: DEMO_PASSWORD })
      .expect(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(res.body).not.toHaveProperty('passwordHash');
  });

  it('rejects a tampered token', async () => {
    await request(http())
      .get(`${API}/auth/me`)
      .set('Cookie', `${SESSION_COOKIE_NAME}=forged.token.value`)
      .expect(401);
  });
});

describe('seeded demo projects', () => {
  it('lists projects with readiness and open issues', async () => {
    const res = await agent.get(`${API}/projects`).expect(200);
    const projects = res.body as ProjectSummary[];
    expect(projects).toHaveLength(3);
    const nordhavn = projects.find((project) => project.name.startsWith('Nordhavn'))!;
    expect(nordhavn.greenforceId).toMatch(/^GF-DK-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(nordhavn.openIssues).toBeGreaterThan(0);
  });

  it('shows the Nordhavn office failing the 2025 climate limit', async () => {
    const list = (await agent.get(`${API}/projects`)).body as ProjectSummary[];
    const id = list.find((project) => project.name.startsWith('Nordhavn'))!.id;
    const result = (await agent.get(`${API}/projects/${id}/compliance`).expect(200)).body as ComplianceResult;
    expect(result.edition?.id).toBe('BR18-2025');
    const limit = result.rules.find((rule) => rule.ruleId === 'DK-LCA-LIMIT')!;
    expect(limit.verdict).toBe('FAILS');
    expect(result.fixList[0]?.ruleId).toBe('DK-LCA-LIMIT');
  });
});

describe('primary journey — German building documentation', () => {
  it('searches and resolves the property', async () => {
    const search = await agent
      .get(`${API}/properties/search`)
      .query({ jurisdiction: 'DE', q: 'karl-marx' })
      .expect(200);
    expect(search.body).toHaveLength(1);
    const preview = await agent
      .get(`${API}/properties/resolve`)
      .query({ jurisdiction: 'DE', sourceRef: search.body[0].sourceRef })
      .expect(200);
    expect(preview.body.overlays.map((overlay: { code: string }) => overlay.code)).toContain('DE-HERITAGE');
    expect(preview.body.source.isDemo).toBe(true);
  });

  it('creates the project and issues a stable GreenForce ID', async () => {
    const res = await agent
      .post(`${API}/projects`)
      .send({ jurisdiction: 'DE', sourceRef: 'de-berlin-karl-marx-allee-12', name: 'Berlin renovation' })
      .expect(201);
    const project = res.body as ProjectDetail;
    projectId = project.id;
    expect(project.property.greenforceId).toMatch(/^GF-DE-/);

    const again = await agent
      .post(`${API}/projects`)
      .send({ jurisdiction: 'DE', sourceRef: 'de-berlin-karl-marx-allee-12', name: 'Second scheme' })
      .expect(201);
    expect(again.body.property.greenforceId).toBe(project.property.greenforceId);
  });

  it("starts with rules that can't be decided, then resolves them from the setup", async () => {
    const before = (await agent.get(`${API}/projects/${projectId}/compliance`)).body as ComplianceResult;
    expect(before.edition).toBeNull();
    expect(before.summary.verdictCounts.CANT_DECIDE).toBeGreaterThan(0);

    await agent
      .put(`${API}/projects/${projectId}/setup`)
      .send({
        jurisdiction: 'DE',
        projectNature: 'new_build',
        buildingClass: 'GK3',
        fundingRoute: 'private',
        applicationDate: '2026-02-10',
        grossFloorAreaM2: 2600,
        energyTargetKwh: 50,
      })
      .expect(200);
    await agent
      .put(`${API}/projects/${projectId}/measurements`)
      .send({ jurisdiction: 'DE', energyDemandKwh: 45 })
      .expect(200);

    const after = (await agent.get(`${API}/projects/${projectId}/compliance`)).body as ComplianceResult;
    expect(after.edition?.id).toBe('DE-DEMO-2024');
    const fire = after.rules.find((rule) => rule.ruleId === 'DE-FIRE')!;
    expect(fire).toMatchObject({ applicability: 'APPLIES', verdict: 'PROOF_MISSING' });
    expect(after.rules.find((rule) => rule.ruleId === 'DE-FLOOD')!.applicability).toBe('SET_ASIDE');
    expect(after.rules.find((rule) => rule.ruleId === 'DE-HERITAGE')!.verdict).toBe('PROOF_MISSING');
  });

  it('rejects declarations from another jurisdiction', async () => {
    const res = await agent
      .put(`${API}/projects/${projectId}/setup`)
      .send({ jurisdiction: 'DK', projectNature: 'new_build' })
      .expect(400);
    expect(res.body.message).toMatch(/This project is in DE/);
  });

  it('uploads, fingerprints, downloads and removes evidence — but never lets the client verify it', async () => {
    const pdf = sampleDoc('Fire strategy');
    const res = await agent
      .post(`${API}/projects/${projectId}/evidence`)
      .field('ruleId', 'DE-FIRE')
      .field('requirementKey', 'fire-strategy')
      .field('note', 'Reviewed by project team')
      .attach('file', pdf, { filename: 'fire-strategy.pdf', contentType: 'application/pdf' })
      .expect(201);
    const item = res.body as EvidenceItem;
    expect(item.sha256).toBe(createHash('sha256').update(pdf).digest('hex'));

    const compliance = (await agent.get(`${API}/projects/${projectId}/compliance`)).body as ComplianceResult;
    expect(compliance.rules.find((rule) => rule.ruleId === 'DE-FIRE')!.verdict).toBe('PROOF_IN_PROGRESS');

    expect(item.reviewStatus).toBe('PROVIDED');

    // P0-01: verification is reviewer-only.
    await agent
      .patch(`${API}/projects/${projectId}/evidence/${item.id}/verify`)
      .send({ status: 'VERIFIED' })
      .expect(403);

    const download = await agent
      .get(`${API}/projects/${projectId}/evidence/${item.id}/file`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(Buffer.compare(download.body as Buffer, pdf)).toBe(0);

    await agent.delete(`${API}/projects/${projectId}/evidence/${item.id}`).expect(204);
    await agent.get(`${API}/projects/${projectId}/evidence/${item.id}/file`).expect(404);
  });

  it('rejects disguised files and evidence for rules that do not apply', async () => {
    await agent
      .post(`${API}/projects/${projectId}/evidence`)
      .field('ruleId', 'DE-FIRE')
      .field('requirementKey', 'fire-strategy')
      .attach('file', Buffer.from('MZ not really a pdf'), {
        filename: 'x.pdf',
        contentType: 'application/pdf',
      })
      .expect(415);
    await agent
      .post(`${API}/projects/${projectId}/evidence`)
      .field('ruleId', 'DE-FLOOD')
      .field('requirementKey', 'flood-assessment')
      .attach('file', sampleDoc('x'), { filename: 'x.pdf', contentType: 'application/pdf' })
      .expect(400);
  });

  it('recommends classified insulation and links a selected one as evidence', async () => {
    const recs = (await agent.get(`${API}/projects/${projectId}/materials`).expect(200))
      .body as ProjectMaterialsResponse;
    const insulation = recs.recommendations.find((entry) => entry.material.name === 'Mineral wool board CI')!;
    const unclassified = recs.recommendations.find(
      (entry) => entry.material.name === 'Unclassified insulation board',
    )!;
    expect(insulation.recommended).toBe(true);
    expect(unclassified.recommended).toBe(false);
    expect(unclassified.fits[0]?.result).toBe('FAIL');

    const notSelected = await agent
      .post(`${API}/projects/${projectId}/evidence/link-material`)
      .send({ ruleId: 'DE-FIRE', requirementKey: 'insulation', materialId: insulation.material.id })
      .expect(400);
    expect(notSelected.body.message).toMatch(/Select the material/);

    const selected = (
      await agent.post(`${API}/projects/${projectId}/materials/${insulation.material.id}`).expect(201)
    ).body as ProjectMaterialsResponse;
    expect(selected.selectedCount).toBe(1);

    const linked = await agent
      .post(`${API}/projects/${projectId}/evidence/link-material`)
      .send({ ruleId: 'DE-FIRE', requirementKey: 'insulation', materialId: insulation.material.id })
      .expect(201);
    expect(linked.body).toMatchObject({ source: 'catalog', materialId: insulation.material.id });

    await agent
      .post(`${API}/projects/${projectId}/evidence/link-material`)
      .send({ ruleId: 'DE-FIRE', requirementKey: 'fire-strategy', materialId: insulation.material.id })
      .expect(400);
  });

  it('keeps the client passport a deterministic draft — no self-issued versions', async () => {
    const live1 = (await agent.get(`${API}/projects/${projectId}/passport`).expect(200)).body as LivePassport;
    const live2 = (await agent.get(`${API}/projects/${projectId}/passport`).expect(200)).body as LivePassport;
    expect(live1.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(live2.fingerprint).toBe(live1.fingerprint);
    expect(live1).toMatchObject({ draft: true, latestVerified: null, changedSinceLatestVerified: true });
    expect(live1.content.statement.audience).toContain('Lender');
    expect(live1.content.euCore).toMatchObject({
      version: 'eu-core/1',
      propertyIdentity: { nationalScheme: 'ALKIS cadastral parcel' },
    });
    expect(live1.content.nationalPack).toMatchObject({ country: 'DE', status: 'DEMO' });

    await agent.post(`${API}/projects/${projectId}/passport/snapshots`).send({}).expect(404);
    expect((await agent.get(`${API}/projects/${projectId}/passport/versions`).expect(200)).body).toEqual([]);
  });

  it('records the project history', async () => {
    const res = await agent.get(`${API}/projects/${projectId}/history`).expect(200);
    const types = (res.body as { type: string }[]).map((event) => event.type);
    expect(types).toEqual(
      expect.arrayContaining(['project.created', 'evidence.uploaded', 'material.selected']),
    );
  });
});

describe('funding (P1-08)', () => {
  it('finds Landsbyggefonden for the Tingbjerg renovation with its paperwork', async () => {
    const res = await agent.get(`${API}/projects/${await projectNamed('Tingbjerg')}/funding`).expect(200);
    expect(res.body.programs).toHaveLength(1);
    expect(res.body.programs[0]).toMatchObject({
      programId: 'dk-landsbyggefonden-renovation',
      status: 'ELIGIBLE',
    });
    expect(res.body.programs[0].informationRequirements).toHaveLength(5);
    expect(res.body.notApplicable.map((entry: { name: string }) => entry.name)).toContain(
      'EIFO — green investment loan',
    );
  });

  it('finds the EIFO green loan for the Nordhavn office', async () => {
    const res = await agent.get(`${API}/projects/${await projectNamed('Nordhavn')}/funding`).expect(200);
    expect(res.body.programs).toHaveLength(1);
    expect(res.body.programs[0]).toMatchObject({ programId: 'dk-eifo-green-investment', status: 'ELIGIBLE' });
    expect(res.body.programs[0].informationRequirements).toHaveLength(4);
  });

  it('has no funding programs for Germany yet', async () => {
    const res = await agent.get(`${API}/projects/${projectId}/funding`).expect(200);
    expect(res.body.programs).toEqual([]);
  });
});

describe('materials & sustainability', () => {
  it('suggests a swap for the expired-EPD concrete; swapping re-runs the climate check', async () => {
    const id = await projectNamed('Nordhavn');
    const recs = (await agent.get(`${API}/projects/${id}/materials`).expect(200))
      .body as ProjectMaterialsResponse;
    const cemI = recs.recommendations.find((entry) => entry.material.name.includes('CEM I'))!;
    expect(cemI).toMatchObject({ selected: true, quantity: 1450 });
    expect(cemI.swapTo?.name).toContain('Low-carbon');

    const before = (await agent.get(`${API}/projects/${id}/compliance`)).body as ComplianceResult;
    await agent
      .post(`${API}/projects/${id}/materials/${cemI.material.id}/swap`)
      .send({ toMaterialId: cemI.swapTo!.materialId })
      .expect(201);
    const after = (await agent.get(`${API}/projects/${id}/compliance`)).body as ComplianceResult;
    const limit = after.rules.find((rule) => rule.ruleId === 'DK-LCA-LIMIT')!;
    expect(limit.check?.measured).toBeCloseTo(7.35, 2);
    expect(limit.verdict).not.toBe('FAILS');
    expect(after.readiness.overall).toBeGreaterThan(before.readiness.overall);
  });

  it('grades sustainability A–G as a preview, counting unrated suppliers as 25', async () => {
    const score = (
      await agent.get(`${API}/projects/${await projectNamed('Nordhavn')}/sustainability`).expect(200)
    ).body as SustainabilityScore;
    expect(score.preview).toBe(true);
    expect(score.grade).toMatch(/^[A-G]$/);
    expect(score.pillars.map((pillar) => pillar.weight)).toEqual([0.35, 0.25, 0.25, 0.15]);
    expect(score.pillars.find((pillar) => pillar.key === 'supplierEsg')?.score).toBe(25);
    expect(score.flags.some((flag) => flag.includes('no EcoVadis rating'))).toBe(true);
  });

  it('adds an energy-labelled product from EPREL', async () => {
    const id = await projectNamed('Nordhavn');
    const realFetch = globalThis.fetch;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/product/1458203')) {
        return Response.json({
          productGroup: 'lightsources',
          supplierOrTrademark: 'Unison',
          modelIdentifier: '4433640',
          energyClass: 'F',
          energyClassRange: 'A_G',
          status: 'PUBLISHED',
        });
      }
      if (url.endsWith('/product/999')) return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
      if (url.endsWith('/product-groups'))
        return Response.json([{ url_code: 'lightsources', name: 'Light sources' }]);
      return realFetch(input, init);
    });
    try {
      const added = await agent
        .post(`${API}/projects/${id}/products`)
        .send({ registrationNumber: '1458203', label: 'LED tube, open-plan office' })
        .expect(201);
      expect(added.body).toMatchObject({
        product: {
          energyClass: 'F',
          productGroupName: 'Light sources',
          scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
        },
        normalisedScore: 17,
      });
      await agent
        .post(`${API}/projects/${id}/products`)
        .send({ registrationNumber: '999', label: 'Unknown' })
        .expect(400);
      const passport = (await agent.get(`${API}/projects/${id}/passport`)).body as LivePassport;
      expect(passport.content.euCore.energyRelatedProducts[0]).toMatchObject({
        energyClass: 'F',
        scale: 'A–G',
      });
    } finally {
      fetchMock.mockRestore();
    }
  });
});

describe('review gate (P0-02, §2)', () => {
  let tingbjerg: string;
  let submissionId: string;
  let workspace: ReviewWorkspace;

  beforeAll(async () => {
    tingbjerg = await projectNamed('Tingbjerg');
  });

  it('locks the submitted project: read-only for the client (409)', async () => {
    const detail = (await agent.get(`${API}/projects/${tingbjerg}`).expect(200)).body as ProjectDetail;
    expect(detail.review).toMatchObject({ state: 'AWAITING_REVIEW', locked: true });
    expect(detail.review.current).toMatchObject({ status: 'SUBMITTED', requiresSecondApproval: false });
    expect(detail.review.current!.snapshotFingerprint).toMatch(/^[a-f0-9]{64}$/);
    submissionId = detail.review.current!.id;

    const res = await agent.put(`${API}/projects/${tingbjerg}/setup`).send(detail.setup).expect(409);
    expect(res.body.message).toMatch(/read-only while Green Wave reviews submission #1/);
    const checklist = (await agent.get(`${API}/projects/${tingbjerg}/submission-checklist`))
      .body as EntryChecklist;
    expect(checklist.items.find((item) => item.key === 'not_locked')?.met).toBe(false);
  });

  it('keeps staff tools away from clients and project edits away from staff', async () => {
    await agent.get(`${API}/admin/queue`).expect(403);
    await agent.get(`${API}/admin/submissions/${submissionId}`).expect(403);
    await analyst.put(`${API}/projects/${projectId}/measurements`).send({ jurisdiction: 'DE' }).expect(403);
    expect(
      ((await analyst.get(`${API}/projects`).expect(200)).body as ProjectSummary[]).length,
    ).toBeGreaterThan(3);
  });

  it('shows the submission in the queue with its deadline', async () => {
    const queue = (await analyst.get(`${API}/admin/queue?tab=new`).expect(200)).body as QueueItem[];
    const item = queue.find((entry) => entry.submission.id === submissionId)!;
    expect(item.organization.tier).toBe('BLOOM');
    expect(item.submission.hoursRemaining).toBeGreaterThan(60);
    expect(item.sustainability?.grade).toMatch(/^[A-G]$/);
  });

  it('reviews items: accepts passing rules, queries one, verifies documents (needs notes for queries)', async () => {
    workspace = (await analyst.get(`${API}/admin/submissions/${submissionId}`).expect(200)).body;
    expect(workspace.canDecide.approve).toBe(false);
    const accepted = (
      await analyst.post(`${API}/admin/submissions/${submissionId}/accept-passing`).expect(200)
    ).body;
    expect(accepted.accepted).toBeGreaterThanOrEqual(0);

    await analyst
      .put(`${API}/admin/submissions/${submissionId}/rules/DK-ENERGY-RENO`)
      .send({ decision: 'QUERIED' })
      .expect(400);
    await analyst
      .put(`${API}/admin/submissions/${submissionId}/rules/DK-ENERGY-RENO`)
      .send({ decision: 'QUERIED', note: 'Add the roof U-value calculation.' })
      .expect(200);

    const evidence = (await agent.get(`${API}/projects/${tingbjerg}/compliance`)).body as ComplianceResult;
    const items = evidence.rules.flatMap((rule) => rule.evidence.flatMap((entry) => entry.items));
    for (const item of items) {
      await analyst
        .put(`${API}/admin/submissions/${submissionId}/evidence/${item.id}`)
        .send({ status: 'VERIFIED' })
        .expect(204);
    }
    const detail = (await agent.get(`${API}/projects/${tingbjerg}`)).body as ProjectDetail;
    expect(detail.review.current?.status).toBe('IN_REVIEW');
    const after = (await agent.get(`${API}/projects/${tingbjerg}/compliance`)).body as ComplianceResult;
    expect(after.readiness.proofVerified.done).toBe(after.readiness.proofProvided.done);
  });

  it('lets only approvers approve, and sends queried items back to the client', async () => {
    await analyst.post(`${API}/admin/submissions/${submissionId}/approve`).send({}).expect(403);
    await head.post(`${API}/admin/submissions/${submissionId}/approve`).send({}).expect(409);

    const changed = await analyst
      .post(`${API}/admin/submissions/${submissionId}/request-changes`)
      .send({ message: 'One query on the energy documentation.' })
      .expect(200);
    expect(changed.body.status).toBe('CHANGES_REQUESTED');
    expect(changed.body.changeRequests).toEqual([
      expect.objectContaining({
        kind: 'rule',
        ruleId: 'DK-ENERGY-RENO',
        note: 'Add the roof U-value calculation.',
      }),
    ]);
    const detail = (await agent.get(`${API}/projects/${tingbjerg}`)).body as ProjectDetail;
    expect(detail.review).toMatchObject({ state: 'CHANGES_REQUESTED', locked: false });
  });

  it('accepts a resubmission and needs a different second approver for higher-consequence projects', async () => {
    const resubmitted = await agent
      .post(`${API}/projects/${tingbjerg}/submissions`)
      .send({ message: 'Roof U-value added to the energy note.' })
      .expect(201);
    expect(resubmitted.body).toMatchObject({ number: 2, resubmission: true, status: 'SUBMITTED' });
    submissionId = resubmitted.body.id;
    // Stand-in for a CC3+/BK3+ project (the demo renovation is CC2/BK2).
    await ctx.db.submission.update({ where: { id: submissionId }, data: { requiresSecondApproval: true } });

    await analyst.post(`${API}/admin/submissions/${submissionId}/accept-passing`).expect(200);
    workspace = (await analyst.get(`${API}/admin/submissions/${submissionId}`).expect(200)).body;
    for (const review of workspace.ruleReviews.filter((entry) => entry.decision !== 'ACCEPTED')) {
      await analyst
        .put(`${API}/admin/submissions/${submissionId}/rules/${review.ruleId}`)
        .send({ decision: 'ACCEPTED' })
        .expect(200);
    }
    const first = await head.post(`${API}/admin/submissions/${submissionId}/approve`).send({}).expect(200);
    expect(first.body.status).toBe('AWAITING_SECOND_APPROVAL');
    await head.post(`${API}/admin/submissions/${submissionId}/second-approve`).send({}).expect(403);

    const final = await gwAdmin
      .post(`${API}/admin/submissions/${submissionId}/second-approve`)
      .send({ message: 'Countersigned.' })
      .expect(200);
    expect(final.body).toMatchObject({ status: 'APPROVED', passportVersion: 1 });
    expect(final.body.secondApprover.role).toBe('GW_ADMIN');
  });

  it('issues a sealed verified passport that anyone can verify', async () => {
    const versions = (await agent.get(`${API}/projects/${tingbjerg}/passport/versions`).expect(200)).body;
    expect(versions[0]).toMatchObject({ version: 1, status: 'VERIFIED', submissionNumber: 2 });
    expect(versions[0].seal).toMatchObject({ level: 'ADVANCED', algorithm: 'Ed25519' });
    expect(versions[0].countersignedBy).toBe('Green Wave Admin (demo)');

    const live = (await agent.get(`${API}/projects/${tingbjerg}/passport`)).body as LivePassport;
    expect(live.latestVerified?.version).toBe(1);
    expect(live.changedSinceLatestVerified).toBe(false);

    const greenforceId = live.content.greenforceId;
    const verification = (await request(http()).get(`${API}/public/verify/${greenforceId}/1`).expect(200))
      .body as PassportVerification;
    expect(verification).toMatchObject({ contentIntact: true, sealValid: true, status: 'VERIFIED' });
    const jwks = (await request(http()).get(`${API}/public/seal/keys`).expect(200)).body;
    expect(jwks.keys[0].kid).toBe(verification.seal!.keyId);
    await request(http()).get(`${API}/public/verify/${greenforceId}/2`).expect(404);
  });

  it('shares the verified passport read-only, logs each access and revokes the link', async () => {
    await agent
      .post(`${API}/projects/${tingbjerg}/passport/shares`)
      .send({ version: 99, label: 'Lender' })
      .expect(404);
    const share = (
      await agent
        .post(`${API}/projects/${tingbjerg}/passport/shares`)
        .send({ version: 1, label: 'Nordic Mortgage Bank (demo)', expiresInDays: 7 })
        .expect(201)
    ).body as PassportShare;
    const token = share.url!.split('/share/')[1]!;

    const opened = await request(http())
      .get(`${API}/public/shares/${token}`)
      .set('User-Agent', 'LenderBot/1.0')
      .expect(200);
    expect(opened.body.verification.sealValid).toBe(true);
    const [listed] = (await agent.get(`${API}/projects/${tingbjerg}/passport/shares`))
      .body as PassportShare[];
    expect(listed).toMatchObject({ accessCount: 1, url: null });
    const log = (await agent.get(`${API}/projects/${tingbjerg}/passport/shares/${share.id}/accesses`)).body;
    expect(log[0].userAgent).toBe('LenderBot/1.0');

    await agent.delete(`${API}/projects/${tingbjerg}/passport/shares/${share.id}`).expect(204);
    await request(http()).get(`${API}/public/shares/${token}`).expect(404);
  });

  it('logs every review action with the snapshot fingerprint and reports KPIs', async () => {
    const audit = (await head.get(`${API}/admin/audit?limit=100`).expect(200)).body as {
      type: string;
      snapshotFingerprint: string | null;
    }[];
    const reviewEvents = audit.filter((event) => event.type.startsWith('review.'));
    expect(reviewEvents.length).toBeGreaterThan(3);
    expect(reviewEvents.every((event) => /^[a-f0-9]{64}$/.test(event.snapshotFingerprint ?? ''))).toBe(true);
    const overview = (await head.get(`${API}/admin/overview`).expect(200)).body;
    expect(overview).toMatchObject({ approvedThisMonth: 1, overdue: 0 });
  });

  it('rejects only with a reason and a note, and not after a decision', async () => {
    await head.post(`${API}/admin/submissions/${submissionId}/reject`).send({ reason: 'OTHER' }).expect(400);
    await head
      .post(`${API}/admin/submissions/${submissionId}/reject`)
      .send({ reason: 'OTHER', note: 'Too late to reject.' })
      .expect(409);
  });
});

describe('governance', () => {
  it('shows rule provenance and lets only the Head of Compliance sign off', async () => {
    const rules = (await head.get(`${API}/admin/rules`).expect(200)).body as {
      ruleId: string;
      version: string;
      status: string;
    }[];
    expect(rules.find((rule) => rule.ruleId === 'DK-LCA-LIMIT')?.status).toBe('SIGNED_OFF');
    const deFire = rules.find((rule) => rule.ruleId === 'DE-FIRE')!;
    expect(deFire.status).toBe('NOT_SIGNED_OFF');

    const body = { version: deFire.version, nextReviewAt: '2099-01-01' };
    await analyst.post(`${API}/admin/rules/DE-FIRE/sign-off`).send(body).expect(403);
    await head
      .post(`${API}/admin/rules/DE-FIRE/sign-off`)
      .send({ ...body, version: '0.0' })
      .expect(400);
    const signed = await head.post(`${API}/admin/rules/DE-FIRE/sign-off`).send(body).expect(200);
    expect(signed.body).toMatchObject({ status: 'SIGNED_OFF', signedOffBy: 'Head of Compliance (demo)' });

    const compliance = (await agent.get(`${API}/projects/${projectId}/compliance`)).body as ComplianceResult;
    expect(compliance.rules.find((rule) => rule.ruleId === 'DE-FIRE')?.provenance).toMatchObject({
      status: 'SIGNED_OFF',
      nextReviewAt: '2099-01-01',
    });
  });

  it('lists organisations, team, suppliers and integrations without inventing ratings', async () => {
    const orgs = (await head.get(`${API}/admin/organizations`).expect(200)).body;
    expect(orgs.find((org: { kind: string }) => org.kind === 'CLIENT')).toMatchObject({
      tier: 'BLOOM',
      verifiedPassports: 1,
    });
    const team = (await head.get(`${API}/admin/team`).expect(200)).body;
    expect(team.members).toHaveLength(DEMO_STAFF.length);
    expect(team.permissions).toContain('rules.signOff');
    const suppliers = (await head.get(`${API}/admin/suppliers`).expect(200)).body;
    expect(suppliers.every((supplier: { esg: unknown }) => supplier.esg === null)).toBe(true);
    const integrations = (await head.get(`${API}/admin/integrations`).expect(200)).body;
    expect(integrations).toMatchObject({
      eprel: { lookup: true },
      ecovadis: { configured: false },
      seal: { level: 'ADVANCED' },
    });
    expect((await gwAdmin.post(`${API}/admin/integrations/ecovadis/sync`).expect(200)).body).toEqual({
      configured: false,
      updated: 0,
      failed: [],
    });
    await head.post(`${API}/admin/integrations/ecovadis/sync`).expect(403);
  });
});

describe('authorization & validation', () => {
  it("hides other organisations' projects", async () => {
    const elsewhere = await ctx.db.organization.create({
      data: { name: 'Elsewhere', kind: 'CLIENT', tier: 'SEED' },
    });
    await ctx.db.user.create({
      data: {
        email: 'other@greenforce.test',
        name: 'Other Contractor',
        role: 'CLIENT_ADMIN',
        organizationId: elsewhere.id,
        passwordHash: await bcrypt.hash('other-password', 4),
      },
    });
    const other = request.agent(http());
    await other
      .post(`${API}/auth/login`)
      .send({ email: 'other@greenforce.test', password: 'other-password' })
      .expect(200);
    expect((await other.get(`${API}/projects`).expect(200)).body).toEqual([]);
    await other.get(`${API}/projects/${projectId}`).expect(404);
    await other.get(`${API}/projects/${projectId}/passport`).expect(404);
  });

  it('validates path parameters', async () => {
    await agent.get(`${API}/projects/not-a-uuid`).expect(400);
  });

  it('limits demo reset to Green Wave admins, and hides it outside demo mode', async () => {
    await agent.post(`${API}/demo/reset`).expect(403);
    await gwAdmin.post(`${API}/demo/reset`).expect(404);
  });
});
