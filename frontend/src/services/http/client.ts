import type { Page, Session } from "../../types/api";
import { ApiError } from "./errors";

// The access token lives only in memory. The refresh token is an httpOnly cookie the
// browser sends to /api/v1/auth automatically; page scripts never see it.
let accessToken: string | null = null;
let sessionEndedListener: (() => void) | null = null;
let sessionRefreshedListener: ((session: Session) => void) | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

// Called after every successful refresh. The refresh cookie is shared by all tabs, so the session
// may now belong to someone who signed in from another tab — the UI must follow it.
export const onSessionRefreshed = (listener: (session: Session) => void) => {
  sessionRefreshedListener = listener;
};

// Called when the session can no longer be refreshed (expired, revoked, user deactivated).
export const onSessionEnded = (listener: () => void) => {
  sessionEndedListener = listener;
};

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Query;
}

const buildUrl = (path: string, query?: Query) => {
  const url = `/api/v1${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
};

const toApiError = async (response: Response) => {
  const body = await response.json().catch(() => null);
  const error = body?.error;
  return new ApiError(
    response.status,
    error?.code ?? "HTTP_" + response.status,
    error?.message ?? response.statusText,
    error?.details ?? [],
  );
};

// Only one refresh at a time: refresh tokens rotate on every use, and the server treats a
// second use of the same token as theft and ends the session.
let refreshInFlight: Promise<Session | null> | null = null;

export const refreshSession = (): Promise<Session | null> => {
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(buildUrl("/auth/refresh"), { method: "POST", credentials: "same-origin" });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const session = (await response.json()).data as Session;
      accessToken = session.accessToken;
      sessionRefreshedListener?.(session);
      return session;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
};

const send = (path: string, options: RequestOptions) =>
  fetch(buildUrl(path, options.query), {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers: {
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

// Sends a request; on an expired access token, refreshes once and retries.
const request = async (path: string, options: RequestOptions = {}) => {
  let response = await send(path, options);

  if (response.status === 401 && accessToken) {
    const error = await toApiError(response.clone());
    if (error.code === "TOKEN_EXPIRED") {
      const session = await refreshSession();
      if (!session) {
        sessionEndedListener?.();
        throw error;
      }
      response = await send(path, options);
    } else if (error.code === "SESSION_INVALID") {
      accessToken = null;
      sessionEndedListener?.();
    }
  }

  if (!response.ok) throw await toApiError(response);
  return response;
};

const json = async (response: Response) => (response.status === 204 ? undefined : response.json());

export const api = {
  // Returns the `data` field of the response.
  get: async <T>(path: string, query?: Query): Promise<T> => (await json(await request(path, { query }))).data,
  getPage: async <T>(path: string, query?: Query): Promise<Page<T>> => json(await request(path, { query })),
  post: async <T>(path: string, body?: unknown): Promise<T> =>
    (await json(await request(path, { method: "POST", body })))?.data,
  put: async <T>(path: string, body: unknown): Promise<T> =>
    (await json(await request(path, { method: "PUT", body })))?.data,
  patch: async <T>(path: string, body: unknown): Promise<T> =>
    (await json(await request(path, { method: "PATCH", body })))?.data,
  delete: async <T = void>(path: string): Promise<T> => (await json(await request(path, { method: "DELETE" })))?.data,
};
