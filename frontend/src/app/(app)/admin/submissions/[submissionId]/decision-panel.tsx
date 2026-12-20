'use client';

import {
  REJECT_REASON_LABELS,
  REJECT_REASONS,
  type RejectReason,
  type ReviewWorkspace,
  type SubmissionSummary,
} from '@greenforce/shared';
import { BadgeCheck, MessageSquareWarning, ShieldX, Stamp } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { Field, Select, Textarea } from '@/components/ui/field';
import { useDecision } from '@/lib/admin-queries';
import { useCan } from '@/lib/access';

/**
 * The decision on a submission: approve (or first approval + countersign for CC3+/BK3+), request changes, reject with
 * a reason code and a note. Buttons follow `canDecide` from the API; the API re-checks everything.
 */
export function DecisionPanel({
  submissionId,
  submission,
  canDecide,
}: {
  submissionId: string;
  submission: SubmissionSummary;
  canDecide: ReviewWorkspace['canDecide'];
}) {
  const decide = useDecision(submissionId);
  const canReject = useCan('review.reject');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState<RejectReason>('EVIDENCE_PROPERTY_MISMATCH');
  const [rejecting, setRejecting] = useState(false);
  const open = submission.hoursRemaining !== null;
  const run = (kind: 'approve' | 'second-approve' | 'request-changes') =>
    decide.mutate({ kind, message: message.trim() || undefined }, { onSuccess: () => setMessage('') });

  if (!open) {
    return (
      <Card>
        <CardHeader title="Decision" />
        <CardBody className="space-y-2 text-sm">
          <p>
            This submission is closed{submission.decisionMessage ? `: “${submission.decisionMessage}”` : '.'}
          </p>
          {submission.passportVersion && (
            <p className="font-medium text-emerald-800">
              Verified passport v{submission.passportVersion} issued.
            </p>
          )}
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Decision"
        description={
          submission.requiresSecondApproval
            ? 'Two approvers: approve, then a different approver countersigns.'
            : undefined
        }
      />
      <CardBody className="space-y-4">
        {canDecide.reasons.length > 0 && (
          <Alert tone="info">
            <p className="font-medium">Before approval</p>
            <ul className="mt-1 list-disc pl-4">
              {canDecide.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </Alert>
        )}
        {submission.firstApprover && (
          <p className="text-sm">
            First approval by <span className="font-medium">{submission.firstApprover.name}</span> — waiting
            for a countersignature.
          </p>
        )}
        <Textarea
          aria-label="Message to the client"
          placeholder="Message to the client (optional for approval and changes)"
          maxLength={2000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {submission.status === 'AWAITING_SECOND_APPROVAL' ? (
            <Button
              icon={<Stamp className="size-4" aria-hidden />}
              disabled={!canDecide.secondApprove}
              loading={decide.isPending}
              onClick={() => run('second-approve')}
            >
              Countersign & issue passport
            </Button>
          ) : (
            <Button
              icon={<BadgeCheck className="size-4" aria-hidden />}
              disabled={!canDecide.approve}
              loading={decide.isPending}
              onClick={() => run('approve')}
            >
              {submission.requiresSecondApproval ? 'Approve (first approver)' : 'Approve & issue passport'}
            </Button>
          )}
          <Button
            variant="secondary"
            icon={<MessageSquareWarning className="size-4" aria-hidden />}
            disabled={!canDecide.requestChanges}
            loading={decide.isPending}
            onClick={() => run('request-changes')}
          >
            Request changes
          </Button>
          {canReject && (
            <Button
              variant="danger"
              icon={<ShieldX className="size-4" aria-hidden />}
              disabled={!canDecide.reject}
              onClick={() => setRejecting(!rejecting)}
            >
              Reject…
            </Button>
          )}
        </div>
        {!canDecide.requestChanges && (
          <p className="text-xs text-muted">
            Request changes becomes available once a rule is queried or a document rejected.
          </p>
        )}
        {rejecting && (
          <div className="space-y-3 rounded-lg border border-rose-200 bg-rose-50/60 p-3">
            <Field label="Reason">
              {(props) => (
                <Select
                  {...props}
                  value={reason}
                  onChange={(event) => setReason(event.target.value as RejectReason)}
                >
                  {REJECT_REASONS.map((value) => (
                    <option key={value} value={value}>
                      {REJECT_REASON_LABELS[value]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <p className="text-xs text-muted">
              The message above is sent to the client as the rejection note (required).
            </p>
            <Button
              variant="danger"
              disabled={message.trim().length < 5}
              loading={decide.isPending}
              onClick={() =>
                decide.mutate(
                  { kind: 'reject', reason, note: message.trim() },
                  { onSuccess: () => setRejecting(false) },
                )
              }
            >
              Reject submission
            </Button>
          </div>
        )}
        {decide.isError && <Alert tone="danger">{decide.error.message}</Alert>}
      </CardBody>
    </Card>
  );
}
