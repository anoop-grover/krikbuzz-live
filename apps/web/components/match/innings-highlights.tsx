import type { InningsHighlightsView } from '@krikbuzz/shared';

export function InningsHighlights({ innings }: { innings: InningsHighlightsView }) {
  return (
    <section aria-label={`Highlights of innings ${innings.innings}`} className="bg-stand px-5 py-5">
      <h3 className="text-lg font-bold">{innings.title}</h3>
      <ul className="mt-3 list-disc space-y-2 pl-5 marker:text-six">
        {innings.highlights.map((highlight) => (
          <li key={highlight} className="text-pretty">
            {highlight}
          </li>
        ))}
      </ul>
    </section>
  );
}
