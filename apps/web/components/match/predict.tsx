'use client';

import { PREDICTION_BUCKETS, type PredictionBucket, type PredictionView } from '@krikbuzz/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SignInPrompt } from '@/components/auth/sign-in-prompt';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';
import { matchKeys } from '@/hooks/use-live-match';
import { useSession } from '@/hooks/use-session';
import { useMatchStore } from '@/store/match-store';

const LABEL: Record<PredictionBucket, string> = {
  '0-5': '0 to 5',
  '6-10': '6 to 10',
  '11+': '11 or more',
};

const closing = (ballsLeft: number) =>
  ballsLeft === 0
    ? 'Closes with the next ball'
    : `Closes in ${ballsLeft} ${ballsLeft === 1 ? 'ball' : 'balls'}`;

function PastPrediction({ prediction }: { prediction: PredictionView }) {
  const { innings, over, bucket, result } = prediction;
  return (
    <li className="flex items-center justify-between gap-4 border-b border-rail/60 py-3">
      <div>
        <p className="font-medium">
          Innings {innings}, over {over}
        </p>
        <p className="text-sm text-dim">
          You said {LABEL[bucket]}
          {result && `, it was ${result.runs}`}
        </p>
      </div>
      <p className="shrink-0 text-right font-bold tabular-nums">
        {result ? `${result.points} points` : <span className="text-dim">Waiting</span>}
      </p>
    </li>
  );
}

export function Predict({ matchId }: { matchId: string }) {
  const api = useApi();
  const client = useQueryClient();
  const { isKnown, token } = useSession();
  const next = useMatchStore((state) => state.score?.nextOver);
  const isConnected = useMatchStore((state) => state.status === 'live');
  const queryKey = matchKeys.predictions(matchId);

  const mine = useQuery({
    queryKey: [...queryKey, token],
    queryFn: ({ signal }) => api.myPredictions(matchId, token!, signal),
    enabled: token !== null,
  });
  const predict = useMutation({
    mutationFn: (body: Parameters<typeof api.predict>[2]) => api.predict(matchId, token!, body),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  if (!isKnown || !next) return <Message title="Loading predictions" />;

  const sameOver = (other: { innings: number; over: number } | undefined) =>
    other?.innings === next.innings && other.over === next.over;
  const chosen =
    mine.data?.find(sameOver)?.bucket ??
    (sameOver(predict.variables) && !predict.isError ? predict.variables?.bucket : undefined);
  const past = mine.data?.filter((prediction) => !sameOver(prediction)) ?? [];

  return (
    <div className="py-6">
      <h2 className="text-xl font-bold">
        How many runs in over {next.over}
        {next.over === 1 && ` of innings ${next.innings}`}?
      </h2>
      <p className="mt-1 text-dim">{chosen ? 'Your prediction is in' : closing(next.ballsLeft)}</p>
      <p className="mt-3 max-w-prose text-pretty text-dim">
        The right range earns 10 points and the one next to it earns 3. Extras count.
      </p>

      {token ? (
        <>
          <div role="group" aria-label="Runs in the over" className="mt-5 grid grid-cols-3 gap-2">
            {PREDICTION_BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                aria-pressed={chosen === bucket}
                disabled={Boolean(chosen) || predict.isPending || mine.isPending || !isConnected}
                onClick={() => predict.mutate({ innings: next.innings, over: next.over, bucket })}
                className="focus-ring min-h-20 rounded-md border border-rail bg-stand px-2 text-lg font-bold text-balance enabled:hover:border-chalk disabled:text-dim aria-pressed:border-chalk aria-pressed:bg-chalk aria-pressed:text-night"
              >
                {LABEL[bucket]}
              </button>
            ))}
          </div>
          <p role="status" className="mt-3 min-h-6 text-sm text-six">
            {predict.isError && sameOver(predict.variables) && predict.error.message}
            {!isConnected && 'Predictions open again when you are back online.'}
          </p>
          {mine.isError ? (
            <Message
              isError
              title="Your predictions could not be loaded"
              action={<Button onClick={() => void mine.refetch()}>Try again</Button>}
            >
              {mine.error.message}
            </Message>
          ) : (
            past.length > 0 && (
              <>
                <h3 className="mt-6 text-lg font-bold">Your predictions</h3>
                <ul className="mt-2">
                  {past.map((prediction) => (
                    <PastPrediction
                      key={`${prediction.innings}-${prediction.over}`}
                      prediction={prediction}
                    />
                  ))}
                </ul>
              </>
            )
          )}
        </>
      ) : (
        <div className="mt-6">
          <SignInPrompt>Log in to make a prediction and join the leaderboard.</SignInPrompt>
        </div>
      )}
    </div>
  );
}
