import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/cn';

/** A headline number on the console overview. */
export function Kpi({
  label,
  value,
  icon: Icon,
  tone = 'neutral',
  hint,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: 'neutral' | 'warning' | 'danger' | 'success';
  hint?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted">{label}</p>
        <Icon
          className={cn(
            'size-4',
            tone === 'warning' && 'text-amber-600',
            tone === 'danger' && 'text-rose-600',
            tone === 'success' && 'text-emerald-600',
            tone === 'neutral' && 'text-muted',
          )}
          aria-hidden
        />
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </Card>
  );
}
