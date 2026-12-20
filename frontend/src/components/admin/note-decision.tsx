'use client';

import { Check, MessageSquareWarning } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';

/**
 * Item-level review control: a positive decision in one click, a negative one only with a note the client can act on
 * (accept / query a rule, verify / reject a document).
 */
export function NoteDecision({
  positiveLabel,
  negativeLabel,
  notePlaceholder,
  current,
  pending,
  onDecide,
}: {
  positiveLabel: string;
  negativeLabel: string;
  notePlaceholder: string;
  /** Which decision is currently recorded, to show it as pressed. */
  current: 'positive' | 'negative' | null;
  pending: boolean;
  onDecide: (decision: 'positive' | 'negative', note?: string) => void;
}) {
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');

  if (writing) {
    return (
      <div className="w-full space-y-2">
        <Textarea
          aria-label={`${negativeLabel} note`}
          placeholder={notePlaceholder}
          value={note}
          maxLength={1000}
          autoFocus
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="danger"
            disabled={!note.trim()}
            loading={pending}
            onClick={() => {
              onDecide('negative', note.trim());
              setWriting(false);
              setNote('');
            }}
          >
            {negativeLabel}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWriting(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant={current === 'positive' ? 'primary' : 'secondary'}
        aria-pressed={current === 'positive'}
        icon={<Check className="size-4" aria-hidden />}
        loading={pending}
        onClick={() => onDecide('positive')}
      >
        {positiveLabel}
      </Button>
      <Button
        size="sm"
        variant={current === 'negative' ? 'danger' : 'ghost'}
        aria-pressed={current === 'negative'}
        icon={<MessageSquareWarning className="size-4" aria-hidden />}
        onClick={() => setWriting(true)}
      >
        {negativeLabel}
      </Button>
    </div>
  );
}
