import { MatchList } from '@/components/match-list';

export default function HomePage() {
  return (
    <main className="flex-1 pb-16">
      <div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-20 sm:pb-14">
        <h1 className="type-wide max-w-3xl text-4xl leading-[1.05] font-extrabold text-balance sm:text-6xl">
          Cricket, ball by ball, as it happens
        </h1>
        <p className="mt-5 max-w-prose text-lg text-pretty text-dim">
          Follow the score, the over and every delivery live. If your connection drops, you catch up
          on everything you missed.
        </p>
      </div>
      <MatchList />
    </main>
  );
}
