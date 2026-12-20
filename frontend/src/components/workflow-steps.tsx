import { WORKFLOW_STEPS, type WorkflowStepKey } from '@greenforce/shared';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Route segment of each workflow step inside a project (step 1 is the project overview). */
const STEP_SEGMENT: Record<WorkflowStepKey, string> = {
  property: '',
  setup: 'setup',
  requirements: 'requirements',
  evidence: 'evidence',
  materials: 'materials',
  funding: 'funding',
  passport: 'passport',
  review: 'review',
  verified: 'verified',
};

export const stepHref = (projectId: string, key: WorkflowStepKey) =>
  `/projects/${projectId}${STEP_SEGMENT[key] ? `/${STEP_SEGMENT[key]}` : ''}`;

/**
 * The single workflow list (CTO feedback P1-04): steps 1–7 are built by the client, 8 is the Green Wave review and 9
 * the verified passport. Shown on the dashboard and in the console; project tabs use the same list.
 */
export function WorkflowStrip({ current, className }: { current?: WorkflowStepKey; className?: string }) {
  return (
    <ol aria-label="GreenForce workflow" className={cn('flex gap-2 overflow-x-auto pb-1 text-xs', className)}>
      {WORKFLOW_STEPS.map((step, index) => (
        <li key={step.key} className="flex shrink-0 items-center gap-2">
          <span
            aria-current={current === step.key ? 'step' : undefined}
            className={cn(
              'rounded-full px-3 py-1.5 font-medium ring-1',
              current === step.key
                ? 'bg-pine-700 text-white ring-pine-700'
                : step.step >= 8
                  ? 'bg-pine-50 text-pine-900 ring-pine-200'
                  : 'bg-surface ring-line',
            )}
          >
            <span className={cn('mr-1.5', current === step.key ? 'text-pine-100' : 'text-pine-600')}>
              {step.step}
            </span>
            {step.label}
          </span>
          {index < WORKFLOW_STEPS.length - 1 && (
            <ArrowRight className="size-3.5 text-stone-400" aria-hidden />
          )}
        </li>
      ))}
    </ol>
  );
}
