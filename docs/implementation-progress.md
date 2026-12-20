# Implementation progress

Status as of 2026-10-26. All work is **uncommitted** — the repository has not been `git init`-ed; commits are made by
the project owner. Suggested commit boundaries are listed per phase.

| Phase | Scope                                                                                                       | Status     | Verification (actually run)                                                                                                   | Suggested commit                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1     | Requirements, roadmap, MEMORY.md                                                                            | ✅ Done    | Docs reviewed against the brief                                                                                               | `docs: define MVP scope and implementation roadmap`                                           |
| 2     | Root workspaces, TS base, ESLint, Prettier, ignore files, `.env.example`                                    | ✅ Done    | `npm install` → one root lockfile; lint/format pass                                                                           | `build(monorepo): configure npm workspaces and shared tooling`                                |
| 3     | `packages/shared` schemas, contracts, constants                                                             | ✅ Done    | build, typecheck, 11 tests                                                                                                    | `feat(shared): add reusable schemas and API contracts`                                        |
| 4     | API foundation (config, DB, migrations, errors, auth, health, Swagger)                                      | ✅ Done    | build, typecheck, lint                                                                                                        | `feat(api): initialize NestJS backend foundation`                                             |
| 5     | API domain (properties, projects, rule engine, evidence, materials, funding, passport, history, seed/reset) | ✅ Done    | 42 tests (18 engine, 22 HTTP integration, 2 demo reset); smoke-tested on real PostgreSQL                                      | `feat(api): implement compliance domain modules` + `test(api): cover core business workflows` |
| 6     | Web foundation (Next 16, Tailwind 4 tokens, UI primitives, API client, Query, Zustand, proxy)               | ✅ Done    | typecheck, lint, build                                                                                                        | `feat(web): initialize Next.js frontend foundation`                                           |
| 7     | Web screens for the full journey                                                                            | ✅ Done    | 9 component/form tests; screenshots of every screen reviewed (desktop + 390 px, no console errors, no horizontal overflow)    | `feat(web): implement primary compliance workflows`                                           |
| 8     | Playwright E2E journey                                                                                      | ✅ Done    | passes against local stack and against Docker                                                                                 | `test(mvp): verify core application workflows`                                                |
| 9     | Dockerfile (api/web targets) + compose                                                                      | ✅ Done    | `docker compose up --build`: all services healthy, seed on first start, non-root users, E2E passes                            | `build(docker): containerize the MVP`                                                         |
| 10    | GitHub Actions CI + deploy template                                                                         | ✅ Written | Every CI command run locally via `npm run verify` (exit 0) and the Docker+E2E steps; **workflows not yet executed on GitHub** | `ci(github): add automated checks and deployment workflow`                                    |
| 11    | README, docs, final verification                                                                            | ✅ Done    | See below                                                                                                                     | `docs: document setup and investor demo`                                                      |

## Restructure (2026-10-26, requested by the owner)

- Layout: `apps/api` → `backend/`, `apps/web` → `frontend/`, `packages/shared` → `shared/`; `apps/` and `packages/`
  removed. Workspaces renamed `@greenforce/backend` / `@greenforce/frontend`.
- ORM: Drizzle (+ drizzle-kit, PGlite, direct `pg`) replaced by **Prisma 7.10.1** with `@prisma/adapter-pg`;
  initial migration `backend/prisma/migrations/*_init`. Integration tests now use real PostgreSQL (throwaway schemas).
- Docker: per-app `backend/Dockerfile` (targets `migrate`, `runtime`) and `frontend/Dockerfile`; root
  `docker-compose.yml` modelled on the owner's teilhabekarte stack (service defaults anchor, `backend/.env.example` +
  optional `backend/.env` env files, one-shot `migrate` job, read-only containers, dropped capabilities).
- Dependency review: removed `drizzle-orm`, `drizzle-kit`, `pg`, `@types/pg`, `@electric-sql/pglite`, `@types/multer`
  (backend) and `clsx` (frontend). `npm audit`: 0 vulnerabilities (the esbuild advisory left with drizzle-kit).
- Suggested commit: `refactor: move apps to backend/frontend/shared and switch persistence to Prisma`.

## Final verification (2026-10-26, after the restructure)

- `npm run verify` → exit 0: Prettier ✓, ESLint ✓, typecheck ✓ (shared/backend/frontend), tests ✓
  (shared 11, backend 42 on PostgreSQL 18.6, frontend 9), builds ✓ (shared tsc, prisma generate + nest build, next build).
- Docker: `docker compose up --build --wait` → postgres healthy → migrate exited 0 (migrations + seed) → backend
  healthy → frontend healthy. API runtime image ~440 MB.
- E2E (`frontend/e2e/primary-journey.spec.ts`) passed against the Docker stack.
- Host-side `npm run db:migrate` / `db:seed` verified.

## Audit, upgrades and CI/CD (2026-11-02)

- Re-verified every dependency against the registry: Tailwind CSS 4.3.3 is the latest stable; applied stable updates
  (Next 16.4.4, NestJS 12.3.2, @nestjs/swagger 12.1.0, @hookform/resolvers 7.0.1, TanStack Query 5.105.2,
  lucide-react 1.66.0, vitest 5.1.0, @swc/core 1.16.21); moved to **Node 26 LTS** (`.nvmrc`, Docker, CI).
- Removed the multer override (fixed upstream); added scoped minimatch 11.0.4 overrides for a new advisory.
- New pipeline: `ci.yml` (actionlint, quality, tests + migration apply + drift check, build, audit gates, Docker +
  E2E + Trivy, `ci-success`), `release.yml` (build once → GHCR with provenance/SBOM → staging on main, production on
  tags), `deploy.yml` (SSH to a Docker host, migrate, health-checked rollout, automatic rollback, smoke test, manual
  rollback), `dependabot.yml`, `deploy/` (prod compose, deploy script, env template), guide `docs/ci-cd.md`.
- Verified: clean `npm ci`, `npm run verify` exit 0, actionlint/shellcheck clean, audit gates pass, drift check
  detects unmigrated schema changes, Docker stack + E2E pass on Node 26, deploy + rollback simulated with a local
  registry (fixed a rollback bug found by the simulation), local `npm run dev` mode works.
- Suggested commits: `build(deps): upgrade to Node 26 LTS and latest stable packages`,
  `ci: add release, deploy and dependency automation`.

## Outstanding

- CI/deploy workflows have not run on GitHub yet (no remote repository).
- Deployment target not chosen; `deploy.yml` is a template.
- See README → Known limitations.

## European launch scope update (2026-11-17)

- Read the owner's four-page PDF brief, original roadmap and saved memory. Applied current owner scope: Denmark and Germany only; the old PDF remains unchanged outside the repository.
- Updated shared jurisdiction constants/schemas, project declarations/measurements, metric property display, login/dashboard/search copy, setup forms, material attributes, demo registry, supplier/material catalog, seed projects and tests.
- Germany: four demo properties (two Berlin, Hamburg, Munich), German supplier names/countries and demo EPDs, cadastral/state/authority fields and metric units. The third seeded project is Berlin Mitte Offices; design energy demand 68 exceeds its declared project target 50 kWh/m²/yr.
- Replaced the second rule module with `germany.ts`: authority/legal-edition review, energy assessment/project target, fire documentation/product classification, Berlin heritage review and flood review. This is a demonstration checklist, not a validated German statutory rule pack. German funding remains explicitly unmodelled; Danish Landsbyggefonden retained. Details and primary-source links: `docs/germany-scope.md`.
- Added README seed source map and local/Docker reseed commands. `db:seed` skips an existing catalog; `db:reset` rebuilds domain data after sources are compiled. Reset deletes ALL domain records/uploads in the configured database/storage, including manually created projects; users survive. No live demo reset or container rollout performed.
- Added root `AGENTS.md`: read memory/plan before work, persist meaningful changes/results, follow Denmark/Germany scope, owner-only commits/pushes.
- Source/output search found no references to the retired region in maintained project files or rebuilt shared/backend output (dependency caches, generated framework output and external PDF excluded).

Validation actually run:

- `npm run typecheck` and `npm run lint`: passed.
- Shared 11, backend 41, frontend 9 tests: passed. Backend integration/reset tests use isolated PostgreSQL schemas and temporary uploads. Initial sandbox database access failed; escalated test run succeeded.
- German Playwright journey: passed using a temporary test harness with isolated PostgreSQL schema/uploads, API :4101 and Next dev :3101. Tested address → declarations → requirements → PDF upload → material selection/link → issued passport. Temporary harness removed and schema/files/server cleaned up.
- Shared/backend production builds: passed. Default frontend Turbopack build failed with a worker-port permission error, including an escalated retry. `npm run build -w @greenforce/frontend -- --webpack`: passed. Build configuration was not changed.
- Next.js CLI reported a dependency security advisory during build/dev and initially stopped the dev server. Retry succeeded; dependencies were not upgraded, and advisory details were not audited in this scope. Review before deployment.

Next: owner reviews fixture content, exports any needed current demo records, rebuilds Docker backend/frontend and runs the documented reset when ready. Product follow-up: validated German federal/state legal editions, real property adapters and German funding. No git repository is initialized; no commits/pushes performed.

### Reseed troubleshooting (2026-11-17)

Confirmed from package scripts, seed guard, Dockerfile and Compose: the host seed executes compiled `dist`, seeding skips an existing supplier catalog, and Docker rebuild retains database volumes. Documented the Docker sequence: rebuild application images, execute `node dist/db/cli.js reset` inside the running backend, refresh the browser. Existing README already includes these commands and full reset deletion scope. No application changes or database reset were required/performed for this explanation.

## CTO feedback plan — review gate, admin console, real data sources (2026-11-23)

Source: owner-attached `GreenForce_OS_MVP_CTO_Feedback_5pp.pdf` (P0–P2, §2 review gate, §3 admin console, §4 EU
core) + admin-portal prototype HTML (functional reference only; no code/styles reused). Owner decisions: Denmark focus,
no USA/California (P1-09 skipped), Germany frozen (kept, not extended); EcoVadis = real licensed client with no data
until credentials exist; seal = own Ed25519 key now, QTSP (CSC API v2) ready.

### Backend — done and verified

- Access model (`shared/constants/access.ts`): roles CLIENT_MEMBER/CLIENT_ADMIN/GW_ANALYST/GW_HEAD/GW_ADMIN, one
  permission matrix for frontend + backend, `@RequirePermission` in the global guard. Clients are scoped to their
  organisation (404 otherwise); staff read every project but never edit (403); writes return 409 while a submission is
  open (locked snapshot).
- P0-01: client verification removed; `PATCH /projects/:id/evidence/:evidenceId/verify` is reviewer-only (403 for
  clients). Migration resets client self-verifications to PROVIDED.
- P0-02 + §2: `submissions` module — entry checklist, submit (frozen passport content + SHA-256, deadline 5 business
  days, at-risk < 60 h, second approver when CC3+/BK3+), withdraw, resubmission; staff queue tabs, workspace,
  assign, rule accept/query (note required), document verify/reject (note required), accept-passing,
  approve / second-approve (different approver) / request changes (unlocks, item list) / reject (reason code + note).
  Compare-and-set status transitions; every action audited with the snapshot fingerprint.
- Passport: live record is always a draft; verified versions are issued only on approval, hash-chained and sealed
  (Ed25519 advanced seal, JWKS at `/public/seal/keys`; CSC API v2 QTSP adapter via env). EU core (`eu-core/1`) +
  national pack in the content. Legacy self-issued versions are marked LEGACY_UNVERIFIED. Share links (P2-13): token
  shown once, hash stored, expiry, revoke, access log with salted IP hash. Public verify endpoint.
- P0-03: readiness 20/40/40, provided counts half, verified full, capped at 60 while a rule fails.
- P1-07: swap-to-recommended keeps quantity/spend and the original baseline; the DK climate check applies
  `(gwpNew − gwpOld) × quantity / (GFA × 50)` to the declared LCA (Nordhavn 8.1 → 7.35 after swapping 1 450 m³ CEM I).
- P1-08: EIFO green investment loan rule (DK-FUND-EIFO) for private projects with a documentable green effect;
  funding response lists set-aside programmes separately (`notApplicable`).
- P1-10: rule versions (ruleset/rule) + Head of Compliance sign-offs (`rule_sign_offs`) → provenance on every rule
  evaluation and in the passport; rule library + sign-off endpoint.
- §3: admin endpoints — overview KPIs, queue, workspace, organisations (tier Seed/Sprout/Bloom), team, audit log
  (governance events have no project), rule library, suppliers + EcoVadis link/sync, integrations status.
- Sustainability grade A–G (`sustainability-score.ts`, preview, outside the fingerprint): embodied carbon 35 %
  (LCA vs limit 70 % + valid-EPD share 30 %), operational energy 25 % (demand vs frame 60 % + EPREL classes 40 %),
  supplier ESG 25 % (spend-weighted EcoVadis, unrated 25, theme < 30 −5), verified documentation 15 %.
- Real data sources: EPREL public API (`GET /api/product/{n}`, `/api/product-groups`, keyless; verified live
  2026-11-23 with registration 1458203 → lightsources, class F, range A_G), cached 7 days; EcoVadis licensed API
  client (OAuth password grant + scorecard path, both configurable — exact paths come with the licence docs; not
  verifiable without credentials). No mock ratings anywhere.
- Seed (P2-11): organisations (client tier BLOOM, Green Wave), neutral staff accounts (`DEMO_STAFF`), material
  quantities/spend, realistic multi-page sample PDFs marked DEMO, DK rule sign-offs, Tingbjerg submitted for review.
  Seed now runs through the Nest container (CLI app context / ModuleRef) so it always matches the real wiring.
- Migration `20261123090000_review_gate` (hand-edited for existing data). NOT yet applied to the owner's DB — it is
  applied by the normal compose `migrate` job / `npm run db:migrate`.

Checks actually run: shared build; backend `tsc --noEmit`; backend tests 71/71 (engine 21, review-gate 12 new unit
tests, API 36 incl. the full submit → query → request changes → resubmit → first + second approval → sealed passport
→ public verify → share/log/revoke journey, demo reset 2) on PostgreSQL 5433 in isolated schemas; Prettier + ESLint
on backend/shared clean; migrations applied to a scratch DB + `prisma migrate diff` drift exit 0 (scratch dropped).
Known upstream noise: pg "client.query() while executing" deprecation warning from @prisma/adapter-pg batches.

### Frontend — done and verified

- One step list 1–9 (`WorkflowStrip`, project tabs) incl. 8 Green Wave review and 9 Verified passport (P1-04).
- Role-aware shell: review console for staff, New project only with `project.edit`; Reset demo moved into an
  **Admin** menu behind a confirmation, only for `demo.reset` in demo mode (P1-06). Staff land on `/admin`.
- Readiness panel shows provided vs verified and the 60 % cap (P0-03); rule cards + passport show provenance (P1-10).
- Client: no verify/issue buttons; lock banner + read-only forms while locked (`useProjectEditable`); step 8 review
  page (entry checklist, submit/resubmit, withdraw, changes-requested items, timeline); step 7 draft passport with
  "Draft — not verified" watermark (screen/print) and DRAFT JSON; step 9 verified passport with seal, EU core,
  public-verification link, share links (create once-shown URL, expiry, revoke, access log).
- Dashboard status filters by review state; sustainability card (preview); Swap to recommended; EPREL products;
  funding "not applicable" list; cost row hidden (P2-12); energy label fields in DK measurements.
- Public pages `/verify/:greenforceId/:version` and `/share/:token` (proxy lets them through without a session).
- Console `/admin`: overview KPIs + data-source status, queue tabs, review workspace (accept/query rules, verify/
  reject documents with notes, accept passing, assign to me, approve / countersign / request changes / reject with
  reason), clients, suppliers & EcoVadis link/sync, EU coverage, rule library + sign-off, audit log, team.
- P1-05: every API request times out after 20 s into an error state with "Try again"; login warms the API and shows
  status; `npm run warm [-- url]` (`scripts/warm-up.mjs`) waits for health and pre-loads pages after deploys.
- Shared hooks: `useProjectMutation` / `useAdminMutation` (no per-hook invalidation duplication), `useCan`,
  `ConfirmAction`, `NoteDecision`, `Table`, `EvidenceFileLine`, `PassportDocument` reused by draft/verified/share.

Checks actually run (2026-11-23): `npm run lint` ✓, `npm run typecheck` ✓ (all workspaces), frontend vitest 15/15,
backend 71/71, frontend production build ✓ (the Next CLI stops the FIRST build with a security-advisory notice;
an immediate re-run completes — see below). Playwright: both journeys passed (client German journey with draft
passport; review gate: locked project → reviewer verifies/approves in the console → sealed verified passport →
share link opened without a session) on a throwaway harness — scratch DB `gf_e2e` in the greenforce Postgres,
API :4101, web :3101 — then servers stopped and DB/uploads dropped. The owner's running Docker stack and data were
NOT touched; its images are still the old build and migration `20261123090000_review_gate` is not applied there yet.

Security note: `npm audit --omit=dev` reports Next 16.4.4 advisories (moderate; fixed in 16.4.6) and `effect` via
Prisma (high). No dependency upgrades were made in this task — recommended next step.

### Next steps

1. Owner: review, commit. Then `docker compose up -d --build` (the compose `migrate` job applies the migration,
   which converts organisations, resets client self-verifications to PROVIDED and marks old passport versions
   LEGACY_UNVERIFIED); reseed only if wanted (`docker compose exec backend node dist/db/cli.js reset` deletes ALL
   domain data).
2. Upgrade Next to 16.4.6 and review the Prisma/effect advisory.
3. EcoVadis licence → confirm endpoint paths, set `ECOVADIS_*`. Production seal key (`SEAL_PRIVATE_KEY`), later a
   QTSP contract for the qualified seal.
4. Sign off the sustainability weights; user management UI for roles/organisations.

## Integration audit (2026-12-20, read-only)

Checks actually run: image dates (rebuilt 2026-12-20), `_prisma_migrations` (review_gate applied 2026-12-20),
`users` (only demo@ CLIENT_ADMIN), suppliers with EcoVadis id 0, rule_sign_offs 0, submissions 0; backend logs warn
dev seal key + dev JWT_SECRET; live HTTP probes: EPREL `/api/product/1458203` 200 (no key); DAWA autocomplete 401;
`graphql.datafordeler.dk/Flexible/v1` 401; Dataforsyningen gsearch 401; geoserver.plandata.dk unreachable from here.
No code changed, no reset, no commits.

Findings: (1) staff accounts/sign-offs/submissions missing in the owner's DB because the seed skips an existing
catalog — fix by a non-destructive staff upsert or an owner-run reset. (2) Only EPREL is a live source; property data
is demo; DAWA closed 1 Oct 2026 → real DK adapter must use Datafordeler (GraphQL, API key/OAuth) and Adressevælgeren /
Dataforsyningen (token). (3) EcoVadis and QTSP need paid contracts; ECO Portal (EPDs) API has a fee for commercial use.

Follow-up (2026-12-20): a demo reset at 18:40 restored staff accounts (3), rule sign-offs (11) and projects in the
owner's DB. Code fix: `seedDemo` on an existing catalog now runs `ensureDemoStaff` (upserts the Green Wave org,
creates only missing staff accounts, never updates existing users) + `seedRuleSignOffs`, then returns null; CLI
message updated. New test `backend/test/seed-existing.test.ts` (2 tests). Checks run: backend tsc ✓, backend vitest
73/73 ✓, ESLint + Prettier on changed files ✓. Report for the owner: `docs/api-integration-status-2026-12-20.pdf`
(rendered with headless Chrome, 3 pages). No commits.
