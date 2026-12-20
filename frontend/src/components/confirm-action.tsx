'use client';

import { type ReactNode, useState } from 'react';
import { Button } from './ui/button';

/**
 * A button that asks for confirmation inline before running a consequential action (reset demo, withdraw a
 * submission, revoke a share link).
 */
export function ConfirmAction({
  label,
  question,
  confirmLabel,
  icon,
  onConfirm,
  pending,
  variant = 'secondary',
  size = 'sm',
}: {
  label: string;
  question: ReactNode;
  confirmLabel: string;
  icon?: ReactNode;
  onConfirm: (done: () => void) => void;
  pending: boolean;
  variant?: 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button variant={variant} size={size} icon={icon} onClick={() => setConfirming(true)}>
        {label}
      </Button>
    );
  }
  return (
    <span
      role="group"
      aria-label={label}
      className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900 ring-1 ring-amber-200"
    >
      {question}
      <Button
        size="sm"
        variant="danger"
        loading={pending}
        onClick={() => onConfirm(() => setConfirming(false))}
      >
        {confirmLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </span>
  );
}
