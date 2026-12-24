import type {
  AuthResponse,
  BallsResponse,
  ErrorResponse,
  LeaderboardEntry,
  MatchDetailResponse,
  MatchSummary,
  PublicUser,
} from '@krikbuzz/shared';

export class ApiError extends Error {
  constructor(
    /** 0 when the API could not be reached. */
    readonly status: number,
    message: string,
    /** Messages by field name, for validation errors. */
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function toApiError(status: number, body: Partial<ErrorResponse> | null): ApiError {
  const error = body?.error;
  if (!error) return new ApiError(status, 'The server sent an unexpected answer. Try again.');
  const fields =
    error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)
      ? Object.fromEntries(
          (error.details as { field: string; message: string }[]).map((d) => [d.field, d.message]),
        )
      : {};
  return new ApiError(status, error.message, fields);
}

export function createApi(baseUrl: string) {
  async function request<T>(
    path: string,
    options: { body?: unknown; token?: string; signal?: AbortSignal | undefined } = {},
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api${path}`, {
        method: options.body === undefined ? 'GET' : 'POST',
        headers: {
          ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
          ...(options.token && { Authorization: `Bearer ${options.token}` }),
        },
        ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
        ...(options.signal && { signal: options.signal }),
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ApiError(0, 'The server could not be reached. Check your connection.');
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw toApiError(response.status, body as Partial<ErrorResponse> | null);
    return body as T;
  }

  const match = (id: string) => `/matches/${encodeURIComponent(id)}`;

  return {
    socketUrl: baseUrl.replace(/^http/, 'ws'),
    signup: (body: { email: string; password: string; name: string }) =>
      request<AuthResponse>('/auth/signup', { body }),
    login: (body: { email: string; password: string }) =>
      request<AuthResponse>('/auth/login', { body }),
    me: (token: string, signal?: AbortSignal) =>
      request<{ user: PublicUser }>('/users/me', { token, signal }).then(({ user }) => user),
    matches: (signal?: AbortSignal) =>
      request<{ matches: MatchSummary[] }>('/matches', { signal }).then(({ matches }) => matches),
    match: (id: string, signal?: AbortSignal) =>
      request<MatchDetailResponse>(match(id), { signal }),
    balls: (id: string, since: number, limit: number) =>
      request<BallsResponse>(`${match(id)}/balls?since=${since}&limit=${limit}`),
    leaderboard: (id: string, signal?: AbortSignal) =>
      request<{ leaderboard: LeaderboardEntry[] }>(`${match(id)}/leaderboard`, { signal }).then(
        ({ leaderboard }) => leaderboard,
      ),
  };
}

export type Api = ReturnType<typeof createApi>;
