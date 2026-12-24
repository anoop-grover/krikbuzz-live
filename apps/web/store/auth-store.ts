import type { AuthResponse, PublicUser } from '@krikbuzz/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  token: string | null;
  user: PublicUser | null;
  signIn: (response: AuthResponse) => void;
  signOut: () => void;
}

/** `user.role` is for display only. The API decides what anyone may do. */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      signIn: ({ token, user }) => set({ token, user }),
      signOut: () => set({ token: null, user: null }),
    }),
    { name: 'krikbuzz-auth' },
  ),
);
