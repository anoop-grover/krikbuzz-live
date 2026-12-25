import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { buttonClass } from '@/components/ui/button';

/** Sends people to log in and brings them back to this page. */
export function SignInPrompt({ children }: { children: string }) {
  const next = `?next=${encodeURIComponent(usePathname())}`;
  return (
    <div>
      <p className="text-dim">{children}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/login${next}`} className={buttonClass()}>
          Log in
        </Link>
        <Link href={`/signup${next}`} className={buttonClass('outline')}>
          Create an account
        </Link>
      </div>
    </div>
  );
}
