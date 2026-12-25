'use client';

import { describeBall, type BallEvent } from '@krikbuzz/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Fragment, memo } from 'react';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';
import { matchKeys } from '@/hooks/use-live-match';
import { canLoadEarlier, useMatchStore } from '@/store/match-store';
import { ballLabel } from '@/utils/ball';
import { BallBead } from './ball-bead';
import { InningsHighlights } from './innings-highlights';

const EARLIER_PAGE = 60;

const CommentaryLine = memo(function CommentaryLine({ ball }: { ball: BallEvent }) {
  // The AI writes a moment after the ball. Until then, a plain sentence says what happened.
  const written = useMatchStore((state) => state.commentary[ball.seq]) ?? ball.commentary;
  return (
    <motion.li
      data-seq={ball.seq}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="grid grid-cols-[2.75rem_3.25rem_1fr] items-center gap-x-2 border-b border-rail/60 py-3"
    >
      <span className="font-semibold text-dim tabular-nums">{ballLabel(ball)}</span>
      <span aria-hidden>
        <BallBead ball={ball} />
      </span>
      <span className={ball.wicket ? 'font-semibold' : undefined}>
        {written ?? describeBall(ball)}
      </span>
    </motion.li>
  );
});

export function Commentary({ matchId }: { matchId: string }) {
  const api = useApi();
  const balls = useMatchStore((state) => state.balls);
  const hasEarlier = useMatchStore(canLoadEarlier);
  const addEarlierBalls = useMatchStore((state) => state.addEarlierBalls);
  const highlights = useQuery({
    queryKey: matchKeys.highlights(matchId),
    queryFn: ({ signal }) => api.highlights(matchId, signal),
  });
  const earlier = useMutation({
    mutationFn: async () => {
      const before = useMatchStore.getState().balls[0]?.seq ?? 1;
      const since = Math.max(0, before - 1 - EARLIER_PAGE);
      return (await api.balls(matchId, since, before - 1 - since)).balls;
    },
    onSuccess: addEarlierBalls,
  });

  return (
    <section aria-labelledby="commentary-heading">
      <h2 id="commentary-heading" className="text-xl font-bold">
        Ball by ball
      </h2>
      {balls.length === 0 ? (
        <Message title="No balls yet">Each delivery appears here as soon as it is bowled.</Message>
      ) : (
        <ol data-testid="commentary" className="mt-3">
          {balls.toReversed().map((ball, index, newestFirst) => {
            const newer = newestFirst[index - 1];
            const isNewestOfInnings = newer?.innings !== ball.innings;
            const finished =
              isNewestOfInnings && highlights.data?.find(({ innings }) => innings === ball.innings);
            return (
              <Fragment key={ball.seq}>
                {newer && isNewestOfInnings && (
                  <li className="border-b border-rail pt-7 pb-2 text-lg font-bold">
                    Innings {ball.innings}
                  </li>
                )}
                {finished && (
                  <li className="py-3">
                    <InningsHighlights innings={finished} />
                  </li>
                )}
                <CommentaryLine ball={ball} />
              </Fragment>
            );
          })}
        </ol>
      )}
      {hasEarlier && (
        <Button
          variant="outline"
          className="mt-5 w-full"
          disabled={earlier.isPending}
          onClick={() => earlier.mutate()}
        >
          {earlier.isPending ? 'Loading earlier balls' : 'Show earlier balls'}
        </Button>
      )}
      {earlier.isError && (
        <p role="alert" className="mt-3 text-out">
          Earlier balls could not be loaded. {earlier.error.message}
        </p>
      )}
    </section>
  );
}
