import type { Metadata } from 'next';
import { MatchCentre } from '@/components/match/match-centre';

export const metadata: Metadata = { title: 'Match centre' };

export default async function MatchPage({ params }: PageProps<'/match/[id]'>) {
  const { id } = await params;
  // Keyed so that moving to another match starts from scratch.
  return <MatchCentre key={id} matchId={decodeURIComponent(id)} />;
}
