'use client';

import {
  ListOrdered,
  MessageCircle,
  MessageCircleQuestionMark,
  Radio,
  Target,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useLiveMatch } from '@/hooks/use-live-match';
import { ApiError } from '@/services/api';
import { useMatchStore } from '@/store/match-store';
import { Commentary } from './commentary';
import { Leaderboard } from './leaderboard';
import { Scoreboard } from './scoreboard';

type Section = 'live' | 'leaderboard' | 'predict' | 'chat' | 'ask';

const SECTIONS: { id: Section; label: string; icon: LucideIcon }[] = [
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'leaderboard', label: 'Leaders', icon: ListOrdered },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'ask', label: 'Ask', icon: MessageCircleQuestionMark },
];

function SidePanel({ section, matchId }: { section: Exclude<Section, 'live'>; matchId: string }) {
  switch (section) {
    case 'leaderboard':
      return <Leaderboard matchId={matchId} />;
    case 'predict':
      return (
        <Message title="Predictions are not open yet">
          Soon you will be able to guess how many runs the next over brings and earn points for
          getting it right.
        </Message>
      );
    case 'chat':
      return (
        <Message title="Fan chat is not open yet">
          Soon you will be able to talk about the match here with everyone else watching.
        </Message>
      );
    case 'ask':
      return (
        <Message title="Ask the Match is not open yet">
          Soon you will be able to ask about the score, batters and bowlers, with answers taken from
          this match.
        </Message>
      );
  }
}

/**
 * On a phone the bottom bar switches between all sections. On a wide screen the commentary stays
 * put, and the other sections share the panel next to it.
 */
function MatchSections({ matchId }: { matchId: string }) {
  const [section, setSection] = useState<Section>('live');
  const panel = section === 'live' ? 'leaderboard' : section;

  const tab = ({ id, label }: (typeof SECTIONS)[number]) => (
    <button
      key={id}
      type="button"
      aria-pressed={panel === id}
      onClick={() => setSection(id)}
      className="focus-ring min-h-11 border-b-2 border-transparent px-3 font-semibold text-dim hover:text-chalk aria-pressed:border-chalk aria-pressed:text-chalk"
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="mx-auto grid w-full max-w-6xl gap-x-16 px-4 pt-7 pb-28 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pb-16">
        <div className={section === 'live' ? '' : 'max-lg:hidden'}>
          <Commentary matchId={matchId} />
        </div>
        <section
          aria-label={SECTIONS.find(({ id }) => id === panel)?.label}
          className={section === 'live' ? 'max-lg:hidden' : ''}
        >
          <div className="border-b border-rail max-lg:hidden">
            <div className="-ml-3 flex">{SECTIONS.filter(({ id }) => id !== 'live').map(tab)}</div>
          </div>
          <SidePanel section={panel} matchId={matchId} />
        </section>
      </div>
      <nav
        aria-label="Match sections"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-rail bg-night pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={section === id}
              onClick={() => {
                setSection(id);
                window.scrollTo({ top: 0 });
              }}
              className="focus-ring flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold text-dim aria-pressed:text-chalk"
            >
              <Icon aria-hidden className="size-5.5" />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

function MatchSkeleton() {
  return (
    <div role="status" className="border-b border-rail bg-stand">
      <span className="sr-only">Loading the match</span>
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-9 motion-safe:animate-pulse sm:px-6">
        <div className="h-4 w-24 rounded bg-rail" />
        <div className="h-8 w-64 max-w-full rounded bg-rail" />
        <div className="h-20 w-56 rounded bg-rail" />
        <div className="h-5 w-72 max-w-full rounded bg-rail" />
      </div>
    </div>
  );
}

export function MatchCentre({ matchId }: { matchId: string }) {
  const { data, error, isPending, isFetching, refetch } = useLiveMatch(matchId);
  // The store may still hold the previous match until the new one is loaded into it.
  const isLoaded = useMatchStore((state) => state.score?.matchId === matchId);

  if (error && !data) {
    const isMissing = error instanceof ApiError && [400, 404].includes(error.status);
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        {isMissing ? (
          <Message
            title="This match does not exist"
            action={
              <Link href="/" className={buttonClass()}>
                See all matches
              </Link>
            }
          >
            The link may be wrong or out of date.
          </Message>
        ) : (
          <Message
            isError
            title="The match could not be loaded"
            action={
              <Button disabled={isFetching} onClick={() => void refetch()}>
                Try again
              </Button>
            }
          >
            {error.message}
          </Message>
        )}
      </main>
    );
  }

  return (
    <main className="flex-1">
      {isPending || !isLoaded ? (
        <MatchSkeleton />
      ) : (
        <>
          <Scoreboard venue={data.match.venue} />
          <MatchSections matchId={matchId} />
        </>
      )}
    </main>
  );
}
