import type { BallEvent } from '@krikbuzz/shared';
import { ballSymbol, ballTone, type BallTone } from '@/utils/ball';

const TONE: Record<BallTone, string> = {
  out: 'bg-out text-night',
  six: 'bg-six text-night',
  four: 'bg-four text-night',
  runs: 'bg-rail text-chalk',
  dot: 'border-2 border-rail text-dim',
};

const SIZE = {
  large: 'h-11 min-w-11 text-lg sm:h-13 sm:min-w-13 sm:text-xl',
  small: 'h-9 min-w-9 text-sm',
};

export function BallBead({ ball, size = 'small' }: { ball: BallEvent; size?: keyof typeof SIZE }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full px-1.5 font-bold tabular-nums ${SIZE[size]} ${TONE[ballTone(ball)]}`}
    >
      {ballSymbol(ball)}
    </span>
  );
}
