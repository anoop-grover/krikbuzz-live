import { describeBall, type BallEvent } from '@krikbuzz/shared';
import { motion } from 'framer-motion';
import { BallBead } from './ball-bead';

/** The current over as it fills up, with a slot for each legal ball still to come. */
export function ThisOver({ balls }: { balls: BallEvent[] }) {
  const latest = balls.at(-1);
  const over = latest
    ? balls.filter((ball) => ball.inningsId === latest.inningsId && ball.over === latest.over)
    : [];
  const remaining = 6 - over.filter((ball) => ball.isLegal).length;

  return (
    <div>
      <h3 className="font-semibold text-dim">{latest ? `Over ${latest.over}` : 'First over'}</h3>
      <ol data-testid="this-over" className="mt-3 flex flex-wrap gap-2">
        {over.map((ball) => (
          <motion.li
            key={ball.seq}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
          >
            <span className="sr-only">{describeBall(ball)}</span>
            <span aria-hidden>
              <BallBead ball={ball} size="large" />
            </span>
          </motion.li>
        ))}
        {Array.from({ length: remaining }, (_, i) => (
          <li
            key={`slot-${i}`}
            aria-hidden
            className="size-11 rounded-full border-2 border-dashed border-rail/70 sm:size-13"
          />
        ))}
      </ol>
    </div>
  );
}
