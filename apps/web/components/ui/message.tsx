import type { ReactNode } from 'react';

/** An empty, unavailable or failed state: what is going on, and what to do about it. */
export function Message({
  title,
  children,
  action,
  isError = false,
  isWholePage = false,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  isError?: boolean;
  /** Nothing else is on the page, so the title is its main heading. */
  isWholePage?: boolean;
}) {
  const Title = isWholePage ? 'h1' : 'p';
  return (
    <div role={isError ? 'alert' : undefined} className="py-8">
      <Title className="text-lg font-semibold">{title}</Title>
      {children && <p className="mt-1 max-w-prose text-pretty text-dim">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
