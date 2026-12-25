import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Message } from '@/components/ui/message';

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <Message
        isWholePage
        title="This page does not exist"
        action={
          <Link href="/" className={buttonClass()}>
            See all matches
          </Link>
        }
      >
        The link may be wrong or out of date.
      </Message>
    </main>
  );
}
