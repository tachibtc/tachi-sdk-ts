import type {
  HealthResponse,
  ValidatorInfo,
  ValidatorsResponse,
  ValidatorCountResponse,
  LiveValidatorsResponse,
  ReadyResponse,
  CometRPCResponse,
  BroadcastTxRequest,
  TxHexRequest,
  BitcoinRPCRequest,
  BitcoinRPCResponse,
  QueryParams,
  VTXOResponse,
  ListVTXOsResponse,
  AddressVTXOsResponse,
  LockedVTXOsResponse,
  ListVaultsResponse,
  PageParams,
  AddressResponse,
  BalanceResponse,
  AddressTransactionsResponse,
  GetTransactionResponse,
  GetRawTransactionResponse,
  ListTransactionsResponse,
  MempoolResponse,
  MempoolByAddressResponse,
  TxDecodeResponse,
  TxValidateResponse,
  FeeEstimateResponse,
  BlockResponse,
  ListBlocksResponse,
  GetBlockHashResponse,
  GetBlockHeaderResponse,
  GetEpochResponse,
  ListEpochsResponse,
  StatsResponse,
  SupplyResponse,
  SearchResponse,
  NodeInfoResponse,
  WatchtowerStatus,
  RefundTx,
  SignTransactionResponse,
  WatchFilters,
  TachiEvent,
  EVMCallRequest,
  EVMCallResult,
  EVMCodeResponse,
  EVMReceipt,
  EVMPubkeyResponse,
  EVMAccountResponse,
  EVMStorageResponse,
  EVMLogsFilter,
  EVMLogItem,
  EVMLogsResponse,
  TxStatusResponse,
  WithdrawResponse,
  DepositStatusResponse,
  VaultResponse,
  VaultExitsResponse,
  ProofVerifyResponse,
  SettlementInfoResponse,
  TransferTx,
  TransferCosignResponse,
  PaymentRequest,
  ListPaymentRequestsResponse,
} from "./types";
import { evmTxHash, evmTxHex, type EVMTx } from "./evm";
import { TachiHttpError, TachiRequestError } from "./errors";

/** Cap on how much of a daemon error body is quoted back in a thrown Error. */
const ERROR_BODY_MAX_CHARS = 500;

/** The daemon's cap on one /tachi_evmLogs height range. */
const EVM_LOGS_MAX_RANGE = 2_000;

/** What /tachi_evmReceipt answers (HTTP 400) until the tx is in a block. */
const EVM_NO_RECEIPT = "no evm receipt for tx";

/** Resolves after `ms`, or rejects with the signal's reason once it aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Is this hostname a genuine loopback address?
 *
 * Deliberately strict: a prefix test like `/^127\./` also matches DNS names
 * such as `127.evil.com` or `127.0.0.1.attacker.com`, which resolve to
 * whatever the owner points them at. Treating those as loopback would let an
 * attacker who can influence `baseUrl` — via an env var, a config file, or a
 * user-supplied custom-RPC field — disable the HTTPS requirement for API keys.
 *
 * `URL` normalizes shorthand and octal forms (`127.1`, `0177.0.0.1`) to
 * dotted-quad and IPv6 loopback to `[::1]` before we see them, so matching a
 * full dotted-quad plus the two literals is sufficient.
 */
function isLoopbackHost(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "::1" || hostname === "[::1]") return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!m) return false;
  const octets = m.slice(1, 5).map(Number);
  return octets.every((o) => o <= 255) && octets[0] === 127;
}

/** Turn optional cursor-pagination options into query-string entries. */
function cursorQuery(options?: { beforeHeight?: number; pageSize?: number }): Record<string, string> {
  const qs: Record<string, string> = {};
  if (options?.beforeHeight !== undefined) qs.before_height = String(options.beforeHeight);
  if (options?.pageSize !== undefined) qs.page_size = String(options.pageSize);
  return qs;
}

/**
 * Validate a height-or-hash selector.
 *
 * The daemon 400s on a selectorless request; failing here keeps the error at
 * the call site instead of a round-trip later.
 */
function blockSelector(
  selector: { height?: number; hash?: string },
  method: string,
): Record<string, string> {
  if (selector.height === undefined && !selector.hash) {
    throw new Error(`${method} requires either a height or a hash`);
  }
  const qs: Record<string, string> = {};
  if (selector.height !== undefined) qs.height = String(selector.height);
  if (selector.hash) qs.hash = selector.hash;
  return qs;
}

/** Turn optional pagination options into query-string entries. */
function pageQuery(params?: PageParams): Record<string, string> {
  const qs: Record<string, string> = {};
  if (params?.page !== undefined) qs.page = String(params.page);
  if (params?.page_size !== undefined) qs.page_size = String(params.page_size);
  return qs;
}

export interface TachiClientOptions {
  /** Base URL of the Tachi daemon RPC (e.g. "https://rpc-regtest.tachibtc.com" or "https://rpc-signet.tachibtc.com"). */
  baseUrl: string;
  /** Optional custom fetch implementation (defaults to global fetch). */
  fetch?: typeof globalThis.fetch;
  /** Request timeout in milliseconds (default: 30000). Set to 0 to disable. */
  timeoutMs?: number;
  /**
   * Maximum accepted response body size in bytes (default: 64 MiB).
   * Set to 0 to disable the check.
   */
  maxResponseBytes?: number;
}

/**
 * TypeScript client for the Tachi BTC daemon RPC.
 *
 * @example
 * ```ts
 * import { TachiClient } from "@tachibtc/tachi-sdk-ts";
 *
 * const client = new TachiClient({ baseUrl: "https://rpc-regtest.tachibtc.com" }); // or "https://rpc-signet.tachibtc.com"
 * const health = await client.getHealth();
 * console.log(health.status);
 * ```
 */
export class TachiClient {
  private readonly baseUrl: string;
  private readonly fetch: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;

  constructor(options: TachiClientOptions) {
    const parsed = new URL(options.baseUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error(`Invalid baseUrl protocol: ${parsed.protocol} (only http/https allowed)`);
    }
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxResponseBytes = options.maxResponseBytes ?? 64 * 1024 * 1024;
  }

  private get signal(): AbortSignal | undefined {
    return this.timeoutMs > 0 ? AbortSignal.timeout(this.timeoutMs) : undefined;
  }

  /**
   * Guard against sending credentials in cleartext.
   *
   * Called before any request that carries an API key. Plain http is fine for
   * a loopback daemon during local development, but sending the key
   * unencrypted to a remote host would expose the vault reconstruction
   * parameters it unlocks to anyone on the network path.
   */
  private assertSecureForAuth(): void {
    const { protocol, hostname } = new URL(this.baseUrl);
    if (protocol !== "https:" && !isLoopbackHost(hostname)) {
      throw new Error(
        `Refusing to send an API key over ${protocol}// to non-loopback host ${hostname}; use https.`,
      );
    }
  }

  /**
   * Parse a JSON response, refusing bodies larger than `maxResponseBytes`.
   *
   * A misbehaving or compromised daemon could otherwise return an unbounded
   * body — e.g. a list endpoint ignoring pagination — and exhaust memory in
   * the calling process. `Content-Length` is only a hint, so the streamed
   * bytes are counted as they arrive.
   */
  private async parseJson<T>(res: Response, label: string): Promise<T> {
    const max = this.maxResponseBytes;
    if (max <= 0) return res.json() as Promise<T>;

    const declared = Number(res.headers?.get?.("content-length"));
    if (Number.isFinite(declared) && declared > max) {
      throw new Error(`${label} response too large: ${declared} bytes exceeds limit of ${max}`);
    }

    // A mocked/streamless Response won't expose a body reader; fall back to json().
    const reader = res.body?.getReader?.();
    if (!reader) return res.json() as Promise<T>;

    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new Error(`${label} response too large: exceeds limit of ${max} bytes`);
      }
      chunks.push(value);
    }

    const buf = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      buf.set(c, offset);
      offset += c.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(buf)) as T;
  }

  /**
   * Perform the fetch, tagging transport failures with the endpoint involved.
   *
   * A bare `TimeoutError` says nothing about which of the client's calls
   * stalled, which is painful to debug in a process making many requests. The
   * original error is preserved as `cause`.
   */
  private async request(url: string, init: RequestInit, method: string, path: string): Promise<Response> {
    const label = `${method} ${path}`;
    try {
      return await this.fetch(url, init);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const name = err instanceof Error ? err.name : "Error";
      const timedOut = name === "TimeoutError" || name === "AbortError";
      const what = timedOut ? `timed out after ${this.timeoutMs}ms` : `request failed: ${reason}`;
      throw new TachiRequestError(`${label} ${what} (${new URL(this.baseUrl).host})`, method, path, timedOut, {
        cause: err,
      });
    }
  }

  /**
   * Build the error for a non-2xx response, including the daemon's own message.
   *
   * The daemon explains validation failures in the response body — e.g. why an
   * address isn't taproot — and that text is far more useful than the bare
   * status line. The body is truncated so a huge error page can't blow up the
   * message, and any failure to read it is swallowed: we must not mask the
   * original HTTP error with a decoding error.
   */
  private async httpError(res: Response, method: string, path: string): Promise<TachiHttpError> {
    let detail = "";
    try {
      const text = await res.text();
      detail = text.trim().slice(0, ERROR_BODY_MAX_CHARS);
      if (text.trim().length > ERROR_BODY_MAX_CHARS) detail += "…";
    } catch {
      // Body unreadable or already consumed — fall back to the status line.
    }
    const base = `${method} ${path} failed: ${res.status} ${res.statusText}`;
    const message = detail ? `${base} — ${detail}` : base;
    return new TachiHttpError(message, method, path, res.status, res.statusText, detail);
  }

  private async get<T>(
    path: string,
    params?: Record<string, string>,
    headers?: Record<string, string>,
  ): Promise<T> {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined) url.searchParams.set(k, v);
      }
    }
    const res = await this.request(url.toString(), { signal: this.signal, headers }, "GET", path);
    if (!res.ok) throw await this.httpError(res, "GET", path);
    return this.parseJson<T>(res, `GET ${path}`);
  }

  private async post<T>(path: string, body?: unknown): Promise<T> {
    const res = await this.request(
      new URL(path, this.baseUrl).toString(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: this.signal,
      },
      "POST",
      path,
    );
    if (!res.ok) throw await this.httpError(res, "POST", path);
    return this.parseJson<T>(res, `POST ${path}`);
  }

  // ── Health & Status ──────────────────────────────────────────────

  /** Liveness probe returning daemon status and validator count. */
  async getHealth(): Promise<HealthResponse> {
    return this.get("/health");
  }

  /** Node info, sync status, and latest block height (via CometBFT). */
  async getStatus(): Promise<CometRPCResponse> {
    return this.get("/tachi_status");
  }

  // ── Peer Info ────────────────────────────────────────────────────

  /** PeerID, public key, and network addresses of this node. */
  async getPeerInfo(): Promise<ValidatorInfo> {
    return this.get("/tachi_peerInfo");
  }

  // ── Validators ───────────────────────────────────────────────────

  /** All validators from bootstrap registry merged with KDHT-discovered validators. */
  async getValidators(): Promise<ValidatorsResponse> {
    return this.get("/tachi_validators");
  }

  /**
   * Number of validators in the bootstrap registry.
   *
   * Registry-only — this counts fewer validators than the live network has.
   * Use `getValidators().count` for the merged registry + KDHT-discovered view.
   */
  async getValidatorCount(): Promise<ValidatorCountResponse> {
    return this.get("/tachi_validators/count");
  }

  /** Validators whose peers are currently connected via the overlay network. */
  async getLiveValidators(): Promise<LiveValidatorsResponse> {
    return this.get("/tachi_validators/live");
  }

  /**
   * Long-polls until the expected number of validators have registered
   * or a 60-second timeout expires.
   *
   * @param expected - Number of expected validators (default: 2).
   */
  async waitForValidatorsReady(expected?: number): Promise<ReadyResponse> {
    const params: Record<string, string> = {};
    if (expected !== undefined) params.expected = String(expected);
    return this.get("/tachi_validators/ready", params);
  }

  // ── Network ──────────────────────────────────────────────────────

  /** Listening addresses, connected peer count, and per-peer connection info (via CometBFT). */
  async getNetInfo(): Promise<CometRPCResponse> {
    return this.get("/tachi_netInfo");
  }

  // ── VTXOs ────────────────────────────────────────────────────────

  /**
   * Look up a single VTXO by its 32-byte hex ID.
   *
   * @param id - VTXO ID hex (64 characters).
   */
  async getVtxo(id: string): Promise<VTXOResponse> {
    return this.get("/tachi_vtxo", { id });
  }

  /**
   * List all VTXOs (unspent and spent), sorted by height descending.
   *
   * @param params.page - 1-based page number (default 1).
   * @param params.page_size - Entries per page (default 50, max 100).
   */
  async listVtxos(params?: PageParams): Promise<ListVTXOsResponse> {
    return this.get("/tachi_listVtxos", pageQuery(params));
  }

  /**
   * VTXOs owned by an address or public key. Unspent only by default.
   *
   * @param address - Taproot address (bc1p/tb1p/bcrt1p) or public key hex (32 or 33 bytes).
   * @param includeSpent - Include spent VTXOs (default false).
   */
  async getAddressVtxos(address: string, includeSpent = false): Promise<AddressVTXOsResponse> {
    const params: Record<string, string> = { address };
    if (includeSpent) params.include_spent = "true";
    return this.get("/tachi_addressVtxos", params);
  }

  /**
   * All VTXOs locked to a given vault.
   *
   * @param vault - Vault address (bech32m or hex).
   */
  async getLockedVtxos(vault: string): Promise<LockedVTXOsResponse> {
    return this.get("/tachi_vtxoLocked", { vault });
  }

  // ── Vaults ───────────────────────────────────────────────────────

  /**
   * List vaults owned by a user.
   *
   * The vault reconstruction parameters (`csv_delay`, `threshold`,
   * `quorum_keyset`, `user_key`) are redacted from the response unless
   * `apiKey` is supplied and the daemon recognises it.
   *
   * @param user - Taproot address (bc1p/tb1p/bcrt1p) or public key hex (32 or 33 bytes).
   * @param options.page - 1-based page number (default 1).
   * @param options.page_size - Entries per page (default 50, max 100).
   * @param options.apiKey - Sent as `X-Api-Key` to unlock reconstruction params.
   *   Requires an https `baseUrl` unless the daemon is on loopback.
   * @throws If `apiKey` is set and `baseUrl` is plain http to a non-loopback host.
   */
  async listVaults(
    user: string,
    options?: PageParams & { apiKey?: string },
  ): Promise<ListVaultsResponse> {
    return this.get("/tachi_listVaults", { user, ...pageQuery(options) }, this.authHeaders(options?.apiKey));
  }

  /** Send `apiKey` as `X-Api-Key`, refusing cleartext to a remote host. */
  private authHeaders(apiKey?: string): Record<string, string> | undefined {
    if (!apiKey) return undefined;
    this.assertSecureForAuth();
    return { "X-Api-Key": apiKey };
  }

  /**
   * One vault by id, plus the VTXOs currently locked to it. Reconstruction
   * params are redacted unless `apiKey` is a master or vault-scoped key.
   *
   * Note: `funding_txid` is in internal byte order; pass
   * `funding_txid_display` to {@link getDepositStatus}.
   *
   * @param vaultId - 64-char hex vault id.
   */
  async getVault(vaultId: string, options?: { apiKey?: string }): Promise<VaultResponse> {
    return this.get("/tachi_vault", { vault_id: vaultId }, this.authHeaders(options?.apiKey));
  }

  /**
   * Which exits (cooperative / unilateral) a vault can take now, with fee
   * estimates. Requires a master or vault-scoped API key.
   *
   * @throws If `baseUrl` is plain http to a non-loopback host.
   */
  async getVaultExits(vaultId: string, apiKey: string): Promise<VaultExitsResponse> {
    return this.get("/tachi_vaultExits", { vault_id: vaultId }, this.authHeaders(apiKey));
  }

  // ── Transactions ─────────────────────────────────────────────────

  /**
   * Broadcast a hex-encoded transaction asynchronously.
   * Returns immediately without waiting for CheckTx.
   *
   * **A resolved promise does not mean the transaction was accepted.** This
   * returns before CheckTx runs at all. Check `result.code === 0` and read
   * `result.log`; a rejection only signals an HTTP-level failure.
   */
  async broadcastTxAsync(tx: string): Promise<CometRPCResponse> {
    return this.post("/tachi_txBroadcastAsync", { tx } satisfies BroadcastTxRequest);
  }

  /**
   * Broadcast a hex-encoded transaction synchronously.
   * Waits for CheckTx to complete before responding.
   *
   * **A resolved promise does not mean the transaction was accepted.** A
   * CheckTx failure comes back as HTTP 200 with a non-zero `result.code` and
   * an explanatory `result.log`, so inspect those rather than relying on the
   * promise resolving.
   */
  async broadcastTxSync(tx: string): Promise<CometRPCResponse> {
    return this.post("/tachi_txBroadcastSync", { tx } satisfies BroadcastTxRequest);
  }

  // ── Queries ──────────────────────────────────────────────────────

  /**
   * Forward a query to the CometBFT ABCI application.
   *
   * **A resolved promise does not mean the query succeeded.** CometBFT reports
   * ABCI failures as HTTP 200 with `result.response.code !== 0` and a `log`
   * field (e.g. `"unknown path: /store/key"`), so check those explicitly.
   *
   * @param params.path  - ABCI query path (required).
   * @param params.data  - Hex-encoded query data.
   * @param params.height - Block height to query at.
   */
  async query(params: QueryParams): Promise<CometRPCResponse> {
    const qs: Record<string, string> = { path: params.path };
    if (params.data) qs.data = params.data;
    if (params.height) qs.height = params.height;
    return this.get("/tachi_query", qs);
  }

  // ── Bitcoin RPC Proxy ────────────────────────────────────────────

  /**
   * Forward a JSON-RPC 1.0 request to the underlying bitcoind.
   *
   * **A resolved promise does not mean the call succeeded.** JSON-RPC reports
   * failures in the body, so check that `error` is `null` before trusting
   * `result`.
   *
   * **Security warning:** This proxies any Bitcoin RPC method, including
   * privileged ones (e.g. `sendtoaddress`, `dumpprivkey`, `stop`).
   * Ensure the daemon's RPC is properly access-controlled.
   *
   * @example
   * ```ts
   * const info = await client.bitcoinRPC({ method: "getblockchaininfo" });
   * console.log(info.result);
   * ```
   */
  async bitcoinRPC<T = unknown>(request: BitcoinRPCRequest): Promise<BitcoinRPCResponse<T>> {
    return this.post("/", {
      jsonrpc: request.jsonrpc ?? "1.0",
      method: request.method,
      params: request.params ?? [],
      id: request.id ?? "tachi-sdk",
    });
  }

  // ── Address ──────────────────────────────────────────────────────

  /**
   * Balance, nonce, and VTXO count for an address.
   *
   * @param address - Taproot address (bc1p/tb1p/bcrt1p) or public key hex (32 or 33 bytes).
   */
  async getAddress(address: string): Promise<AddressResponse> {
    return this.get("/tachi_address", { address });
  }

  /** Spendable balance in satoshis for an address. */
  async getBalance(address: string): Promise<BalanceResponse> {
    return this.get("/tachi_balance", { address });
  }

  /**
   * `{address, nonce, next_nonce}` for an address. `nonce` is the next
   * expected nonce: the one its next EVM tx must carry. `next_nonce` is a
   * deprecated alias (one too high on daemons before tachibtc/daemon#162).
   * Only EVM txs are nonce-checked; other tx types sign a nonce the daemon
   * never checks, since spending their VTXOs blocks replays. Deposits spend
   * none: on retry, resend the same signed bytes instead of re-signing.
   */
  async getNonce(address: string): Promise<Record<string, unknown>> {
    return this.get("/tachi_nonce", { address });
  }

  /**
   * Transactions involving an address, newest first.
   *
   * The node indexes the heights where an address appears, so a page returns
   * in milliseconds. For a long history, pass `pageSize` and page backwards
   * with `beforeHeight` using the `next_before_height` cursor from the
   * previous response.
   *
   * @param address - Taproot address or public key hex.
   * @param options.beforeHeight - Return transactions below this height (the cursor).
   * @param options.pageSize - Entries per page.
   * @param options.afterHeight - Exclusive lower height bound.
   * @param options.type - Only this tx type name (e.g. "transfer", "payment_request").
   */
  async getAddressTransactions(
    address: string,
    options?: { beforeHeight?: number; pageSize?: number; afterHeight?: number; type?: string },
  ): Promise<AddressTransactionsResponse> {
    const qs: Record<string, string> = { address, ...cursorQuery(options) };
    if (options?.afterHeight !== undefined) qs.after_height = String(options.afterHeight);
    if (options?.type) qs.type = options.type;
    return this.get("/tachi_addressTransactions", qs);
  }

  // ── Transactions ─────────────────────────────────────────────────

  /**
   * Look up a transaction by hash.
   *
   * @param hash - Transaction hash hex.
   * @param options.hat - Include the Hash-Anchored Timestamp proof.
   * @param options.rip - Include the RIP payload.
   * @param options.vtxoId - Scope the HAT proof to a single VTXO.
   * @param options.originEpoch - Lower epoch bound for proof lookup.
   * @param options.finalEpoch - Upper epoch bound for proof lookup.
   */
  async getTransaction(
    hash: string,
    options?: {
      hat?: boolean;
      rip?: boolean;
      vtxoId?: string;
      originEpoch?: number;
      finalEpoch?: number;
    },
  ): Promise<GetTransactionResponse> {
    const qs: Record<string, string> = { hash };
    if (options?.hat) qs.hat = "true";
    if (options?.rip) qs.rip = "true";
    if (options?.vtxoId) qs.vtxo_id = options.vtxoId;
    if (options?.originEpoch !== undefined) qs.origin_epoch = String(options.originEpoch);
    if (options?.finalEpoch !== undefined) qs.final_epoch = String(options.finalEpoch);
    return this.get("/tachi_tx", qs);
  }

  /** Raw transaction hex by hash. */
  async getRawTransaction(hash: string): Promise<GetRawTransactionResponse> {
    return this.get("/tachi_txRaw", { hash });
  }

  /**
   * Recent transactions across the chain, newest first.
   *
   * Pass `pageSize` and page with the `next_before_height` cursor, as with
   * {@link getAddressTransactions}.
   */
  async listTransactions(options?: {
    beforeHeight?: number;
    pageSize?: number;
  }): Promise<ListTransactionsResponse> {
    return this.get("/tachi_listTransactions", cursorQuery(options));
  }

  /** Transactions currently in the mempool. */
  async getMempool(): Promise<MempoolResponse> {
    return this.get("/tachi_mempool");
  }

  /** Mempool transactions involving a given address. */
  async getMempoolByAddress(address: string): Promise<MempoolByAddressResponse> {
    return this.get("/tachi_mempoolByAddress", { address });
  }

  /**
   * Decode a raw transaction without broadcasting it.
   *
   * @param tx - Hex-encoded transaction (no `0x` prefix).
   */
  async decodeTransaction(tx: string): Promise<TxDecodeResponse> {
    // Note: this endpoint takes `hex`, not the `tx` field the broadcast
    // endpoints use. Verified against the live daemon.
    return this.post("/tachi_txDecode", { hex: tx } satisfies TxHexRequest);
  }

  /**
   * Validate a raw transaction without broadcasting it.
   *
   * **A resolved promise does not mean the transaction is valid** — check the
   * `valid` field. The promise only rejects on an HTTP-level failure.
   *
   * @param tx - Hex-encoded transaction (no `0x` prefix).
   */
  async validateTransaction(tx: string): Promise<TxValidateResponse> {
    return this.post("/tachi_txValidate", { hex: tx } satisfies TxHexRequest);
  }

  /**
   * Recommended, average, and minimum fee in satoshis.
   *
   * @param options.type - Average over txs of this type name only.
   * @param options.gas - Also quote `gas_fee_sat` for this many gas units.
   */
  async getFeeEstimate(options?: { type?: string; gas?: number }): Promise<FeeEstimateResponse> {
    const qs: Record<string, string> = {};
    if (options?.type) qs.type = options.type;
    if (options?.gas !== undefined) qs.gas = String(options.gas);
    return this.get("/tachi_feeEstimate", qs);
  }

  /** Finality of a transaction: not_found → mempool → committed → epoch_closed → l1_anchored (or failed). */
  async getTxStatus(hash: string): Promise<TxStatusResponse> {
    return this.get("/tachi_txStatus", { hash });
  }

  /** L1 payout record of a committed TxWithdraw. Rejects (404) if there is none. */
  async getWithdraw(txHash: string): Promise<WithdrawResponse> {
    return this.get("/tachi_withdraw", { tx_hash: txHash });
  }

  /**
   * Whether an L1 outpoint can be claimed by a TxDeposit.
   *
   * @param txid - L1 txid in display byte order.
   */
  async getDepositStatus(txid: string, vout: number): Promise<DepositStatusResponse> {
    return this.get("/tachi_depositStatus", { txid, vout: String(vout) });
  }

  /**
   * Verify a RIP proof against this node's epoch roots. The root is the
   * node's own record, so cross-check another node for high-value decisions.
   * Resolves with `valid: false` for a bad proof.
   *
   * @param rip - The `rip` object exactly as {@link getTransaction} with `rip: true` returned it.
   */
  async verifyProof(rip: unknown): Promise<ProofVerifyResponse> {
    return this.post("/tachi_proofVerify", { rip });
  }

  /** L1 settlement address, latest anchored epoch, lag, and anchor budget. */
  async getSettlementInfo(): Promise<SettlementInfoResponse> {
    return this.get("/tachi_settlementInfo");
  }

  // ── Payment requests ─────────────────────────────────────────────

  /**
   * A payment request by id (the hash of its payment_request tx). Anyone can
   * pay an open request; check `payer` if it must be a specific payer.
   */
  async getPaymentRequest(id: string): Promise<PaymentRequest> {
    return this.get("/tachi_paymentRequest", { id });
  }

  /**
   * Payment requests opened by a payee, oldest first. `total` is a lower
   * bound when `total_capped` is true.
   *
   * @param params.payee - Pubkey hex or taproot address.
   * @param params.limit - Page size (default 50, max 500).
   * @param params.offset - Requests to skip.
   */
  async listPaymentRequests(params: {
    payee: string;
    limit?: number;
    offset?: number;
  }): Promise<ListPaymentRequestsResponse> {
    const qs: Record<string, string> = { payee: params.payee };
    if (params.limit !== undefined) qs.limit = String(params.limit);
    if (params.offset !== undefined) qs.offset = String(params.offset);
    return this.get("/tachi_listPaymentRequests", qs);
  }

  // ── Blocks ───────────────────────────────────────────────────────

  /** Block at a height, including its transactions. */
  async getBlockByHeight(height: number): Promise<BlockResponse> {
    return this.get("/tachi_block", { height: String(height) });
  }

  /**
   * Block by height or hash, including its transactions.
   *
   * @throws If neither `height` nor `hash` is supplied.
   */
  async getBlock(selector: { height?: number; hash?: string }): Promise<BlockResponse> {
    return this.get("/tachi_getBlock", blockSelector(selector, "getBlock"));
  }

  /** Block hash at a height. */
  async getBlockHash(height: number): Promise<GetBlockHashResponse> {
    return this.get("/tachi_getBlockHash", { height: String(height) });
  }

  /**
   * Block header by height or hash — no transaction bodies.
   *
   * @throws If neither `height` nor `hash` is supplied.
   */
  async getBlockHeader(selector: {
    height?: number;
    hash?: string;
  }): Promise<GetBlockHeaderResponse> {
    return this.get("/tachi_getBlockHeader", blockSelector(selector, "getBlockHeader"));
  }

  /** Paginated block list, newest first. */
  async listBlocks(params?: PageParams): Promise<ListBlocksResponse> {
    return this.get("/tachi_listBlocks", pageQuery(params));
  }

  // ── Epochs ───────────────────────────────────────────────────────

  /**
   * Epoch by id or hash.
   *
   * The daemon requires exactly one of the two — there is no "current epoch"
   * form. Use `getStats().current_epoch` to find the latest id first.
   *
   * @throws If neither or both of `id` and `hash` are supplied.
   */
  async getEpoch(selector: { id?: number; hash?: string }): Promise<GetEpochResponse> {
    const hasId = selector.id !== undefined;
    const hasHash = Boolean(selector.hash);
    if (hasId === hasHash) {
      throw new Error("getEpoch requires exactly one of id or hash");
    }
    const qs: Record<string, string> = {};
    if (hasId) qs.id = String(selector.id);
    if (hasHash) qs.hash = selector.hash as string;
    return this.get("/tachi_epoch", qs);
  }

  /** Paginated epoch list, newest first. */
  async listEpochs(params?: PageParams): Promise<ListEpochsResponse> {
    return this.get("/tachi_listEpochs", pageQuery(params));
  }

  // ── Dashboard & stats ────────────────────────────────────────────

  /** Chain-wide counters: height, epoch, supply, accounts, transactions. */
  async getStats(): Promise<StatsResponse> {
    return this.get("/tachi_stats");
  }

  /** Total supply in satoshis and the VTXO count backing it. */
  async getSupply(): Promise<SupplyResponse> {
    return this.get("/tachi_supply");
  }

  /**
   * Resolve a free-form query to a block, transaction, address, or VTXO.
   *
   * Narrow on the returned `type` before using `result`.
   *
   * @param q - A height, hash, address, or VTXO id.
   */
  async search(q: string): Promise<SearchResponse> {
    return this.get("/tachi_search", { q });
  }

  /** Node identity, version, sync status, and peer count. */
  async getNodeInfo(): Promise<NodeInfoResponse> {
    return this.get("/tachi_nodeInfo");
  }

  /** Full CometBFT consensus state dump. */
  async getConsensusState(): Promise<CometRPCResponse> {
    return this.get("/tachi_consensusState");
  }

  /** Validator voting power distribution (via CometBFT). */
  async getValidatorsPower(): Promise<CometRPCResponse> {
    return this.get("/tachi_validatorsPower");
  }

  // ── EVM ──────────────────────────────────────────────────────────

  /**
   * Read-only EVM call against committed state, like `eth_call`. Nothing is
   * committed. Omit `to` to simulate deploying `data` and read its gas use,
   * which is how to size `gasLimit` for a deploy (add some headroom: gas
   * refunds can make `gas_used` lower than the limit execution needed).
   *
   * A failed call resolves with `status` 0; the promise only rejects on an
   * HTTP-level failure or a malformed request.
   */
  async evmCall(request: EVMCallRequest): Promise<EVMCallResult> {
    return this.post("/tachi_evmCall", request);
  }

  /** Runtime bytecode at an EVM address ("0x" if there is no contract). */
  async getEvmCode(address: string): Promise<EVMCodeResponse> {
    return this.get("/tachi_evmCode", { address });
  }

  /**
   * Receipt of a TxDeploy or TxCall by transaction hash (see `evmTxHash`).
   * Until the tx is in a block (about one block, ~5s, after a zero-code
   * broadcast) this rejects with a `TachiHttpError` of status 400 and body
   * "no evm receipt for tx"; `waitForEvmReceipt` polls through that.
   */
  async getEvmReceipt(hash: string): Promise<EVMReceipt> {
    return this.get("/tachi_evmReceipt", { hash });
  }

  /**
   * Poll `getEvmReceipt` until the tx is in a block. Takes the signed tx or
   * its hash. Busy (429), 5xx and transport errors are retried too; any other
   * error rejects at once. Rejects after `timeoutMs` (default 60s) with the
   * last error as `cause`, or with the signal's reason if `signal` aborts.
   *
   * A receipt is returned whatever its `status`: check `status === 1`, since
   * a reverted tx is still applied and still charged.
   */
  async waitForEvmReceipt(
    txOrHash: EVMTx | string,
    options?: { timeoutMs?: number; intervalMs?: number; signal?: AbortSignal },
  ): Promise<EVMReceipt> {
    const hash = typeof txOrHash === "string" ? txOrHash : await evmTxHash(txOrHash);
    const timeoutMs = options?.timeoutMs ?? 60_000;
    const intervalMs = options?.intervalMs ?? 1_000;
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      let lastErr: unknown;
      try {
        return await this.getEvmReceipt(hash);
      } catch (err) {
        const pending =
          err instanceof TachiHttpError && err.status === 400 && err.body.includes(EVM_NO_RECEIPT);
        const transient = err instanceof TachiRequestError || (err instanceof TachiHttpError && err.retryable);
        if (!pending && !transient) throw err;
        lastErr = err;
      }
      if (Date.now() + intervalMs > deadline) {
        throw new Error(`waitForEvmReceipt: no receipt for ${hash} after ${timeoutMs}ms`, { cause: lastErr });
      }
      await sleep(intervalMs, options?.signal);
    }
  }

  /**
   * The pubkey and P2TR address an EVM address derives from. Rejects (404)
   * for addresses the chain has no key for, e.g. contracts.
   */
  async getEvmPubkey(address: string): Promise<EVMPubkeyResponse> {
    return this.get("/tachi_evmPubkey", { address });
  }

  /** Nonce and contract info of an EVM account (0x address, or a pubkey hex). */
  async getEvmAccount(address: string): Promise<EVMAccountResponse> {
    return this.get("/tachi_evmAccount", { address });
  }

  /** One 32-byte storage slot of a contract. */
  async getEvmStorage(address: string, slot: string): Promise<EVMStorageResponse> {
    return this.get("/tachi_evmStorage", { address, slot });
  }

  /**
   * Logs from committed SatVM txs in a height range (at most 2,000 blocks),
   * like `eth_getLogs`. If `truncated`, resume from `scanned_to + 1`.
   */
  async getEvmLogs(filter: EVMLogsFilter): Promise<EVMLogsResponse> {
    const qs: Record<string, string> = { from_height: String(filter.fromHeight) };
    if (filter.toHeight !== undefined) qs.to_height = String(filter.toHeight);
    if (filter.address) qs.address = filter.address;
    for (const k of ["topic0", "topic1", "topic2", "topic3"] as const) {
      const t = filter[k];
      if (t) qs[k] = t;
    }
    return this.get("/tachi_evmLogs", qs);
  }

  /**
   * Every log from `fromHeight` to `toHeight`, however long the range: walks
   * it in 2,000-block windows and resumes truncated scans, one request at a
   * time. A busy node (429) rejects; catch it and resume from the height of
   * the last log you got.
   *
   * @example
   * ```ts
   * const tip = (await client.getStats()).height; // or any known height
   * for await (const log of client.iterEvmLogs({ fromHeight: 1, toHeight: tip, address: token })) {
   *   console.log(log.height, log.topics);
   * }
   * ```
   */
  async *iterEvmLogs(
    filter: EVMLogsFilter & { toHeight: number },
  ): AsyncGenerator<EVMLogItem, void, undefined> {
    let from = filter.fromHeight;
    while (from <= filter.toHeight) {
      const to = Math.min(from + EVM_LOGS_MAX_RANGE - 1, filter.toHeight);
      const res = await this.getEvmLogs({ ...filter, fromHeight: from, toHeight: to });
      yield* res.logs;
      const next = res.truncated ? res.scanned_to + 1 : to + 1;
      if (next <= from) throw new Error(`GET /tachi_evmLogs: scan made no progress at height ${from}`);
      from = next;
    }
  }

  /**
   * The nonce the sender's next EVM transaction must use.
   *
   * This is the `nonce` field of `/tachi_nonce`, not the deprecated
   * `next_nonce`, which daemons before tachibtc/daemon#162 report one too
   * high. It reads committed state, so it still returns N while tx N is
   * pending: to send several txs before the first commits, count up from it
   * locally (the daemon queues up to 64 ahead, but at most 16 txs per sender
   * past the next expected nonce; more get code 9) and keep those reservations,
   * across batches and other signers for the key, until each tx commits.
   * Each tx needs its own unspent VTXOs for gas.
   *
   * @param pubKey - Sender's 32-byte x-only public key, hex.
   */
  async getEvmNonce(pubKey: string): Promise<bigint> {
    const res = await this.getNonce(pubKey);
    const nonce = res.nonce;
    if (typeof nonce !== "number" && typeof nonce !== "string") {
      throw new Error("GET /tachi_nonce: response has no nonce");
    }
    return BigInt(nonce);
  }

  /**
   * Broadcast a signed EVM transaction and wait for CheckTx. Takes the
   * signed tx from `signEVMTx`, or its hex from `evmTxHex`. A zero code
   * means it entered the mempool; read the outcome with `waitForEvmReceipt`.
   * A non-zero code resolves too: check `result.code` and `result.log`.
   */
  async sendEvmTx(tx: EVMTx | string): Promise<CometRPCResponse> {
    if (typeof tx !== "string") return this.broadcastTxSync(evmTxHex(tx));
    const hex = tx.startsWith("0x") || tx.startsWith("0X") ? tx.slice(2) : tx;
    if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
      throw new Error("sendEvmTx: tx is not valid hex");
    }
    return this.broadcastTxSync(hex.toLowerCase());
  }

  // ── Watchtower ───────────────────────────────────────────────────

  /** Watchtower mode, scan progress, and receipt count. */
  async getWatchtowerStatus(): Promise<WatchtowerStatus> {
    return this.get("/tachi_watchtower/status");
  }

  /**
   * Watchtower receipts for observed L1 spends of vault funding outpoints.
   *
   * @param options.vault - Restrict to one vault address.
   * @param options.state - Restrict to one receipt state.
   */
  async getWatchtowerReceipts(options?: {
    vault?: string;
    state?: number;
  }): Promise<Record<string, unknown>> {
    const qs: Record<string, string> = {};
    if (options?.vault) qs.vault = options.vault;
    if (options?.state !== undefined) qs.state = String(options.state);
    return this.get("/tachi_watchtower/receipts", qs);
  }

  // ── Vault refund signing ─────────────────────────────────────────

  /**
   * Ask the daemon's quorum to co-sign a vault refund transaction.
   *
   * @param refund - The refund transaction carrying the user's signature.
   */
  async signTransaction(refund: RefundTx): Promise<SignTransactionResponse> {
    return this.post("/tachi_signTransaction", refund);
  }

  /**
   * Ask the quorum to co-sign a cooperative vault transfer. Same shape as
   * {@link signTransaction}; gated by the `vault_close` feature on signet.
   */
  async signTransfer(transfer: TransferTx): Promise<TransferCosignResponse> {
    return this.post("/tachi_signTransfer", transfer);
  }

  // ── Real-time events ─────────────────────────────────────────────

  /**
   * Subscribe to the daemon's push event stream over WebSocket.
   *
   * Yields events until the caller breaks out of the loop, the connection
   * closes, or `signal` aborts — whichever happens first. Leaving the loop by
   * any means (`break`, `return`, or an exception) closes the socket, so there
   * is no separate teardown call.
   *
   * At least one filter is required; the daemon rejects a filterless
   * connection. Transaction alerts arrive twice — once as `state: "pending"`
   * when CheckTx accepts, then as `state: "committed"` once the block commits.
   *
   * Uses the global `WebSocket`, which Node provides natively from v22 (hence
   * this package's `engines` floor). Pass `options.WebSocket` to supply your
   * own implementation — for a browser bundle, an older runtime, or a test.
   *
   * @example
   * ```ts
   * const ac = new AbortController();
   * setTimeout(() => ac.abort(), 30_000);
   * for await (const ev of client.watch({ blocks: true }, { signal: ac.signal })) {
   *   if (ev.event === "block") console.log(ev.block);
   * }
   * ```
   *
   * Events arriving while the consumer is between iterations are buffered, up
   * to `options.maxQueuedEvents` (default 10,000). Past that the stream fails
   * rather than growing without bound — see the option's docs.
   *
   * @throws If no filter is set, if no WebSocket implementation is available,
   *   or if the consumer falls more than `maxQueuedEvents` behind.
   */
  async *watch(
    filters: WatchFilters,
    options?: {
      signal?: AbortSignal;
      WebSocket?: typeof globalThis.WebSocket;
      /**
       * Maximum events buffered while the consumer is busy (default 10,000).
       * Exceeding it throws, since a consumer that can't keep up is a real
       * problem and silently dropping events would hide it. Set to 0 to
       * disable the bound — only safe if you trust the daemon and know your
       * loop body outpaces event arrival.
       */
      maxQueuedEvents?: number;
    },
  ): AsyncGenerator<TachiEvent, void, undefined> {
    const qs = new URLSearchParams();
    if (filters.address) qs.set("address", filters.address);
    if (filters.vault) qs.set("vault", filters.vault);
    if (filters.vaultId) qs.set("vaultId", filters.vaultId);
    if (filters.blocks) qs.set("blocks", "true");
    if (filters.validators) qs.set("validators", "true");
    if ([...qs.keys()].length === 0) {
      throw new Error(
        "watch() requires at least one filter (address, vault, vaultId, blocks, or validators)",
      );
    }

    const Impl = options?.WebSocket ?? globalThis.WebSocket;
    if (!Impl) {
      throw new Error(
        "No WebSocket implementation available. Node provides one natively from v22; " +
          "on older runtimes pass options.WebSocket.",
      );
    }

    const url = new URL("/tachi_ws", this.baseUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = qs.toString();

    const socket = new Impl(url.toString());
    // Buffer events that arrive while the consumer is between iterations, so a
    // slow loop body drops nothing — but bound it. An unbounded queue would
    // grow without limit whenever the consumer falls behind arrival rate,
    // which needs no malice on a busy chain, and lets a hostile daemon exhaust
    // memory by flooding. Same reasoning as `maxResponseBytes` for HTTP.
    const maxQueued = options?.maxQueuedEvents ?? 10_000;
    const queue: TachiEvent[] = [];
    let notify: (() => void) | undefined;
    let closed = false;
    let failure: Error | undefined;

    const wake = () => {
      notify?.();
      notify = undefined;
    };
    const stop = (err?: Error) => {
      if (err && !failure) failure = err;
      closed = true;
      wake();
    };

    socket.onmessage = (ev: MessageEvent) => {
      if (maxQueued > 0 && queue.length >= maxQueued) {
        // Fail loudly rather than dropping silently: a consumer that can't keep
        // up is a real problem, and silently discarding events would make the
        // resulting gap look like the daemon never sent them.
        stop(
          new Error(
            `watch: event queue exceeded ${maxQueued} entries; the consumer is falling behind. ` +
              "Process events faster, or raise options.maxQueuedEvents.",
          ),
        );
        return;
      }
      try {
        queue.push(JSON.parse(String(ev.data)) as TachiEvent);
      } catch {
        // A frame we can't parse shouldn't kill an otherwise healthy stream.
        return;
      }
      wake();
    };
    socket.onerror = () => stop(new Error(`watch: websocket error (${url.host})`));
    socket.onclose = () => stop();

    const onAbort = () => stop();
    options?.signal?.addEventListener("abort", onAbort, { once: true });

    try {
      for (;;) {
        while (queue.length > 0) yield queue.shift() as TachiEvent;
        if (failure) throw failure;
        if (closed) return;
        if (options?.signal?.aborted) return;
        await new Promise<void>((resolve) => {
          notify = resolve;
        });
      }
    } finally {
      options?.signal?.removeEventListener("abort", onAbort);
      try {
        socket.close();
      } catch {
        // Already closing or closed — nothing to do.
      }
    }
  }
}
