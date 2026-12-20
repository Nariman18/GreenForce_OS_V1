import {
  SUSTAINABILITY_GRADES,
  type SustainabilityGrade,
  type SustainabilityScore,
} from '@greenforce/shared';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { Badge } from './ui/badge';
import { Card, CardBody, CardHeader } from './ui/card';
import { ProgressBar } from './ui/progress';

/** Grade colours run from deep green (A) to red (G), like an energy label. */
const GRADE_STYLE: Record<SustainabilityGrade, string> = {
  A: 'bg-emerald-700 text-white',
  B: 'bg-emerald-500 text-white',
  C: 'bg-lime-500 text-ink',
  D: 'bg-yellow-400 text-ink',
  E: 'bg-amber-500 text-ink',
  F: 'bg-orange-600 text-white',
  G: 'bg-rose-700 text-white',
};

export function GradeChip({ grade, className }: { grade: SustainabilityGrade; className?: string }) {
  return (
    <span
      className={cn(
        'inline-grid size-7 place-items-center rounded-md text-sm font-bold',
        GRADE_STYLE[grade],
        className,
      )}
      aria-label={`Sustainability grade ${grade}`}
    >
      {grade}
    </span>
  );
}

/** GreenForce sustainability grade A–G — an illustrative preview, shown next to readiness, outside the fingerprint. */
export function SustainabilityCard({ score }: { score: SustainabilityScore }) {
  return (
    <Card>
      <CardHeader
        title="Sustainability grade"
        description="GreenForce grade — not an EcoVadis medal."
        action={<Badge tone="warning">Preview</Badge>}
      />
      <CardBody className="space-y-4">
        <div className="flex items-center gap-4">
          <GradeChip grade={score.grade} className="size-14 text-2xl" />
          <div>
            <p className="text-2xl font-semibold tabular-nums">{score.score}/100</p>
            <ol className="mt-1 flex gap-0.5" aria-label="Grade scale">
              {SUSTAINABILITY_GRADES.map((band) => (
                <li
                  key={band.grade}
                  title={`${band.grade}: ${band.min}+`}
                  className={cn(
                    'h-1.5 w-5 rounded-sm',
                    GRADE_STYLE[band.grade].split(' ')[0],
                    band.grade !== score.grade && 'opacity-30',
                  )}
                />
              ))}
            </ol>
          </div>
        </div>
        <dl className="space-y-3">
          {score.pillars.map((pillar) => (
            <div key={pillar.key}>
              <div className="mb-1 flex items-end justify-between gap-2 text-sm">
                <dt className="font-medium">
                  {pillar.label}{' '}
                  <span className="text-xs font-normal text-muted">· {pillar.weight * 100}%</span>
                </dt>
                <dd className="tabular-nums text-muted">{formatNumber(pillar.score)}</dd>
              </div>
              <ProgressBar value={pillar.score} label={pillar.label} />
              <ul className="mt-1 space-y-0.5 text-xs text-muted">
                {pillar.inputs.map((input) => (
                  <li key={input}>{input}</li>
                ))}
              </ul>
            </div>
          ))}
        </dl>
        {score.flags.length > 0 && (
          <ul className="space-y-1">
            {score.flags.map((flag) => (
              <li key={flag} className="flex items-start gap-1.5 text-xs text-amber-900">
                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                {flag}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">{score.note}</p>
      </CardBody>
    </Card>
  );
}
