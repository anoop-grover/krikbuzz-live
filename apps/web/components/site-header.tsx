'use client';

import { CircleUserRound } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/hooks/use-session';

const linkClass =
  'focus-ring flex min-h-11 items-center gap-2 rounded-md px-3 font-medium text-chalk hover:bg-stand';

export function SiteHeader() {
  const { isKnown, user } = useSession();

  return (
    <header className="border-b border-rail">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="focus-ring type-wide rounded-sm text-lg font-extrabold">
          Krikbuzz Live
        </Link>
        <nav aria-label="Account" className="-mr-3 flex">
          {isKnown &&
            (user ? (
              <Link href="/profile" className={linkClass}>
                <CircleUserRound aria-hidden className="size-5" />
                <span className="max-w-32 truncate">{user.name}</span>
              </Link>
            ) : (
              <>
                <Link href="/login" className={linkClass}>
                  Log in
                </Link>
                <Link href="/signup" className={`${linkClass} max-[359px]:hidden`}>
                  Sign up
                </Link>
              </>
            ))}
        </nav>
      </div>
    </header>
  );
}
