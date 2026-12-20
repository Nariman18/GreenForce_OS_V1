import { READINESS_FAILURE_CAP, READINESS_WEIGHTS, type Readiness } from '@greenforce/shared';
import { Alert } from './ui/feedback';
import { ProgressBar, Ring } from './ui/progress';

const pct = (weight: number) => `${Math.round(weight * 100)}%`;

const PARTS = [
  {
    key: 'rulesDecided',
    label: 'Rules decided',
    hint: `applicable rules resolved · weight ${pct(READINESS_WEIGHTS.rulesDecided)}`,
  },
  {
    key: 'proofProvided',
    label: 'Proof provided',
    hint: `required documents uploaded — count half until verified · weight ${pct(READINESS_WEIGHTS.proof)}`,
  },
  {
    key: 'proofVerified',
    label: 'Proof verified by Green Wave',
    hint: 'required documents a Green Wave reviewer verified — count fully',
  },
  {
    key: 'checksPassing',
    label: 'Computed checks passing',
    hint: `measurable checks that pass · weight ${pct(READINESS_WEIGHTS.checksPassing)}`,
  },
] as const;

/** Readiness (CTO feedback P0-03): weighted toward proof and checks, provided and verified shown separately. */
export function ReadinessPanel({ readiness }: { readiness: Readiness }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <Ring value={readiness.overall} size={88} label="Compliance readiness" />
          <div className="sm:hidden">
            <p className="font-semibold">Readiness</p>
            <p className="text-sm text-muted">Weighted toward proof and checks</p>
          </div>
        </div>
        <dl className="grid flex-1 gap-3">
          {PARTS.map(({ key, label, hint }) => {
            const part = readiness[key];
            return (
              <div key={key}>
                <div className="mb-1 flex items-end justify-between gap-2 text-sm">
                  <dt>
                    <span className="font-medium">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </dt>
                  <dd className="shrink-0 tabular-nums text-muted">
                    {part.done}/{part.total} · <span className="font-medium text-ink">{part.pct}%</span>
                  </dd>
                </div>
                <ProgressBar value={part.pct} label={label} />
              </div>
            );
          })}
        </dl>
      </div>
      {readiness.capped && (
        <Alert tone="warning">
          Readiness is capped at {READINESS_FAILURE_CAP}% while any rule fails — fix the failing rule to go
          higher.
        </Alert>
      )}
    </div>
  );
}
