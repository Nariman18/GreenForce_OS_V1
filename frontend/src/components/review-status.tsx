import {
  type ChangeRequestItem,
  PROJECT_REVIEW_STATE_LABELS,
  type ProjectReview,
  type ProjectReviewState,
  REJECT_REASON_LABELS,
  REVIEW_SLA,
  SUBMISSION_STATUS_LABELS,
  type SubmissionStatus,
  type SubmissionSummary,
} from '@greenforce/shared';
import {
  AlarmClock,
  BadgeCheck,
  CircleDot,
  FileWarning,
  Lock,
  MessageSquareWarning,
  Send,
  ShieldX,
  Undo2,
} from 'lucide-react';
import Link from 'next/link';
import { formatDateTime } from '@/lib/format';
import { Badge, type BadgeTone } from './ui/badge';

const STATE_TONE: Record<ProjectReviewState, BadgeTone> = {
  IN_PROGRESS: 'neutral',
  AWAITING_REVIEW: 'progress',
  CHANGES_REQUESTED: 'warning',
  VERIFIED: 'success',
  NOT_APPROVED: 'danger',
};

export function ReviewStateBadge({ state }: { state: ProjectReviewState }) {
  return <Badge tone={STATE_TONE[state]}>{PROJECT_REVIEW_STATE_LABELS[state]}</Badge>;
}

const STATUS_STYLE: Record<SubmissionStatus, { tone: BadgeTone; Icon: typeof Send }> = {
  SUBMITTED: { tone: 'info', Icon: Send },
  IN_REVIEW: { tone: 'progress', Icon: CircleDot },
  AWAITING_SECOND_APPROVAL: { tone: 'progress', Icon: BadgeCheck },
  CHANGES_REQUESTED: { tone: 'warning', Icon: MessageSquareWarning },
  APPROVED: { tone: 'success', Icon: BadgeCheck },
  REJECTED: { tone: 'danger', Icon: ShieldX },
  WITHDRAWN: { tone: 'outline', Icon: Undo2 },
};

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const { tone, Icon } = STATUS_STYLE[status];
  return (
    <Badge tone={tone} icon={<Icon className="size-3.5" aria-hidden />}>
      {SUBMISSION_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Decision deadline: 5 business days, flagged when less than 60 hours remain. */
export function SlaBadge({ submission }: { submission: SubmissionSummary }) {
  if (submission.hoursRemaining === null) return null;
  const hours = submission.hoursRemaining;
  const label =
    hours < 0
      ? `Overdue by ${Math.abs(hours)} h`
      : hours < 48
        ? `${hours} h left`
        : `${Math.floor(hours / 24)} d ${hours % 24} h left`;
  return (
    <Badge
      tone={hours < 0 ? 'danger' : submission.atRisk ? 'warning' : 'outline'}
      icon={<AlarmClock className="size-3.5" aria-hidden />}
    >
      {label}
      {submission.atRisk && hours >= 0 ? ` · < ${REVIEW_SLA.atRiskHours} h` : ''}
    </Badge>
  );
}

/** Shown on every project screen while the project is locked for review. */
export function LockBanner({ review, projectId }: { review: ProjectReview; projectId: string }) {
  if (!review.locked || !review.current) return null;
  return (
    <div
      role="status"
      className="no-print flex flex-wrap items-center gap-3 rounded-card border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950"
    >
      <Lock className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium">
          Read-only while Green Wave reviews submission #{review.current.number}.
        </span>{' '}
        The reviewer checks exactly what you sent (fingerprint{' '}
        <span className="font-mono">{review.current.snapshotFingerprint.slice(0, 12)}…</span>). Decision due{' '}
        {formatDateTime(review.current.dueAt)}.
      </p>
      <Link href={`/projects/${projectId}/review`} className="font-medium underline underline-offset-2">
        Review status
      </Link>
    </div>
  );
}

/** Items Green Wave sent back with "Request changes". */
export function ChangeRequestList({ items, projectId }: { items: ChangeRequestItem[]; projectId: string }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={`${item.kind}-${item.evidenceId ?? item.ruleId}`}
          className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm"
        >
          <FileWarning className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {item.kind === 'evidence' ? 'Document rejected: ' : 'Rule queried: '}
              {item.title}
            </p>
            {item.note && <p className="text-amber-950">“{item.note}”</p>}
          </div>
          <Link
            href={`/projects/${projectId}/${item.kind === 'evidence' ? 'evidence' : 'requirements'}#${item.ruleId}`}
            className="shrink-0 font-medium text-amber-900 underline underline-offset-2"
          >
            {item.kind === 'evidence' ? 'Upload a corrected file' : 'Open rule'}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Step 8 timeline: every submission with its outcome, newest first. */
export function SubmissionTimeline({ submissions }: { submissions: SubmissionSummary[] }) {
  return (
    <ol className="relative space-y-4 border-l border-line pl-5">
      {submissions.map((submission) => (
        <li key={submission.id} className="text-sm">
          <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-pine-500" aria-hidden />
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">
              Submission #{submission.number}
              {submission.resubmission ? ' (resubmission)' : ''}
            </span>
            <SubmissionStatusBadge status={submission.status} />
            <SlaBadge submission={submission} />
          </div>
          <p className="mt-1 text-muted">
            Sent {formatDateTime(submission.submittedAt)} by {submission.submittedBy}
            {submission.assignee ? ` · reviewer ${submission.assignee.name}` : ''}
            {submission.requiresSecondApproval ? ' · second approval required (CC3+/BK3+)' : ''}
          </p>
          {submission.firstApprover && (
            <p className="text-muted">
              Approved by {submission.firstApprover.name}
              {submission.secondApprover ? `, countersigned by ${submission.secondApprover.name}` : ''}
            </p>
          )}
          {submission.decidedAt && (
            <p className="text-muted">
              Decided {formatDateTime(submission.decidedAt)}
              {submission.passportVersion ? ` · verified passport v${submission.passportVersion}` : ''}
            </p>
          )}
          {submission.rejectReason && (
            <p className="font-medium text-rose-800">{REJECT_REASON_LABELS[submission.rejectReason]}</p>
          )}
          {submission.decisionMessage && <p className="mt-1 italic">“{submission.decisionMessage}”</p>}
          <p className="mt-1 font-mono text-[11px] text-muted">snapshot {submission.snapshotFingerprint}</p>
        </li>
      ))}
    </ol>
  );
}
