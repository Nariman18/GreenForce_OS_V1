'use client';

import { CLIENT_TIER_LABELS, type RuleEvaluation, type RuleReview } from '@greenforce/shared';
import { ArrowLeft, CheckCheck, ExternalLink, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { NoteDecision } from '@/components/admin/note-decision';
import { EvidenceFileLine } from '@/components/evidence-file';
import { ReadinessPanel } from '@/components/readiness-panel';
import { SlaBadge, SubmissionStatusBadge } from '@/components/review-status';
import { RuleProvenanceLine } from '@/components/rule-card';
import { SustainabilityCard } from '@/components/sustainability-card';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, PageSkeleton, Skeleton } from '@/components/ui/feedback';
import { VerdictBadge } from '@/components/verdict-badge';
import {
  useAcceptPassing,
  useAssign,
  useReviewEvidence,
  useReviewRule,
  useWorkspace,
} from '@/lib/admin-queries';
import { useCan } from '@/lib/access';
import { formatDateTime } from '@/lib/format';
import { useCompliance, useMe, useSustainability } from '@/lib/queries';
import { DecisionPanel } from './decision-panel';

const DECISION_LABEL: Record<
  RuleReview['decision'],
  { label: string; tone: 'neutral' | 'success' | 'warning' }
> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  QUERIED: { label: 'Queried', tone: 'warning' },
};

function RuleReviewCard({
  submissionId,
  projectId,
  rule,
  review,
  reviewable,
}: {
  submissionId: string;
  projectId: string;
  rule: RuleEvaluation;
  review: RuleReview | undefined;
  reviewable: boolean;
}) {
  const reviewRule = useReviewRule(submissionId);
  const reviewEvidence = useReviewEvidence(submissionId);
  const decision = review?.decision ?? 'PENDING';
  const items = rule.evidence.flatMap((entry) => entry.items);

  return (
    <Card id={rule.ruleId} className="scroll-mt-24 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-muted">{rule.code}</p>
          <h3 className="font-semibold">{rule.title}</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <VerdictBadge verdict={rule.verdict} />
          <Badge tone={DECISION_LABEL[decision].tone}>{DECISION_LABEL[decision].label}</Badge>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">{rule.reason}</p>
      {rule.check && <p className="mt-1 text-sm">Check: {rule.check.explanation}</p>}
      <div className="mt-2">
        <RuleProvenanceLine provenance={rule.provenance} />
      </div>
      {review?.note && <p className="mt-2 text-sm text-amber-900">Query: “{review.note}”</p>}
      {review?.reviewedBy && (
        <p className="mt-1 text-xs text-muted">
          {review.reviewedBy} · {review.reviewedAt ? formatDateTime(review.reviewedAt) : ''}
        </p>
      )}
      {reviewable && (
        <div className="mt-3">
          <NoteDecision
            positiveLabel="Accept"
            negativeLabel="Query"
            notePlaceholder="What should the client clarify or add?"
            current={decision === 'ACCEPTED' ? 'positive' : decision === 'QUERIED' ? 'negative' : null}
            pending={reviewRule.isPending}
            onDecide={(choice, note) =>
              reviewRule.mutate({
                ruleId: rule.ruleId,
                decision: choice === 'positive' ? 'ACCEPTED' : 'QUERIED',
                note,
              })
            }
          />
          {reviewRule.isError && (
            <Alert tone="danger" className="mt-2">
              {reviewRule.error.message}
            </Alert>
          )}
        </div>
      )}

      {items.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-3 rounded-lg bg-stone-50 px-3 py-2.5 text-sm"
            >
              <EvidenceFileLine projectId={projectId} item={item} />
              {reviewable && (
                <NoteDecision
                  positiveLabel="Verify"
                  negativeLabel="Reject"
                  notePlaceholder="Why is this document rejected? What should the client upload instead?"
                  current={
                    item.reviewStatus === 'VERIFIED'
                      ? 'positive'
                      : item.reviewStatus === 'REJECTED'
                        ? 'negative'
                        : null
                  }
                  pending={reviewEvidence.isPending && reviewEvidence.variables?.evidenceId === item.id}
                  onDecide={(choice, note) =>
                    reviewEvidence.mutate({
                      evidenceId: item.id,
                      status: choice === 'positive' ? 'VERIFIED' : 'REJECTED',
                      note,
                    })
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {reviewEvidence.isError && (
        <Alert tone="danger" className="mt-2">
          {reviewEvidence.error.message}
        </Alert>
      )}
    </Card>
  );
}

/** The reviewer's workspace for one submission: item-level review of the locked snapshot, then the decision. */
export default function ReviewWorkspacePage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const workspace = useWorkspace(submissionId);
  const projectId = workspace.data?.queueItem.submission.projectId ?? '';
  const compliance = useCompliance(projectId);
  const sustainability = useSustainability(projectId);
  const me = useMe();
  const assign = useAssign(submissionId);
  const acceptPassing = useAcceptPassing(submissionId);
  const canReview = useCan('review.itemDecision');

  if (workspace.isPending) return <PageSkeleton />;
  if (workspace.isError) return <ErrorState error={workspace.error} onRetry={() => workspace.refetch()} />;

  const { queueItem, ruleReviews, readiness, canDecide } = workspace.data;
  const { submission, organization } = queueItem;
  const reviewable = canReview && (submission.status === 'SUBMITTED' || submission.status === 'IN_REVIEW');
  const reviewsByRule = new Map(ruleReviews.map((review) => [review.ruleId, review]));
  const snapshotRules = new Set(ruleReviews.map((review) => review.ruleId));
  const rules = compliance.data?.rules.filter((rule) => snapshotRules.has(rule.ruleId)) ?? [];
  const assignedToMe = submission.assignee?.id === me.data?.id;

  return (
    <div className="space-y-6">
      <Link href="/admin/queue" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Review queue
      </Link>

      <Card>
        <CardBody className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SubmissionStatusBadge status={submission.status} />
              <SlaBadge submission={submission} />
              {submission.resubmission && <Badge tone="info">Resubmission</Badge>}
              {submission.requiresSecondApproval && (
                <Badge tone="info">Second approver required (CC3+/BK3+)</Badge>
              )}
            </div>
            <h2 className="text-xl font-semibold">{queueItem.projectName}</h2>
            <p className="text-sm text-muted">
              {organization.name}
              {organization.tier ? ` · ${CLIENT_TIER_LABELS[organization.tier]}` : ''} ·{' '}
              <span className="font-mono">{queueItem.greenforceId}</span> · submission #{submission.number} by{' '}
              {submission.submittedBy}, {formatDateTime(submission.submittedAt)}
            </p>
            <p className="font-mono text-[11px] text-muted">
              locked snapshot {submission.snapshotFingerprint}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Reviewer: {submission.assignee?.name ?? 'unassigned'}</span>
            {canReview && !assignedToMe && submission.hoursRemaining !== null && (
              <Button
                size="sm"
                variant="secondary"
                icon={<UserCheck className="size-4" aria-hidden />}
                loading={assign.isPending}
                onClick={() => me.data && assign.mutate(me.data.id)}
              >
                Assign to me
              </Button>
            )}
            <ButtonLink
              href={`/projects/${projectId}`}
              variant="ghost"
              size="sm"
              icon={<ExternalLink className="size-4" aria-hidden />}
            >
              Open project
            </ButtonLink>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1.4fr)]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">
              Rules and documents ({ruleReviews.filter((review) => review.decision === 'ACCEPTED').length}/
              {ruleReviews.length} accepted)
            </h3>
            {reviewable && (
              <Button
                size="sm"
                variant="secondary"
                icon={<CheckCheck className="size-4" aria-hidden />}
                loading={acceptPassing.isPending}
                onClick={() => acceptPassing.mutate()}
              >
                Accept all passing rules
              </Button>
            )}
          </div>
          {compliance.isPending && <Skeleton className="h-64" />}
          {compliance.isError && <ErrorState error={compliance.error} onRetry={() => compliance.refetch()} />}
          {rules.map((rule) => (
            <RuleReviewCard
              key={rule.ruleId}
              submissionId={submissionId}
              projectId={projectId}
              rule={rule}
              review={reviewsByRule.get(rule.ruleId)}
              reviewable={reviewable}
            />
          ))}
        </div>

        <aside className="min-w-0 space-y-6">
          <DecisionPanel submissionId={submissionId} submission={submission} canDecide={canDecide} />
          <Card>
            <CardHeader title="Readiness" />
            <CardBody>
              <ReadinessPanel readiness={readiness} />
            </CardBody>
          </Card>
          {sustainability.data && <SustainabilityCard score={sustainability.data} />}
        </aside>
      </div>
    </div>
  );
}
