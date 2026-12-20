'use client';

import {
  type AdminOverview,
  type AdminSupplier,
  type AuditEvent,
  apiPaths,
  type EvidenceReviewRequest,
  type IntegrationStatus,
  type OrganizationSummary,
  type QueueItem,
  type QueueQuery,
  type RejectRequest,
  type ReviewWorkspace,
  type RuleLibraryEntry,
  type RuleReview,
  type RuleReviewRequest,
  type SignOffRequest,
  type SubmissionSummary,
  type SyncResult,
  type TeamResponse,
} from '@greenforce/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api-client';
import { queryKeys } from './queries';

/** Every Green Wave console query lives under ['admin'] so any review action refreshes the console. */
const adminKey = (...parts: (string | number)[]) => [...queryKeys.admin, ...parts] as const;

const useAdminGet = <T>(key: readonly unknown[], path: string, enabled = true) =>
  useQuery({ queryKey: key, queryFn: () => api.get<T>(path), enabled });

/** A console mutation: refreshes the console and every project (a decision changes a project's review state). */
export function useAdminMutation<TVariables = void, TData = unknown>(
  mutationFn: (variables: TVariables) => Promise<TData>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.admin }),
        queryClient.invalidateQueries({ queryKey: ['project'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
      ]),
  });
}

export const useAdminOverview = () =>
  useAdminGet<AdminOverview>(adminKey('overview'), apiPaths.adminOverview());

export const useQueue = (tab: QueueQuery['tab']) =>
  useAdminGet<QueueItem[]>(adminKey('queue', tab), apiPaths.adminQueue(tab));

export const useWorkspace = (submissionId: string) =>
  useAdminGet<ReviewWorkspace>(adminKey('submission', submissionId), apiPaths.adminSubmission(submissionId));

export const useOrganizations = () =>
  useAdminGet<OrganizationSummary[]>(adminKey('organizations'), apiPaths.adminOrganizations());

export const useTeam = () => useAdminGet<TeamResponse>(adminKey('team'), apiPaths.adminTeam());

export const useAuditLog = (limit = 200) =>
  useAdminGet<AuditEvent[]>(adminKey('audit', limit), apiPaths.adminAudit(limit));

export const useRuleLibrary = () => useAdminGet<RuleLibraryEntry[]>(adminKey('rules'), apiPaths.adminRules());

export const useAdminSuppliers = () =>
  useAdminGet<AdminSupplier[]>(adminKey('suppliers'), apiPaths.adminSuppliers());

export const useIntegrations = () =>
  useAdminGet<IntegrationStatus>(adminKey('integrations'), apiPaths.adminIntegrations());

/* ── Review actions ──────────────────────────────────────────────────── */

export const useAssign = (submissionId: string) =>
  useAdminMutation((assigneeId: string | null) =>
    api.post<SubmissionSummary>(apiPaths.adminAssign(submissionId), { assigneeId }),
  );

export const useReviewRule = (submissionId: string) =>
  useAdminMutation(({ ruleId, ...body }: RuleReviewRequest & { ruleId: string }) =>
    api.put<RuleReview>(apiPaths.adminRuleReview(submissionId, ruleId), body),
  );

export const useReviewEvidence = (submissionId: string) =>
  useAdminMutation(({ evidenceId, ...body }: EvidenceReviewRequest & { evidenceId: string }) =>
    api.put<void>(apiPaths.adminEvidenceReview(submissionId, evidenceId), body),
  );

export const useAcceptPassing = (submissionId: string) =>
  useAdminMutation(() => api.post<{ accepted: number }>(apiPaths.adminAcceptPassing(submissionId)));

/** The four decisions share one hook; `kind` picks the endpoint. */
export type Decision =
  | { kind: 'approve' | 'second-approve' | 'request-changes'; message?: string }
  | ({ kind: 'reject' } & RejectRequest);

const DECISION_PATH = {
  approve: apiPaths.adminApprove,
  'second-approve': apiPaths.adminSecondApprove,
  'request-changes': apiPaths.adminRequestChanges,
  reject: apiPaths.adminReject,
} as const;

export const useDecision = (submissionId: string) =>
  useAdminMutation(({ kind, ...body }: Decision) =>
    api.post<SubmissionSummary>(DECISION_PATH[kind](submissionId), body),
  );

/* ── Governance & network ────────────────────────────────────────────── */

export const useSignOff = () =>
  useAdminMutation(({ ruleId, ...body }: SignOffRequest & { ruleId: string }) =>
    api.post<RuleLibraryEntry>(apiPaths.adminRuleSignOff(ruleId), body),
  );

export const useLinkEcovadis = () =>
  useAdminMutation(({ supplierId, ecovadisId }: { supplierId: string; ecovadisId: string | null }) =>
    api.put<AdminSupplier>(apiPaths.adminSupplierEcovadis(supplierId), { ecovadisId }),
  );

export const useSyncEcovadis = () =>
  useAdminMutation(() => api.post<SyncResult>(apiPaths.adminEcovadisSync()));
