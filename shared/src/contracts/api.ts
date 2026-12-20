import type { Jurisdiction } from '../constants/domain.js';

/**
 * REST contract between the frontend and the backend. Paths are relative to API_PREFIX; the web app reaches the API
 * through a same-origin rewrite. Bodies are described by the schemas exported next to this file. Errors use ApiError.
 *
 * Client (project members, scoped to their organisation; Green Wave staff may read every project):
 *   GET    /auth/me                                   → User
 *   GET    /projects · POST /projects · GET /projects/:id
 *   PUT    /projects/:id/setup · /measurements        (409 while a submission is open)
 *   GET    /projects/:id/compliance                   → ComplianceResult
 *   GET    /projects/:id/sustainability               → SustainabilityScore (preview)
 *   POST   /projects/:id/evidence (multipart) · /evidence/link-material · DELETE /evidence/:evidenceId
 *   GET    /projects/:id/evidence/:evidenceId/file
 *   GET    /projects/:id/materials · POST|DELETE /materials/:materialId · POST /materials/:materialId/swap
 *   GET    /projects/:id/products · POST · DELETE /products/:productId      (EPREL-registered products)
 *   GET    /projects/:id/funding
 *   GET    /projects/:id/submission-checklist         → EntryChecklist
 *   GET    /projects/:id/submissions · POST (submit) · POST /submissions/withdraw
 *   GET    /projects/:id/passport (draft) · /passport/versions · /passport/versions/:version
 *   GET    /projects/:id/passport/shares · POST · DELETE /shares/:shareId · GET /shares/:shareId/accesses
 *   GET    /projects/:id/history
 * Green Wave staff:
 *   GET    /admin/overview · /admin/queue?tab · /admin/organizations · /admin/team · /admin/audit
 *          (staff list every project through GET /projects)
 *   GET    /admin/submissions/:submissionId           → ReviewWorkspace
 *   POST   /admin/submissions/:submissionId/assign · /accept-passing · /approve · /second-approve
 *          /request-changes · /reject
 *   PUT    /admin/submissions/:submissionId/rules/:ruleId · /evidence/:evidenceId
 *   GET    /admin/rules · POST /admin/rules/:ruleId/sign-off
 *   GET    /admin/suppliers · PUT /admin/suppliers/:supplierId/ecovadis · POST /admin/integrations/ecovadis/sync
 *   GET    /admin/integrations
 *   POST   /demo/reset                                (GW admin, DEMO_MODE only)
 * Public (no session):
 *   GET    /public/verify/:greenforceId/:version      → PassportVerification
 *   GET    /public/shares/:token                      → SharedPassport (access is logged)
 *   GET    /public/seal/keys                          → JWKS of the passport seal
 */
export const API_PREFIX = '/api/v1';

export const SESSION_COOKIE_NAME = 'gf_session';

const qs = (params: Record<string, string | undefined>): string => {
  const entries = Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined);
  if (!entries.length) return '';
  const pairs = entries.map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value));
  return '?' + pairs.join('&');
};

const project = (id: string) => `/projects/${id}`;
const submission = (submissionId: string) => `/admin/submissions/${submissionId}`;

export const apiPaths = {
  health: () => '/health',
  login: () => '/auth/login',
  logout: () => '/auth/logout',
  me: () => '/auth/me',
  propertySearch: (jurisdiction: Jurisdiction, q: string) => `/properties/search${qs({ jurisdiction, q })}`,
  propertyResolve: (jurisdiction: Jurisdiction, sourceRef: string) =>
    `/properties/resolve${qs({ jurisdiction, sourceRef })}`,
  projects: () => '/projects',
  project,
  projectSetup: (id: string) => `${project(id)}/setup`,
  projectMeasurements: (id: string) => `${project(id)}/measurements`,
  compliance: (id: string) => `${project(id)}/compliance`,
  sustainability: (id: string) => `${project(id)}/sustainability`,
  evidence: (id: string) => `${project(id)}/evidence`,
  evidenceLinkMaterial: (id: string) => `${project(id)}/evidence/link-material`,
  evidenceItem: (id: string, evidenceId: string) => `${project(id)}/evidence/${evidenceId}`,
  evidenceFile: (id: string, evidenceId: string) => `${project(id)}/evidence/${evidenceId}/file`,
  materials: (params: { jurisdiction?: Jurisdiction; category?: string } = {}) => `/materials${qs(params)}`,
  projectMaterials: (id: string) => `${project(id)}/materials`,
  projectMaterial: (id: string, materialId: string) => `${project(id)}/materials/${materialId}`,
  projectMaterialSwap: (id: string, materialId: string) => `${project(id)}/materials/${materialId}/swap`,
  projectProducts: (id: string) => `${project(id)}/products`,
  projectProduct: (id: string, productId: string) => `${project(id)}/products/${productId}`,
  funding: (id: string) => `${project(id)}/funding`,
  submissionChecklist: (id: string) => `${project(id)}/submission-checklist`,
  submissions: (id: string) => `${project(id)}/submissions`,
  withdrawSubmission: (id: string) => `${project(id)}/submissions/withdraw`,
  passport: (id: string) => `${project(id)}/passport`,
  passportVersions: (id: string) => `${project(id)}/passport/versions`,
  passportVersion: (id: string, version: number) => `${project(id)}/passport/versions/${version}`,
  passportShares: (id: string) => `${project(id)}/passport/shares`,
  passportShare: (id: string, shareId: string) => `${project(id)}/passport/shares/${shareId}`,
  passportShareAccesses: (id: string, shareId: string) =>
    `${project(id)}/passport/shares/${shareId}/accesses`,
  history: (id: string) => `${project(id)}/history`,

  adminOverview: () => '/admin/overview',
  adminQueue: (tab?: string) => `/admin/queue${qs({ tab })}`,
  adminOrganizations: () => '/admin/organizations',
  adminTeam: () => '/admin/team',
  adminAudit: (limit?: number) => `/admin/audit${qs({ limit: limit?.toString() })}`,
  adminSubmission: submission,
  adminAssign: (submissionId: string) => `${submission(submissionId)}/assign`,
  adminAcceptPassing: (submissionId: string) => `${submission(submissionId)}/accept-passing`,
  adminApprove: (submissionId: string) => `${submission(submissionId)}/approve`,
  adminSecondApprove: (submissionId: string) => `${submission(submissionId)}/second-approve`,
  adminRequestChanges: (submissionId: string) => `${submission(submissionId)}/request-changes`,
  adminReject: (submissionId: string) => `${submission(submissionId)}/reject`,
  adminRuleReview: (submissionId: string, ruleId: string) => `${submission(submissionId)}/rules/${ruleId}`,
  adminEvidenceReview: (submissionId: string, evidenceId: string) =>
    `${submission(submissionId)}/evidence/${evidenceId}`,
  adminRules: () => '/admin/rules',
  adminRuleSignOff: (ruleId: string) => `/admin/rules/${ruleId}/sign-off`,
  adminSuppliers: () => '/admin/suppliers',
  adminSupplierEcovadis: (supplierId: string) => `/admin/suppliers/${supplierId}/ecovadis`,
  adminEcovadisSync: () => '/admin/integrations/ecovadis/sync',
  adminIntegrations: () => '/admin/integrations',
  demoReset: () => '/demo/reset',

  publicVerify: (greenforceId: string, version: number) => `/public/verify/${greenforceId}/${version}`,
  publicShare: (token: string) => `/public/shares/${token}`,
  publicSealKeys: () => '/public/seal/keys',
} as const;

/** Browser routes for public passport pages (used in share links and the verification QR). */
export const publicRoutes = {
  verify: (greenforceId: string, version: number) => `/verify/${greenforceId}/${version}`,
  share: (token: string) => `/share/${token}`,
} as const;
