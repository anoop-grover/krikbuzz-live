import type { ReactNode } from 'react';

/** An empty, unavailable or failed state: what is going on, and what to do about it. */
export function Message({
  title,
  children,
  action,
  isError = false,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  isError?: boolean;
}) {
  return (
    <div role={isError ? 'alert' : undefined} className="py-8">
      <p className="text-lg font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-prose text-pretty text-dim">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
