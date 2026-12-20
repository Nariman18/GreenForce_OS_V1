import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Scrollable data table with the console's styling: header row labels, divided body rows. */
export function Table({
  headers,
  children,
  minWidth = '48rem',
}: {
  headers: ReactNode[];
  children: ReactNode;
  minWidth?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            {headers.map((header, index) => (
              <th key={index} className="px-4 py-2 font-medium first:pl-5 last:pr-5">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('px-4 py-3 align-top first:pl-5 last:pr-5', className)} {...props} />;
}
