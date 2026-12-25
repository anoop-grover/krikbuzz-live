import type { PlayerRef, TeamSummary } from '@krikbuzz/shared';
import type { Intent, Query } from './ask.intents.js';

// Words that carry no meaning of their own here, including common Hinglish.
const FILLER = `a an the is are was were be been has have had do does did of in on at to for from by with and so far
  now right currently current this that it its please tell me us can could you i we show give what whats who whos which how
  many much there they he his she her still till until up as match game innings inning today live hey hi ok made make
  kaun kon hai h ka ke ki ko ne kitne kitna kitni abhi tak kya batao mein me se is ho gaye gaya hua hue`;
const TOPIC = `score scored scoring scorer scorers total runs run rate rr crr required require need needed needs chase target
  win winning won winner ahead leading result team teams side batting bat batter batters batsman batsmen striker strike crease
  bowling bowl bowled bowler bowlers playing top most highest best leading maximum figures taken took wicket wickets fallen
  fell down lost lose out last latest previous recent ball balls delivery over overs first left remaining remain four fours
  boundary boundaries six sixes hit extra extras given conceded happened got get dismissed chahiye banaye liye faced number`;
const words = (list: string) => list.split(/\s+/).filter(Boolean);
const FILLER_WORDS = new Set(words(FILLER));
const KNOWN_WORDS = new Set([...FILLER_WORDS, ...words(TOPIC)]);

export interface Cast {
  players: readonly PlayerRef[];
  teams: readonly TeamSummary[];
}

/** Finds the one player whose first, last or full name is in the question. */
export function findPlayer(question: string, players: readonly PlayerRef[]): PlayerRef | null {
  const asked = new Set(question.toLowerCase().match(/\p{L}+/gu) ?? []);
  const matches = players
    .map((player) => ({
      player,
      hits: player.name
        .toLowerCase()
        .split(' ')
        .filter((part) => asked.has(part)).length,
    }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits);
  const [first, second] = matches;
  return first && first.hits > (second?.hits ?? 0) ? first.player : null;
}

/**
 * Understands plainly worded questions without the AI, so they are instant and always work.
 *
 * It answers only if it knows every single word. "Top scorer of the 2011 World Cup" contains words
 * it does not know, so it returns null instead of confidently answering a different question.
 */
export function parseQuestion(question: string, cast: Cast): Query | null {
  const text = question
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const overNumber = /\bover (?:number )?(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th) over\b/.exec(text);
  const player = findPlayer(text, cast.players);
  const names = new Set(
    [...(player ? [player.name] : []), ...cast.teams.flatMap((t) => [t.name, t.shortName])].flatMap(
      (name) => name.toLowerCase().split(' '),
    ),
  );
  const tokens = (overNumber ? text.replace(overNumber[0], ' over ') : text)
    .split(/\s+/)
    .filter((token) => token && !names.has(token));
  if (tokens.some((token) => !KNOWN_WORDS.has(token))) return null;

  const set = new Set(tokens);
  const has = (...options: string[]) => options.some((word) => set.has(word));
  const phrase = (pattern: RegExp) => pattern.test(tokens.join(' '));

  const previousInnings = phrase(/\b(last|previous|first) innings?\b/);
  const as = (intent: Intent, extra: Partial<Query> = {}): Query => ({
    intent,
    previousInnings,
    ...extra,
  });
  const last = has('last', 'latest', 'previous', 'recent') && !previousInnings;
  const most = has('most', 'highest', 'top', 'best', 'leading', 'maximum');

  if (overNumber) return as('over', { over: Number(overNumber[1] ?? overNumber[2]) });
  if (player) return as('player', { playerId: player.id });
  // "First" only makes sense above, as in "first innings" or "first over".
  if (has('first') && !previousInnings) return null;

  if (last && has('wicket', 'wickets', 'out', 'dismissed')) return as('last_wicket');
  if (last && has('ball', 'delivery')) return as('last_ball');
  if (last && has('over')) return as('last_over');
  if (last) return null;
  if (most && has('over')) return as('best_over');
  if (has('target')) return as('target');
  if (has('required', 'require', 'need', 'needed', 'needs', 'chase', 'chahiye')) {
    return as('required');
  }
  if (has('rate', 'rr', 'crr')) return as('run_rate');
  if (has('win', 'winning', 'won', 'winner', 'ahead', 'result', 'lose')) return as('situation');
  if (has('left', 'remaining', 'remain') && has('over', 'overs', 'ball', 'balls')) {
    return as('overs_left');
  }
  if (most && has('six', 'sixes', 'four', 'fours', 'boundary', 'boundaries')) return null;
  if (has('scorer', 'scorers')) return as('top_scorer');
  if (most && has('wicket', 'wickets', 'bowler', 'bowlers', 'bowling', 'figures')) {
    return as('best_bowler');
  }
  if (most && has('runs', 'run', 'batter', 'batters', 'batsman', 'batsmen', 'batting')) {
    return as('top_scorer');
  }
  // "Highest score" could mean a batter's or a team's.
  if (most) return null;
  if (has('team', 'teams', 'side', 'playing')) return as('teams');
  if (
    has('batter', 'batters', 'batsman', 'batsmen', 'striker', 'strike', 'crease', 'batting', 'bat')
  ) {
    return as('current_batters');
  }
  if (has('bowler', 'bowlers', 'bowling')) return as('current_bowler');
  if (has('extra', 'extras')) return as('extras');
  if (has('six', 'sixes')) return as('sixes');
  if (has('four', 'fours')) return as('fours');
  if (has('wicket', 'wickets')) return as('wickets');
  if (has('score', 'total', 'runs', 'run', 'over', 'overs', 'scored')) return as('score');
  return null;
}
