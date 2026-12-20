'use client';

import { REVIEW_SLA } from '@greenforce/shared';
import { CheckCircle2, CircleAlert, Send, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import {
  ChangeRequestList,
  ReviewStateBadge,
  SlaBadge,
  SubmissionStatusBadge,
  SubmissionTimeline,
} from '@/components/review-status';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, PageSkeleton, Skeleton } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/field';
import { useCan } from '@/lib/access';
import { cn } from '@/lib/cn';
import {
  useChecklist,
  useProject,
  useSubmissions,
  useSubmitForReview,
  useWithdrawSubmission,
} from '@/lib/queries';
import { useProjectId } from '../project-context';

/** Step 8 — Green Wave review: entry checklist, submit (locks a fingerprinted snapshot), status and timeline. */
export default function ReviewPage() {
  const id = useProjectId();
  const project = useProject(id);
  const checklist = useChecklist(id);
  const submissions = useSubmissions(id);
  const submit = useSubmitForReview(id);
  const withdraw = useWithdrawSubmission(id);
  const canSubmit = useCan('submission.submit');
  const [message, setMessage] = useState('');

  if (project.isPending || checklist.isPending) return <PageSkeleton />;
  if (project.isError) return <ErrorState error={project.error} onRetry={() => project.refetch()} />;
  if (checklist.isError) return <ErrorState error={checklist.error} onRetry={() => checklist.refetch()} />;

  const { review } = project.data;
  const current = review.current;
  const changesRequested = review.state === 'CHANGES_REQUESTED';

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader
            title="Green Wave review"
            description={`A reviewer checks the locked snapshot and decides within ${REVIEW_SLA.businessDays} business days. Higher-consequence projects (CC3+/BK3+) need a second approver.`}
            action={<ReviewStateBadge state={review.state} />}
          />
          <CardBody className="space-y-4">
            {current && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Submission #{current.number}</span>
                <SubmissionStatusBadge status={current.status} />
                <SlaBadge submission={current} />
              </div>
            )}
            {changesRequested && current && (
              <div className="space-y-3">
                <Alert tone="warning">
                  Green Wave asked for changes
                  {current.decisionMessage ? `: “${current.decisionMessage}”` : '.'} Fix the items below, then
                  resubmit.
                </Alert>
                <ChangeRequestList items={current.changeRequests} projectId={id} />
              </div>
            )}
            {review.state === 'NOT_APPROVED' && current?.decisionMessage && (
              <Alert tone="danger">Not approved: “{current.decisionMessage}”</Alert>
            )}
            {review.locked && canSubmit && (
              <ConfirmAction
                label="Withdraw submission"
                question="Withdraw and unlock the project?"
                confirmLabel="Withdraw"
                icon={<Undo2 className="size-4" aria-hidden />}
                pending={withdraw.isPending}
                onConfirm={(done) => withdraw.mutate(undefined, { onSuccess: done })}
              />
            )}
            {withdraw.isError && <Alert tone="danger">{withdraw.error.message}</Alert>}
          </CardBody>
        </Card>

        {!review.locked && (
          <Card>
            <CardHeader
              title="Entry checklist"
              description="What must be true before Green Wave can review the project."
            />
            <CardBody className="space-y-4">
              <ul className="space-y-3">
                {checklist.data.items.map((item) => (
                  <li key={item.key} className="flex items-start gap-3 text-sm">
                    {item.met ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="met" />
                    ) : (
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="not met" />
                    )}
                    <div className="min-w-0">
                      <p className={cn('font-medium', !item.met && 'text-amber-950')}>{item.label}</p>
                      {item.details.length > 0 && (
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                          {item.details.map((detail) => (
                            <li key={detail}>{detail}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {canSubmit ? (
                <div className="space-y-3 border-t border-line pt-4">
                  <Textarea
                    aria-label="Message to the reviewer"
                    placeholder="Message to the reviewer (optional)"
                    maxLength={1000}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                  <Button
                    icon={<Send className="size-4" aria-hidden />}
                    disabled={!checklist.data.ready}
                    loading={submit.isPending}
                    onClick={() =>
                      submit.mutate(message.trim() ? { message: message.trim() } : {}, {
                        onSuccess: () => setMessage(''),
                      })
                    }
                  >
                    {changesRequested ? 'Resubmit for Green Wave review' : 'Submit for Green Wave review'}
                  </Button>
                  <p className="text-xs text-muted">
                    Submitting freezes the passport content and locks the project until Green Wave decides or
                    you withdraw.
                  </p>
                  {submit.isError && <Alert tone="danger">{submit.error.message}</Alert>}
                </div>
              ) : (
                <p className="border-t border-line pt-4 text-sm text-muted">
                  Only a client administrator can submit the project for review.
                </p>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      <aside className="min-w-0">
        <Card>
          <CardHeader title="Review timeline" />
          <CardBody>
            {submissions.isPending && <Skeleton className="h-32" />}
            {submissions.isError && <ErrorState error={submissions.error} />}
            {submissions.data?.length === 0 && <p className="text-sm text-muted">Not submitted yet.</p>}
            {submissions.data && submissions.data.length > 0 && (
              <SubmissionTimeline submissions={submissions.data} />
            )}
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}
