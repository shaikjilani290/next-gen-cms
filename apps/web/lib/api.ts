/**
 * Browser API client for the YourCMS dashboard.
 *
 * Auth model: the access token lives in memory only; the refresh token is an
 * HttpOnly cookie scoped to /api/v1/auth (set by the API). Every request sends
 * credentials so the cookie rides along; a 401 triggers exactly one refresh
 * attempt (with rotation) and then the original request is retried.
 */

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4100").replace(/\/+$/, "");
const BASE = `${API_URL}/api/v1`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function isAuthenticated() {
  return accessToken !== null;
}

interface RawResponse {
  status: number;
  json: any;
}

async function parse(response: Response): Promise<RawResponse> {
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
}

function toApiError(status: number, json: any): ApiError {
  const error = json?.error ?? json ?? {};
  return new ApiError(status, error.code ?? "ERROR", error.message ?? `Request failed (${status})`, error.details);
}

async function refresh(): Promise<boolean> {
  // Coalesce concurrent refreshes into one rotation.
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const response = await fetch(`${BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        const { status, json } = await parse(response);
        if (status === 200 && json?.accessToken) {
          accessToken = json.accessToken;
          return true;
        }
        accessToken = null;
        return false;
      } catch {
        accessToken = null;
        return false;
      } finally {
        // Allow the next 401 to try again after this rotation settles.
        setTimeout(() => {
          refreshing = null;
        }, 0);
      }
    })();
  }
  return refreshing;
}

/** Restore a session from the refresh cookie on first load. Returns true when logged in. */
export async function bootstrapSession(): Promise<boolean> {
  return refresh();
}

interface RequestInitExtra extends RequestInit {
  /** Skip the automatic refresh-and-retry on 401 (used by the refresh call itself). */
  noRetry?: boolean;
}

async function request(method: string, path: string, body?: unknown, extra: RequestInitExtra = {}): Promise<any> {
  const { noRetry, ...init } = extra;
  const headers = new Headers(init.headers);
  if (body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });

  const { status, json } = await parse(response);

  if (status === 401 && !noRetry && accessToken !== undefined) {
    const refreshed = await refresh();
    if (refreshed) return request(method, path, body, { ...extra, noRetry: true });
  }

  if (status >= 400) throw toApiError(status, json);
  return status === 204 ? null : json;
}

export const api = {
  get: (path: string) => request("GET", path),
  post: (path: string, body?: unknown) => request("POST", path, body),
  patch: (path: string, body?: unknown) => request("PATCH", path, body),
  put: (path: string, body?: unknown) => request("PUT", path, body),
  del: (path: string) => request("DELETE", path),
  upload: (path: string, form: FormData) => request("POST", path, form),
};

export { API_URL, BASE };