import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { DEMO_STAFF, seedDemo } from '../src/db/seed/seed.js';
import { createTestApp, DEMO_EMAIL, DEMO_PASSWORD, type TestContext } from './test-app.js';

const API = '/api/v1';
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp();
});

afterAll(async () => {
  await ctx?.close();
});

describe('seed on a database that already holds demo data', () => {
  it('adds the missing Green Wave staff and rule sign-offs and leaves existing data untouched', async () => {
    const { db } = ctx;
    // A database from before the review gate: no staff accounts, no sign-offs, and a client password changed since.
    const staffEmails = DEMO_STAFF.map((member) => member.email);
    const staffIds = (await db.user.findMany({ where: { email: { in: staffEmails } } })).map(
      (user) => user.id,
    );
    await db.ruleSignOff.deleteMany();
    await db.auditEvent.deleteMany({ where: { actorId: { in: staffIds } } });
    await db.user.deleteMany({ where: { id: { in: staffIds } } });
    await db.user.update({ where: { email: DEMO_EMAIL }, data: { passwordHash: 'changed-by-owner' } });
    const projectsBefore = await db.project.findMany({ select: { id: true }, orderBy: { id: 'asc' } });

    expect(await seedDemo(db, loadConfig(), ctx.app)).toBeNull();

    const staff = await db.user.findMany({
      where: { email: { in: staffEmails } },
      include: { organization: true },
    });
    expect(staff.map((user) => user.email).sort()).toEqual([...staffEmails].sort());
    expect(staff.every((user) => user.organization.kind === 'GREEN_WAVE')).toBe(true);
    expect(await db.ruleSignOff.count()).toBeGreaterThan(0);
    expect((await db.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } })).passwordHash).toBe(
      'changed-by-owner',
    );
    expect(await db.project.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).toEqual(
      projectsBefore,
    );

    const admin = request.agent(ctx.app.getHttpServer());
    const adminEmail = DEMO_STAFF.find((member) => member.role === 'GW_ADMIN')!.email;
    await admin.post(`${API}/auth/login`).send({ email: adminEmail, password: DEMO_PASSWORD }).expect(200);
    await admin.get(`${API}/admin/overview`).expect(200);
  });

  it('does not change a staff account that already exists', async () => {
    const { db } = ctx;
    const head = DEMO_STAFF[0]!.email;
    await db.user.update({ where: { email: head }, data: { passwordHash: 'rotated', name: 'Renamed head' } });

    await seedDemo(db, loadConfig(), ctx.app);

    const user = await db.user.findUniqueOrThrow({ where: { email: head } });
    expect(user.passwordHash).toBe('rotated');
    expect(user.name).toBe('Renamed head');
  });
});
