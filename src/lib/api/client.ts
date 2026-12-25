/**
 * The one HTTP client the panel uses to reach the SkyNotify API.
 */
import { ApiError, apiErrorFromResponse, networkError } from "./errors";

export { ApiError } from "./errors";

/** What the client needs from the Auth.js session. */
export type ClientSession = {
  accessToken?: string | null;
  /** Set when the server could not refresh the access token any more. */
  error?: string | null;
};

export type ApiClientOptions = {
  /** The API base, e.g. `https://api.yildizskylab.com/api/skynotify/v1`. */
  baseUrl: string;
  /** Reads the current session; called for every request. */
  getSession: () => Promise<ClientSession | null>;
  fetch?: typeof globalThis.fetch;
};

type QueryValue = string | number | boolean | null | undefined;

export type RequestOptions = {
  /** Appended to the path; `undefined` and `null` values are left out. */
  query?: Record<string, QueryValue>;
  /** Sent beside the client's own, such as `Idempotency-Key`. */
  headers?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * One page of a list route (`_start`/`_end`): its rows, and the size of the
 * whole list from `X-Total-Count` — `null` when the answer did not carry one
 * (a proxy that does not expose the header hides it from the browser).
 */
export type ApiPage<T> = { items: T[]; total: number | null };

/** A file the API gave whole, and the name it gave it (`Content-Disposition`); null when it named none. */
export type ApiFile = Readonly<{ blob: Blob; name: string | null }>;

/**
 * Every method resolves to the parsed JSON body, or to `undefined` when the
 * answer has no body (204 on archive, restore and recipient removal) — pass
 * `void` as the type for those.
 */
export type ApiClient = {
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  /** GETs a list route and keeps its `X-Total-Count`. */
  getPage<T>(path: string, options?: RequestOptions): Promise<ApiPage<T>>;
  post<T = void>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  /** POSTs and keeps the answer's status beside its body: for a route whose 200 and 201 mean different things. */
  postForStatus<T>(path: string, body?: unknown, options?: RequestOptions): Promise<{ status: number; data: T }>;
  put<T = void>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T = void>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T = void>(path: string, options?: RequestOptions): Promise<T>;
  /** GETs a CSV file. One whose connection breaks halfway is an error, never a short file. */
  download(path: string, options?: RequestOptions): Promise<ApiFile>;
  /**
   * Calls `listener` whenever a request finds the session over: the API
   * answered 401, or the session could not be refreshed. Returns the
   * unsubscribe function.
   */
  onSessionEnded(listener: () => void): () => void;
};

function withQuery(url: string, query: RequestOptions["query"]): string {
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}

/** The file name in a `Content-Disposition`, `filename*` (UTF-8) before `filename`; null for none. */
function fileName(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // Not written as RFC 5987 has it: the plain name says it.
    }
  }
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;"]+))/i.exec(header);
  return (plain?.[1] ?? plain?.[2])?.trim() || null;
}

function totalCount(header: string | null): number | null {
  return header !== null && /^\d+$/.test(header.trim()) ? Number(header) : null;
}

export function createApiClient({
  baseUrl,
  getSession,
  fetch = globalThis.fetch,
}: ApiClientOptions): ApiClient {
  // Every session read may make the server refresh the access token. Requests
  // that start together share one read, so a page's burst of requests costs
  // one read and at most one refresh; the next request after it settles reads
  // again. (The server also shares a refresh between reads that race each
  // other, for the case where the realm revokes a used refresh token — see
  // RefreshStore in src/lib/auth/session-token.ts.)
  let inflightSession: Promise<ClientSession | null> | null = null;
  function sharedSession(): Promise<ClientSession | null> {
    inflightSession ??= getSession().finally(() => {
      inflightSession = null;
    });
    return inflightSession;
  }

  const sessionEndedListeners = new Set<() => void>();
  function announceSessionEnded(): void {
    for (const listener of [...sessionEndedListeners]) listener();
  }

  /** Sends a request and gives its answer as it came: a refusal too. */
  async function exchange(
    method: Method,
    path: string,
    body: unknown,
    options: RequestOptions,
    accept: string,
  ): Promise<Response> {
    const current = await sharedSession();
    // No session (signed out in another tab, or the session read failed), or
    // one the server could no longer refresh: every API route needs a bearer,
    // so sending the request would only earn a 401 after the operator filled
    // in a form. Say the session ended instead.
    if (!current?.accessToken || current.error) {
      announceSessionEnded();
      throw new ApiError(401, "session.ended");
    }

    const headers = new Headers({ ...options.headers, Accept: accept });
    headers.set("Authorization", `Bearer ${current.accessToken}`);
    if (body !== undefined) headers.set("Content-Type", "application/json");

    try {
      return await fetch(withQuery(`${baseUrl}${path}`, options.query), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: options.signal,
      });
    } catch (cause) {
      if (options.signal?.aborted) throw cause;
      throw networkError(cause);
    }
  }

  /** What a refusal says, as an error; the session's end is announced. */
  function refusal(response: Response, text: string): ApiError {
    if (response.status === 401) announceSessionEnded();
    return apiErrorFromResponse(response.status, text);
  }

  async function send<T>(
    method: Method,
    path: string,
    body: unknown,
    options: RequestOptions = {},
  ): Promise<{ data: T; headers: Headers; status: number }> {
    const response = await exchange(method, path, body, options, "application/json");
    // A 204 cannot carry a body, and an archive or restore answers with one.
    // Reading the text first means an empty answer is a success, not a
    // JSON parse error reported to the operator as a failed action.
    const text = await response.text();
    if (!response.ok) throw refusal(response, text);
    const { headers: answered, status } = response;
    if (text === "") return { data: undefined as T, headers: answered, status };
    try {
      return { data: JSON.parse(text) as T, headers: answered, status };
    } catch {
      throw new ApiError(response.status, "response.not_json");
    }
  }

  async function request<T>(
    method: Method,
    path: string,
    body: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return (await send<T>(method, path, body, options)).data;
  }

  return {
    get: (path, options) => request("GET", path, undefined, options),
    async getPage<T>(path: string, options?: RequestOptions): Promise<ApiPage<T>> {
      const { data, headers } = await send<T[] | null | undefined>("GET", path, undefined, options);
      // skynotify-backend encodes a list with no rows as null.
      return { items: data ?? [], total: totalCount(headers.get("X-Total-Count")) };
    },
    post: (path, body, options) => request("POST", path, body, options),
    async postForStatus<T>(path: string, body?: unknown, options?: RequestOptions) {
      const { data, status } = await send<T>("POST", path, body, options);
      return { status, data };
    },
    put: (path, body, options) => request("PUT", path, body, options),
    patch: (path, body, options) => request("PATCH", path, body, options),
    delete: (path, options) => request("DELETE", path, undefined, options),
    async download(path, options = {}) {
      // A refusal comes as JSON.
      const response = await exchange("GET", path, undefined, options, "text/csv, application/json;q=0.9");
      if (!response.ok) throw refusal(response, await response.text());
      let blob: Blob;
      try {
        // Read to its end before any of it is kept: the API cuts the connection when a later page cannot be read.
        blob = await response.blob();
      } catch (cause) {
        if (options.signal?.aborted) throw cause;
        throw new ApiError(0, "download.interrupted");
      }
      return { blob, name: fileName(response.headers.get("Content-Disposition")) };
    },
    onSessionEnded(listener) {
      sessionEndedListeners.add(listener);
      return () => {
        sessionEndedListeners.delete(listener);
      };
    },
  };
}
