import type { Metadata } from 'next';
import { Profile } from '@/components/auth/profile';

export const metadata: Metadata = { title: 'Your profile' };

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12 sm:px-6">
      <Profile />
    </main>
  );
}
