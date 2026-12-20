'use client';

import {
  type AddProjectProductRequest,
  type AuditEvent,
  apiPaths,
  type ComplianceResult,
  type CreateProjectRequest,
  type CreateShareRequest,
  type EntryChecklist,
  type EvidenceItem,
  type FundingResponse,
  type HealthResponse,
  type Jurisdiction,
  type LinkMaterialEvidenceRequest,
  type LivePassport,
  type LoginRequest,
  type PassportShare,
  type PassportVerification,
  type PassportVersion,
  type PassportVersionSummary,
  type ProjectDetail,
  type ProjectMaterialsResponse,
  type ProjectMeasurements,
  type ProjectProduct,
  type ProjectSetup,
  type ProjectSummary,
  type PropertyCandidate,
  type PropertyPreview,
  type SelectMaterialRequest,
  type ShareAccess,
  type SharedPassport,
  type SubmissionSummary,
  type SubmitForReviewRequest,
  type SustainabilityScore,
  type User,
} from '@greenforce/shared';
import {
  keepPreviousData,
  type QueryClient,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from './api-client';

/**
 * Query keys. Everything derived from one project is keyed under ['project', id] and everything in the Green Wave
 * console under ['admin'], so each can be invalidated together.
 */
export const queryKeys = {
  me: ['me'] as const,
  health: ['health'] as const,
  projects: ['projects'] as const,
  search: (jurisdiction: Jurisdiction, q: string) => ['property-search', jurisdiction, q] as const,
  preview: (jurisdiction: Jurisdiction, sourceRef: string) =>
    ['property-preview', jurisdiction, sourceRef] as const,
  project: (id: string) => ['project', id] as const,
  compliance: (id: string) => ['project', id, 'compliance'] as const,
  sustainability: (id: string) => ['project', id, 'sustainability'] as const,
  materials: (id: string) => ['project', id, 'materials'] as const,
  products: (id: string) => ['project', id, 'products'] as const,
  funding: (id: string) => ['project', id, 'funding'] as const,
  checklist: (id: string) => ['project', id, 'checklist'] as const,
  submissions: (id: string) => ['project', id, 'submissions'] as const,
  passport: (id: string) => ['project', id, 'passport'] as const,
  versions: (id: string) => ['project', id, 'versions'] as const,
  version: (id: string, version: number) => ['project', id, 'versions', version] as const,
  shares: (id: string) => ['project', id, 'shares'] as const,
  shareAccesses: (id: string, shareId: string) => ['project', id, 'shares', shareId] as const,
  history: (id: string) => ['project', id, 'history'] as const,
  admin: ['admin'] as const,
  publicVerify: (greenforceId: string, version: number) =>
    ['public', 'verify', greenforceId, version] as const,
  publicShare: (token: string) => ['public', 'share', token] as const,
};

/** Any change to a project can change its verdicts, readiness, passport, review state and the dashboard. */
export function invalidateProject(queryClient: QueryClient, id: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.project(id) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
    queryClient.invalidateQueries({ queryKey: queryKeys.admin }),
  ]);
}

/** A mutation on one project: on success everything derived from that project is refetched. */
export function useProjectMutation<TVariables = void, TData = unknown>(
  id: string,
  mutationFn: (variables: TVariables) => Promise<TData>,
) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => invalidateProject(queryClient, id) });
}

const useGet = <T>(queryKey: QueryKey, path: string, enabled = true) =>
  useQuery({ queryKey, queryFn: () => api.get<T>(path), enabled });

/* ── Session ─────────────────────────────────────────────────────────── */

export const useMe = () => useGet<User>(queryKeys.me, apiPaths.me());

export const useHealth = () =>
  useQuery({
    queryKey: queryKeys.health,
    queryFn: () => api.get<HealthResponse>(apiPaths.health()),
    staleTime: 60_000,
  });

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) => api.post<User>(apiPaths.login(), body),
    onSuccess: (user) => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.me, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>(apiPaths.logout()),
    onSuccess: () => queryClient.clear(),
  });
}

export function useResetDemo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>(apiPaths.demoReset()),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/* ── Properties & projects ───────────────────────────────────────────── */

export const usePropertySearch = (jurisdiction: Jurisdiction, q: string) =>
  useQuery({
    queryKey: queryKeys.search(jurisdiction, q),
    queryFn: () => api.get<PropertyCandidate[]>(apiPaths.propertySearch(jurisdiction, q)),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });

export const usePropertyPreview = (jurisdiction: Jurisdiction, sourceRef: string | null) =>
  useGet<PropertyPreview>(
    queryKeys.preview(jurisdiction, sourceRef ?? ''),
    apiPaths.propertyResolve(jurisdiction, sourceRef ?? ''),
    sourceRef !== null,
  );

export const useProjects = () => useGet<ProjectSummary[]>(queryKeys.projects, apiPaths.projects());

export const useProject = (id: string) => useGet<ProjectDetail>(queryKeys.project(id), apiPaths.project(id));

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectRequest) => api.post<ProjectDetail>(apiPaths.projects(), body),
    onSuccess: (project) => {
      queryClient.setQueryData(queryKeys.project(project.id), project);
      return queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

export const useSaveSetup = (id: string) =>
  useProjectMutation(id, (setup: ProjectSetup) => api.put<ProjectDetail>(apiPaths.projectSetup(id), setup));

export const useSaveMeasurements = (id: string) =>
  useProjectMutation(id, (measurements: ProjectMeasurements) =>
    api.put<ProjectDetail>(apiPaths.projectMeasurements(id), measurements),
  );

/* ── Compliance, sustainability, evidence ────────────────────────────── */

export const useCompliance = (id: string) =>
  useGet<ComplianceResult>(queryKeys.compliance(id), apiPaths.compliance(id));

export const useSustainability = (id: string) =>
  useGet<SustainabilityScore>(queryKeys.sustainability(id), apiPaths.sustainability(id));

export const useUploadEvidence = (id: string) =>
  useProjectMutation(id, (input: { ruleId: string; requirementKey: string; file: File; note?: string }) => {
    const form = new FormData();
    form.set('ruleId', input.ruleId);
    form.set('requirementKey', input.requirementKey);
    if (input.note) form.set('note', input.note);
    form.set('file', input.file);
    return api.post<EvidenceItem>(apiPaths.evidence(id), form);
  });

export const useLinkMaterialEvidence = (id: string) =>
  useProjectMutation(id, (body: LinkMaterialEvidenceRequest) =>
    api.post<EvidenceItem>(apiPaths.evidenceLinkMaterial(id), body),
  );

export const useRemoveEvidence = (id: string) =>
  useProjectMutation(id, (evidenceId: string) => api.delete<void>(apiPaths.evidenceItem(id, evidenceId)));

/* ── Materials, products, funding ────────────────────────────────────── */

export const useProjectMaterials = (id: string) =>
  useGet<ProjectMaterialsResponse>(queryKeys.materials(id), apiPaths.projectMaterials(id));

export const useSelectMaterial = (id: string) =>
  useProjectMutation(id, ({ materialId, ...body }: SelectMaterialRequest & { materialId: string }) =>
    api.post<ProjectMaterialsResponse>(apiPaths.projectMaterial(id, materialId), body),
  );

export const useDeselectMaterial = (id: string) =>
  useProjectMutation(id, (materialId: string) =>
    api.delete<ProjectMaterialsResponse>(apiPaths.projectMaterial(id, materialId)),
  );

export const useSwapMaterial = (id: string) =>
  useProjectMutation(id, ({ materialId, toMaterialId }: { materialId: string; toMaterialId: string }) =>
    api.post<ProjectMaterialsResponse>(apiPaths.projectMaterialSwap(id, materialId), { toMaterialId }),
  );

export const useProducts = (id: string) =>
  useGet<ProjectProduct[]>(queryKeys.products(id), apiPaths.projectProducts(id));

export const useAddProduct = (id: string) =>
  useProjectMutation(id, (body: AddProjectProductRequest) =>
    api.post<ProjectProduct>(apiPaths.projectProducts(id), body),
  );

export const useRemoveProduct = (id: string) =>
  useProjectMutation(id, (productId: string) => api.delete<void>(apiPaths.projectProduct(id, productId)));

export const useFunding = (id: string) =>
  useGet<FundingResponse>(queryKeys.funding(id), apiPaths.funding(id));

/* ── Green Wave review (client side) ─────────────────────────────────── */

export const useChecklist = (id: string) =>
  useGet<EntryChecklist>(queryKeys.checklist(id), apiPaths.submissionChecklist(id));

export const useSubmissions = (id: string) =>
  useGet<SubmissionSummary[]>(queryKeys.submissions(id), apiPaths.submissions(id));

export const useSubmitForReview = (id: string) =>
  useProjectMutation(id, (body: SubmitForReviewRequest) =>
    api.post<SubmissionSummary>(apiPaths.submissions(id), body),
  );

export const useWithdrawSubmission = (id: string) =>
  useProjectMutation(id, () => api.post<SubmissionSummary>(apiPaths.withdrawSubmission(id)));

/* ── Passport ────────────────────────────────────────────────────────── */

export const usePassport = (id: string) =>
  useGet<LivePassport>(queryKeys.passport(id), apiPaths.passport(id));

export const useVersions = (id: string) =>
  useGet<PassportVersionSummary[]>(queryKeys.versions(id), apiPaths.passportVersions(id));

export const useVersion = (id: string, version: number | null) =>
  useGet<PassportVersion>(
    queryKeys.version(id, version ?? 0),
    apiPaths.passportVersion(id, version ?? 0),
    version !== null,
  );

export const useShares = (id: string) =>
  useGet<PassportShare[]>(queryKeys.shares(id), apiPaths.passportShares(id));

export const useShareAccesses = (id: string, shareId: string | null) =>
  useGet<ShareAccess[]>(
    queryKeys.shareAccesses(id, shareId ?? ''),
    apiPaths.passportShareAccesses(id, shareId ?? ''),
    shareId !== null,
  );

export const useCreateShare = (id: string) =>
  useProjectMutation(id, (body: CreateShareRequest) =>
    api.post<PassportShare>(apiPaths.passportShares(id), body),
  );

export const useRevokeShare = (id: string) =>
  useProjectMutation(id, (shareId: string) => api.delete<void>(apiPaths.passportShare(id, shareId)));

export const useHistory = (id: string) => useGet<AuditEvent[]>(queryKeys.history(id), apiPaths.history(id));

/* ── Public (no session) ─────────────────────────────────────────────── */

export const usePublicVerification = (greenforceId: string, version: number) =>
  useGet<PassportVerification>(
    queryKeys.publicVerify(greenforceId, version),
    apiPaths.publicVerify(greenforceId, version),
  );

/** Opening a share link is logged server-side, so it is fetched once and never refetched in the background. */
export const useSharedPassport = (token: string) =>
  useQuery({
    queryKey: queryKeys.publicShare(token),
    queryFn: () => api.get<SharedPassport>(apiPaths.publicShare(token)),
    staleTime: Infinity,
    retry: false,
  });
