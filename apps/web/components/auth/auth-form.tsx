'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useApi } from '@/hooks/use-api';
import { ApiError } from '@/services/api';
import { useAuthStore } from '@/store/auth-store';

interface Field {
  name: 'name' | 'email' | 'password';
  label: string;
  type: string;
  autoComplete: string;
  hint?: string;
  minLength?: number;
  maxLength: number;
}

const EMAIL: Field = {
  name: 'email',
  label: 'Email',
  type: 'email',
  autoComplete: 'email',
  maxLength: 254,
};

const FORMS = {
  login: {
    title: 'Log in',
    fields: [
      EMAIL,
      {
        name: 'password',
        label: 'Password',
        type: 'password',
        autoComplete: 'current-password',
        maxLength: 128,
      },
    ],
    other: { prompt: 'New here?', label: 'Create an account', href: '/signup' },
  },
  signup: {
    title: 'Create an account',
    fields: [
      { name: 'name', label: 'Name', type: 'text', autoComplete: 'name', maxLength: 60 },
      EMAIL,
      {
        name: 'password',
        label: 'Password',
        type: 'password',
        autoComplete: 'new-password',
        hint: 'At least 8 characters',
        minLength: 8,
        maxLength: 128,
      },
    ],
    other: { prompt: 'Already have an account?', label: 'Log in', href: '/login' },
  },
} satisfies Record<string, { title: string; fields: Field[]; other: object }>;

/** Where to go after signing in. Only pages of this site: a link must not send anyone elsewhere. */
function nextPage(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '/';
  return /^\/(?![/\\])/.test(next) ? next : '/';
}

export function AuthForm({ mode }: { mode: keyof typeof FORMS }) {
  const api = useApi();
  const router = useRouter();
  const signIn = useAuthStore((state) => state.signIn);
  const { title, other } = FORMS[mode];
  const fields: Field[] = FORMS[mode].fields;

  const submit = useMutation({
    mutationFn: (values: Record<Field['name'], string>) =>
      mode === 'login' ? api.login(values) : api.signup(values),
    onSuccess: (response) => {
      signIn(response);
      router.push(nextPage());
    },
  });
  const fieldErrors = submit.error instanceof ApiError ? submit.error.fields : {};
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit.mutate(
      Object.fromEntries(new FormData(event.currentTarget)) as Record<Field['name'], string>,
    );
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-12 sm:py-20">
      <h1 className="type-wide text-3xl font-extrabold">{title}</h1>
      <form method="post" onSubmit={onSubmit} className="mt-8 space-y-5">
        {fields.map(({ label, hint, ...field }) => {
          const error = fieldErrors[field.name];
          const note = error ? `${label} ${error}` : hint;
          return (
            <div key={field.name}>
              <label htmlFor={field.name} className="font-semibold">
                {label}
              </label>
              <input
                {...field}
                id={field.name}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={note ? `${field.name}-note` : undefined}
                className="focus-ring mt-2 block h-12 w-full rounded-md border border-rail bg-stand px-3.5 text-base aria-invalid:border-out"
              />
              {note && (
                <p
                  id={`${field.name}-note`}
                  className={`mt-1.5 text-sm ${error ? 'text-out' : 'text-dim'}`}
                >
                  {note}
                </p>
              )}
            </div>
          );
        })}
        {submit.error && !hasFieldErrors && (
          <p role="alert" className="text-out">
            {submit.error.message}
          </p>
        )}
        <Button type="submit" disabled={submit.isPending} className="w-full">
          {title}
        </Button>
      </form>
      <p className="mt-6 text-dim">
        {other.prompt}{' '}
        <Link
          href={other.href}
          className="focus-ring rounded-sm font-semibold text-chalk underline underline-offset-4"
        >
          {other.label}
        </Link>
      </p>
    </main>
  );
}
