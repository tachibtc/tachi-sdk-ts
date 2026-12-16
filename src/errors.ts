/**
 * The daemon answered with a non-2xx status. `body` holds the daemon's own
 * explanation (truncated), so callers can branch on `status` instead of
 * matching message text. The message keeps the format of earlier releases.
 */
export class TachiHttpError extends Error {
  override readonly name = "TachiHttpError";

  constructor(
    message: string,
    /** "GET" or "POST". */
    readonly method: string,
    /** Request path, e.g. "/tachi_evmReceipt". */
    readonly path: string,
    readonly status: number,
    readonly statusText: string,
    /** Response body, trimmed and truncated; "" if it could not be read. */
    readonly body: string,
  ) {
    super(message);
  }

  /** 429 (busy) and 5xx: the same request may succeed later. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

/**
 * The request never got an HTTP response: it timed out, or the connection
 * failed. Safe to retry for reads; for a broadcast, check whether the tx
 * landed (by its hash) before sending it again. The original error is `cause`.
 */
export class TachiRequestError extends Error {
  override readonly name = "TachiRequestError";

  constructor(
    message: string,
    readonly method: string,
    readonly path: string,
    /** True when `timeoutMs` elapsed or the request was aborted. */
    readonly timedOut: boolean,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
