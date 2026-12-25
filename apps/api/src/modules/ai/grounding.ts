import type { BallEvent } from '@krikbuzz/shared';

/**
 * Checks on text written by the AI. The prompt asks it not to invent anything; these checks are
 * what makes sure. Text that fails is thrown away and replaced by a sentence built from the data.
 */

const NUMBER_WORDS: Record<string, string> = {
  ...{ two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' },
  ...{ ten: '10', eleven: '11', twelve: '12', twenty: '20', thirty: '30', forty: '40' },
  ...{ fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90', hundred: '100' },
  ...{ fours: '4', sixes: '6', maximum: '6', double: '2', couple: '2', triple: '3', twice: '2' },
};

/** Every number in the text, written as digits or as a word. "One" is too common to count. */
export function numbersIn(text: string): Set<string> {
  const digits = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const words = (text.toLowerCase().match(/[a-z]+/g) ?? []).flatMap((word) =>
    Object.hasOwn(NUMBER_WORDS, word) ? [NUMBER_WORDS[word]!] : [],
  );
  return new Set([...digits, ...words]);
}

/** Things a scorecard does not say: shots, fielding positions, speeds, crowds, milestones. */
const NOT_IN_DATA =
  /\b(cover|covers|mid-?wicket|mid-?(?:on|off)|long-?(?:on|off)|third man|fine leg|square leg|point|gully|slips?|deep|straight|pull(?:s|ed)?|hook(?:s|ed)?|cuts?|sweeps?|swept|driv(?:e|es|en)|drove|glanc(?:e|es|ed)|flick(?:s|ed)?|loft(?:s|ed)?|edg(?:e|es|ed)|yorkers?|bouncers?|full toss|googly|doosra|spin(?:s|ner)?|swing(?:s|ing)?|seam(?:s|er)?|pace|kmph|kph|mph|km\/h|crowd|stadium|fans|rain|pitch|half-?century|century|fifer|hat-?trick|maiden|debut|record|career|partnership|over the rope|stands?)\b/i;

const surname = (name: string) => name.split(' ').at(-1)!.toLowerCase();

/** Capitalized words inside a sentence that are not part of any allowed name. */
function hasUnknownNames(text: string, names: readonly string[]): boolean {
  const known = new Set(names.flatMap((name) => name.toLowerCase().split(/\s+/)));
  const inside = text.matchAll(/(?<![.!?:]\s*|^|["“])\b([A-Z][a-z]+)/g);
  return [...inside].some(([, word]) => !known.has(word!.toLowerCase()));
}

/** Whether a line of commentary says only what the ball's own data says. */
export function isCommentaryGrounded(text: string, ball: BallEvent): boolean {
  if (text.length < 8 || text.length > 200 || /[\n<>{}]/.test(text)) return false;
  if (NOT_IN_DATA.test(text)) return false;

  const lower = text.toLowerCase();
  const people = [
    ball.striker.name,
    ball.bowler.name,
    ...(ball.wicket ? [ball.wicket.player.name] : []),
  ];
  if (!people.some((name) => lower.includes(surname(name)))) return false;
  if (hasUnknownNames(text, people)) return false;

  const { extras, runsOffBat, totalRuns, wicket } = ball;
  const allowed = new Set(
    [totalRuns, runsOffBat, extras.total, extras.wides, extras.byes, extras.legByes].map(String),
  );
  const numbers = numbersIn(text);
  if ([...numbers].some((number) => !allowed.has(number))) return false;

  const says = (pattern: RegExp) => pattern.test(lower);
  // Each pair must agree: the text mentions it exactly when it happened.
  const saysWicket = says(
    /\b(out|wicket|gone|departs?|dismiss(?:ed|es|al)|caught|lbw|stumped|falls?|strikes)\b|\bbowled(?! by)\b/,
  );
  if (saysWicket !== Boolean(wicket)) return false;
  if (says(/\bwides?\b/) !== extras.wides > 0) return false;
  if (says(/\bno[- ]balls?\b/) !== extras.noBalls > 0) return false;
  if (says(/\b(leg[- ])?byes?\b/) !== extras.byes + extras.legByes > 0) return false;
  if (runsOffBat === 4 && !numbers.has('4') && !says(/\bboundary\b/)) return false;
  if (runsOffBat === 6 && !numbers.has('6')) return false;
  if (says(/\bboundary\b/) && runsOffBat < 4) return false;
  // Otherwise "no run" and "a single" could be said about any ball.
  if (says(/\b(no runs?|dot|nothing|scoreless)\b/) && totalRuns > 0) return false;
  if (says(/\b(single|singles)\b/) && totalRuns !== 1) return false;
  if (totalRuns > 1 && !wicket && numbers.size === 0 && !says(/\bboundary\b/)) return false;
  return totalRuns > 0 || Boolean(wicket) || !says(/\bruns\b/) || says(/\bno runs\b/);
}

/** Whether a rewritten sentence keeps to the numbers and names of the fact it was given. */
export function isRewriteGrounded(text: string, fact: string, names: readonly string[]): boolean {
  if (text.length < 15 || text.length > 240 || /[\n<>{}]/.test(text)) return false;
  const known = numbersIn(fact);
  if ([...numbersIn(text)].some((number) => !known.has(number))) return false;

  const mentioned = (source: string) =>
    names.filter((name) => source.toLowerCase().includes(surname(name)));
  const expected = mentioned(fact);
  if (mentioned(text).some((name) => !expected.includes(name))) return false;
  // The subject of the fact must survive the rewrite.
  if (expected[0] && !mentioned(text).includes(expected[0])) return false;
  return !hasUnknownNames(text, [...names, fact]);
}
