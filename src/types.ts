/** Response from the /health endpoint. */
export interface HealthResponse {
  status: string;
  validators: number;
}

/** Information about a single validator/peer. */
export interface ValidatorInfo {
  peer_id: string;
  pub_key_hex: string;
  host: string;
  p2p_port: number;
  rpc_addr: string;
}

/** Response from /validators. */
export interface ValidatorsResponse {
  count: number;
  validators: ValidatorInfo[];
}

/** Response from /validators/count. */
export interface ValidatorCountResponse {
  count: number;
}

/** Response from /validators/live. */
export interface LiveValidatorsResponse {
  count: number;
  total_known: number;
  validators: ValidatorInfo[];
}

/** Response from /validators/ready. */
export interface ReadyResponse {
  count: number;
  ready: boolean;
  validators: ValidatorInfo[];
}

/**
 * Response from /tachi_validators/register.
 *
 * The SDK deliberately has no method for this endpoint. It is a
 * bootstrap-node-internal route for validators joining the network, and its
 * allowlist and signature checks exist to prevent registration-flood abuse —
 * a convenient wrapper would invite exactly that. This is an intentional
 * exclusion, not a coverage gap; please don't add one.
 *
 * Operators calling it directly sign, with BIP-340 Schnorr, the digest:
 * sha256("tachi-register-v1\n" + lowercase(pub_key_hex) + "\n" + peer_id +
 * "\n" + host + "\n" + p2p_port + "\n" + rpc_addr + "\n" + timestamp)
 */
export interface RegisterResponse {
  status: string;
  total: number;
}

/** A VTXO as returned by the single-lookup and list endpoints. */
export interface VTXOResponse {
  /** Hex-encoded 32-byte VTXO identifier. */
  id: string;
  /** Hex-encoded owner public key authorized to spend this VTXO. */
  owner: string;
  /** Value in satoshis. */
  amount: number;
  /** Hex-encoded locking script. */
  script: string;
  /** Block height at which this VTXO was created. */
  height: number;
  /** True once consumed by a confirmed transaction. */
  spent: boolean;
}

/** A VTXO as returned by the per-address endpoint, with vault lock details. */
export interface VTXOItem extends VTXOResponse {
  /** True while this VTXO is bound to a vault and not freely spendable. */
  locked: boolean;
  /** bech32m P2TR vault address when `locked` is true; omitted otherwise. */
  vault_address?: string;
}

/** Response from /tachi_listVtxos. */
export interface ListVTXOsResponse {
  vtxos: VTXOResponse[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

/** Response from /tachi_addressVtxos. */
export interface AddressVTXOsResponse {
  /** Normalized 32-byte x-only public key hex the VTXOs are owned by. */
  pubkey: string;
  count: number;
  vtxos: VTXOItem[];
}

/** Response from /tachi_vtxoLocked. */
export interface LockedVTXOsResponse {
  /** Vault address (bech32m or hex) the locked VTXOs are bound to. */
  vault: string;
  count: number;
  vtxos: VTXOResponse[];
}

/**
 * A vault entry from /tachi_listVaults.
 *
 * The reconstruction parameters (`csv_delay`, `threshold`, `quorum_keyset`,
 * `user_key`) disclose the vault's spending policy, so the daemon only returns
 * them when the request carries a valid API key — otherwise they are omitted.
 */
export interface VaultListItem {
  /** Hex VaultID = H(funding_txid || vout). */
  vault_id: string;
  /** Display label set at open. Untrusted and not unique: escape before rendering, key on `vault_id`. */
  name?: string;
  /** bech32m P2TR vault address; also the `?vault=` websocket filter key. */
  address: string;
  /** Hex L1 funding txid in internal byte order (what VaultID hashes); the reverse of explorer/bitcoind order. */
  funding_txid: string;
  /** `funding_txid` in display byte order, as `getDepositStatus` and explorers take it. Absent on daemons before the fix/rpc-epoch-vault-txid release. */
  funding_txid_display?: string;
  /** L1 funding output index. */
  funding_vout: number;
  /**
   * Always `"open"` today — the state-transition writer is not yet wired, so
   * don't build lifecycle logic on this field.
   */
  state: string;
  /** Always 0 today, for the same reason as `state`. */
  latest_state_num: number;
  csv_delay?: number;
  threshold?: number;
  quorum_keyset?: string[];
  user_key?: string;
}

/** Response from /tachi_listVaults. */
export interface ListVaultsResponse {
  /** Normalized 32-byte x-only pubkey hex the vaults are owned by. */
  user: string;
  vaults: VaultListItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

/** Pagination options shared by the list endpoints. */
export interface PageParams {
  /** 1-based page number (default 1). */
  page?: number;
  /** Entries per page (default 50, max 100). */
  page_size?: number;
}

/** Generic CometBFT JSON-RPC response wrapper. */
export interface CometRPCResponse<T = unknown> {
  id: number;
  jsonrpc: string;
  result: T;
}

/** Request body for transaction broadcast endpoints. */
export interface BroadcastTxRequest {
  tx: string;
}

/**
 * Request body for /tachi_txDecode and /tachi_txValidate.
 *
 * These two take `hex` rather than the `tx` field the broadcast endpoints use
 * — an inconsistency in the daemon, not a typo here.
 */
export interface TxHexRequest {
  hex: string;
}

/** Request body for the Bitcoin JSON-RPC proxy. */
export interface BitcoinRPCRequest {
  jsonrpc?: string;
  method: string;
  params?: unknown;
  id?: string;
}

/** Response from the Bitcoin JSON-RPC proxy. */
export interface BitcoinRPCResponse<T = unknown> {
  jsonrpc: string;
  result: T;
  error: { code: number; message: string } | null;
  id: string;
}

/** Options for querying the ABCI application. */
export interface QueryParams {
  path: string;
  data?: string;
  height?: string;
}

// ── Address ────────────────────────────────────────────────────────

/** Response from /tachi_address. */
export interface AddressResponse {
  /** Normalized 32-byte x-only public key hex. */
  pubkey: string;
  balance_sat: number;
  nonce: number;
  vtxo_count: number;
}

/** Response from /tachi_balance. */
export interface BalanceResponse {
  pubkey: string;
  /** Total unspent balance, locked VTXOs included. Use `available_sat` for what is spendable now. */
  balance_sat: number;
  /** Unspent, unlocked, and not already being spent by a mempool tx. */
  available_sat: number;
  /** Unspent but escrowed (vault or bridge lock). */
  locked_sat: number;
  /** Unlocked balance a mempool tx is spending. */
  pending_out_sat: number;
  /** Mempool outputs paying this key; not yet committed. */
  pending_in_sat: number;
  /** False when the mempool could not be read in full; the pending fields are then partial. */
  mempool_checked: boolean;
  /** Last block the node committed when it answered. */
  height: number;
}

// ── Transactions ───────────────────────────────────────────────────

/** A transaction input. */
export interface TxVin {
  txid: string;
  vout: number;
  vtxo_id: string;
  sig_script: string;
  value_sats: number;
}

/** A transaction output. */
export interface TxVout {
  owner: string;
  amount: number;
  script: string;
}

/** CheckTx/DeliverTx result code and log. */
export interface TxStatus {
  code: number;
  log: string;
}

/** A Hash-Anchored Timestamp proof. */
export interface HATProofResponse {
  vtxo_id: string;
  proof: string;
  btc_height: number;
  btc_timestamp: number;
}

/** A transaction as returned by the list, block, and mempool endpoints. */
export interface ListTransactionItem {
  tx_hash: string;
  type: string;
  state: string;
  direction: string;
  height: number;
  block_hash: string;
  epoch: number;
  time: number;
  fee: number;
  size: number;
  vsize: number;
  weight: number;
  is_segwit: boolean;
  has_rip: boolean;
  hat?: HATProofResponse;
  vin: TxVin[];
  vout: TxVout[];
}

/** Response from /tachi_tx. */
export interface GetTransactionResponse {
  txid: string;
  txHash: string;
  type: string;
  state: string;
  hex: string;
  blockhash: string;
  epoch: number;
  time: number;
  version: number;
  size: number;
  vsize: number;
  weight: number;
  is_segwit: boolean;
  status?: TxStatus;
  hat?: HATProofResponse;
  rip?: unknown;
  /** EVM view; set only for evm_deploy / evm_call. */
  evm?: TxEVM;
  vin: TxVin[];
  vout: TxVout[];
}

/** Response from /tachi_txRaw. */
export interface GetRawTransactionResponse {
  txHash: string;
  hex: string;
}

/**
 * Cursor-paginated transaction list.
 *
 * `next_before_height` is the cursor for the following page — pass it back as
 * `before_height`. A zero/absent value means there are no more pages.
 */
export interface ListTransactionsResponse {
  transactions: ListTransactionItem[];
  page_size: number;
  next_before_height: number;
  /** Height range the daemon walked to build this page. */
  scanned_from_height: number;
  scanned_to_height: number;
}

/** Response from /tachi_addressTransactions. */
export interface AddressTransactionsResponse extends ListTransactionsResponse {
  pubkey: string;
}

/** Response from /tachi_mempool. */
export interface MempoolResponse {
  count: number;
  transactions: ListTransactionItem[];
}

/** Response from /tachi_mempoolByAddress. */
export interface MempoolByAddressResponse extends MempoolResponse {
  pubkey: string;
}

/** Response from /tachi_txDecode. */
export interface TxDecodeResponse {
  tx_hash: string;
  type: string;
  pubkey: string;
  nonce: number;
  fee: number;
  version: number;
  size: number;
  vsize: number;
  weight: number;
  is_segwit: boolean;
  vin: TxVin[];
  vout: TxVout[];
  /** Length of the optional PSBT payload (0 when absent). */
  psbt_bytes: number;
  /** Length of the optional vault payload (0 when absent). */
  vault_payload_bytes: number;
  /** evm_call target contract; absent for a deploy and non-EVM txs. */
  evm_to?: string;
  /** Calldata or init code (0x hex); EVM txs only. */
  evm_data?: string;
  /** EVM txs only. */
  gas_limit?: number;
  /** Millisats per gas; EVM txs only. */
  gas_price?: number;
}

/** Response from /tachi_txValidate. */
export interface TxValidateResponse {
  valid: boolean;
  code: number;
  log: string;
}

/** Response from /tachi_feeEstimate. */
export interface FeeEstimateResponse {
  recommended_fee_sat: number;
  avg_fee_sat: number;
  min_fee_sat: number;
  /** Echoes `?type=`: the averages then cover only txs of that type. */
  type?: string;
  /** Txs the average was taken over (0: none recent, recommended falls back to the floor). */
  sample_size: number;
  /** Blocks scanned. */
  from_height: number;
  to_height: number;
  /** Always true: recent fees do not bind the next block. */
  is_estimate: boolean;
  /** Exact gas cost of `?gas=` units at `min_gas_price`, in sats; omitted without `gas`. */
  gas_fee_sat?: number;
  /** Protocol floor, millisats per gas. */
  min_gas_price: number;
  /** Gas-price units per sat. */
  gas_price_unit: number;
}

// ── Blocks ─────────────────────────────────────────────────────────

/** Response from /tachi_block and /tachi_getBlock. */
export interface BlockResponse {
  height: number;
  hash: string;
  time: number;
  epoch: number;
  tx_count: number;
  transactions: ListTransactionItem[];
}

/** A block without its transaction bodies. */
export interface BlockSummary {
  height: number;
  hash: string;
  time: number;
  epoch: number;
  tx_count: number;
}

/** Response from /tachi_listBlocks. */
export interface ListBlocksResponse {
  blocks: BlockSummary[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

/** Response from /tachi_getBlockHash. */
export interface GetBlockHashResponse {
  height: number;
  hash: string;
}

/** Response from /tachi_getBlockHeader. */
export interface GetBlockHeaderResponse {
  height: number;
  hash: string;
  prev_hash: string;
  time: number;
  epoch: number;
}

// ── Epochs ─────────────────────────────────────────────────────────

/** Response from /tachi_epoch. */
export interface GetEpochResponse {
  height: number;
  hash: string;
  status: string;
  /** Unix seconds at close; null while open. */
  timestamp: number | null;
  tx_count: number;
  tx_hashes: string[];
  hat_count: number;
  /** Null until the epoch is anchored to a Bitcoin block. */
  bitcoin_block_height: number | null;
  /** Hex L1 settlement txid; omitted until the epoch settles. */
  l1_settlement_txid?: string;
  /** Encoded size in bytes of the epoch's txs; null for epochs closed before it was recorded. */
  size: number | null;
  /** Fee summary of the epoch's fee-paying txs; null for epochs closed before it was recorded. */
  fees: EpochFees | null;
  /** CometBFT address (hex) of the validator that proposed the closing block; null for old epochs. */
  proposer: string | null;
}

/** Fee summary of an epoch, in sats. All zero when it has no fee-paying txs. */
export interface EpochFees {
  count: number;
  total: number;
  min: number;
  avg: number;
  median: number;
  p90: number;
  max: number;
}

/** Response from /tachi_listEpochs. */
export interface ListEpochsResponse {
  epochs: GetEpochResponse[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

// ── Dashboard & stats ──────────────────────────────────────────────

/** Response from /tachi_stats. */
export interface StatsResponse {
  chain_id: string;
  height: number;
  current_epoch: number;
  latest_block_time: number;
  node_count: number;
  total_accounts: number;
  total_transactions: number;
  total_supply_sat: number;
  vtxo_count: number;
}

/** Response from /tachi_supply. */
export interface SupplyResponse {
  total_supply_sat: number;
  vtxo_count: number;
}

/**
 * Response from /tachi_search.
 *
 * `type` discriminates what `result` holds — e.g. `"block"`, `"tx"`,
 * `"address"`, `"vtxo"`. Narrow on it before using `result`.
 */
export interface SearchResponse {
  type: string;
  result: unknown;
}

/** Response from /tachi_nodeInfo. */
export interface NodeInfoResponse {
  node_id: string;
  moniker: string;
  network: string;
  chain_id: string;
  version: string;
  latest_block_height: number;
  latest_block_time?: number;
  epoch_blocks: number;
  peers: number;
  sync_status: string;
  /** Runtimes and gated consensus rules, with activation heights. */
  features: FeatureInfo[];
  /** SatVM EIP-155 chain id, for signing EVM txs. */
  evm_chain_id: number;
}

/**
 * One entry of {@link NodeInfoResponse.features}. `name` is e.g. "script",
 * "evm", "withdraw_lock", "lock_consent", "vault_close", "payment_requests".
 */
export interface FeatureInfo {
  name: string;
  /** "runtime" or "rule" (a consensus rule change). */
  kind: string;
  active: boolean;
  /** First height the feature applies; absent when not scheduled on this chain. */
  activation_height?: number;
}

// ── Watchtower ─────────────────────────────────────────────────────

/** Response from /tachi_watchtower/status. */
export interface WatchtowerStatus {
  mode: string;
  last_scanned_height: number;
  receipt_count: number;
  sweep_threshold: number;
  bounty_configured: boolean;
}

// ── Vault refund signing ───────────────────────────────────────────

/** A refund transaction input awaiting signatures. */
export interface RefundInput {
  /** The outpoint being spent. */
  prevout: { hash: string; index: number };
  sequence: number;
  /** Value and script of the output being spent. */
  witnessUtxo: { value: number; script: string };
  tapLeafScript: TapLeafScript[];
  /** Hex x-only internal key. */
  tapInternalKey: string;
  sighashType: number;
  /** Signatures already collected for this input. */
  tapScriptSig?: TapScriptSig[];
}

/** A taproot leaf script and its control block. */
export interface TapLeafScript {
  leafVersion: number;
  script: string;
  controlBlock: string;
}

/** A taproot script-path signature. */
export interface TapScriptSig {
  pubkey: string;
  leafHash: string;
  signature: string;
}

/** A refund transaction output. */
export interface RefundOutput {
  value: number;
  script: string;
}

/** Request body for /tachi_signTransaction. */
export interface RefundTx {
  version: number;
  locktime: number;
  inputs: RefundInput[];
  outputs: RefundOutput[];
  userSig: string;
}

/** Response from /tachi_signTransaction. */
export interface SignTransactionResponse {
  /** The refund transaction with daemon signatures attached. */
  refund: RefundTx;
  /** Number of signatures the daemon contributed. */
  signatures: number;
}

/** Request body for /tachi_signTransfer: same shape as a refund. */
export type TransferTx = RefundTx;

/** Response from /tachi_signTransfer. */
export interface TransferCosignResponse {
  /** The transfer transaction with quorum partial signatures attached. */
  transfer: TransferTx;
  /** Number of quorum partial signatures collected. */
  signatures: number;
}

// ── Real-time events ───────────────────────────────────────────────

/**
 * Filters for the `/tachi_ws` event stream. At least one is required — the
 * daemon rejects a filterless connection.
 */
export interface WatchFilters {
  /** Taproot address or pubkey hex: transactions crediting it. */
  address?: string;
  /** Vault address: transactions locking funds into it. */
  vault?: string;
  /** Vault ID: watchtower-observed L1 spends of its funding outpoint. */
  vaultId?: string;
  /** Every durably-committed block. */
  blocks?: boolean;
  /** Every new validator registration. */
  validators?: boolean;
}

/**
 * An event pushed over `/tachi_ws`.
 *
 * `event` discriminates the payload — `"block"`, `"tx"`, `"validator"`, and
 * watchtower spend alerts. Transaction alerts arrive twice: `state: "pending"`
 * on CheckTx acceptance, then `state: "committed"` once the block durably
 * commits. The stream is push-only; the daemon never expects client messages.
 */
export interface TachiEvent {
  event: string;
  [key: string]: unknown;
}

/** Body of POST /tachi_evmCall. Hex fields take an optional 0x prefix. */
export interface EVMCallRequest {
  /** Caller address (`msg.sender`); zero address if omitted. */
  from?: string;
  /** Contract to call. Omit to simulate deploying `data` as init code. */
  to?: string;
  /** Calldata, or init code when `to` is omitted. */
  data: string;
  /** Gas limit; defaults to and is capped at 1,000,000. */
  gas?: number;
}

/** An event emitted during EVM execution. Hex fields are 0x-prefixed. */
export interface EVMLog {
  /** Position of the log in its tx. */
  log_index: number;
  address: string;
  topics: string[];
  data: string;
}

/**
 * Receipt of an applied TxDeploy or TxCall, from /tachi_evmReceipt.
 *
 * `status` 0 still means the transaction applied: its inputs were spent, its
 * gas was charged and its nonce used. Check `status`, not the broadcast
 * result code alone.
 */
export interface EVMReceipt {
  tx_hash: string;
  height: number;
  /** Position of the tx in its block. */
  tx_index: number;
  /** Committing block time, unix seconds. */
  block_time: number;
  /** Sender's EVM address. */
  from: string;
  /** Sender's P2TR address on the node's network. */
  bitcoin_address?: string;
  /** Called contract; TxCall only. */
  to?: string;
  gas_limit: number;
  /** Millisats per gas. */
  gas_price: number;
  /** `gas_used` at `gas_price`, in sats. */
  fee_sats: number;
  /** What the inputs set aside beyond outputs and fee. */
  refund_sats: number;
  /** Refund VTXO; absent when there is no refund. */
  refund_vtxo_id?: string;
  /** 1 for success, 0 for a revert or other failure. */
  status: 0 | 1;
  /** Gas charged, after refunds. */
  gas_used: number;
  /** The deployed contract, for a deploy. Set even when the deploy failed. */
  contract_address?: string;
  /** Return data, or the revert payload on failure. */
  return_data?: string;
  /** Events emitted; empty when `status` is 0. */
  logs: EVMLog[];
  /** Why execution failed; absent on success. */
  error?: string;
}

/** Result of POST /tachi_evmCall. Nothing is committed. */
export type EVMCallResult = Pick<EVMReceipt, "status" | "gas_used" | "return_data" | "error"> & {
  /** Simulated logs carry no `log_index`. */
  logs: Omit<EVMLog, "log_index">[];
};

/** Response from /tachi_evmCode. */
export interface EVMCodeResponse {
  address: string;
  /** Runtime bytecode, or "0x" if there is no contract at the address. */
  code: string;
}

/** EVM view of a TxDeploy/TxCall in /tachi_tx. Execution fields appear once `executed`. */
export interface TxEVM {
  /** Sender's EVM address. */
  from: string;
  /** Sender's P2TR address on the node's network. */
  bitcoin_address?: string;
  /** Called contract; TxCall only. */
  to?: string;
  /** Deployed contract; TxDeploy only. */
  contract_address?: string;
  nonce: number;
  gas_limit: number;
  /** Millisats per gas. */
  gas_price: number;
  max_fee_sats: number;
  /** Init code or calldata (0x hex). */
  input: string;
  input_size: number;
  /** First 4 bytes of calldata; TxCall only. */
  method_id?: string;
  executed: boolean;
  status?: 0 | 1;
  error?: string;
  gas_used?: number;
  fee_sats?: number;
  refund_sats?: number;
  refund_vtxo_id?: string;
  return_data?: string;
  logs?: EVMLog[];
}

/** Response from /tachi_evmPubkey. */
export interface EVMPubkeyResponse {
  address: string;
  /** Key the address derives from, as seen on chain. */
  pubkey: string;
  /** P2TR address of the key's x-only form. */
  bitcoin_address: string;
}

/** Response from /tachi_evmAccount. */
export interface EVMAccountResponse {
  address: string;
  /** Echoes the input when it was a pubkey. */
  pubkey?: string;
  /** The account's next nonce. */
  nonce: number;
  is_contract: boolean;
  code_size: number;
  /** keccak256 of the runtime code; contracts only. */
  code_hash?: string;
}

/** Response from /tachi_evmStorage. Hex fields are 0x-prefixed 32-byte words. */
export interface EVMStorageResponse {
  address: string;
  slot: string;
  value: string;
}

/** Filter for /tachi_evmLogs. Topics are 32-byte hex; omit a position to match anything. */
export interface EVMLogsFilter {
  /** First height (inclusive). */
  fromHeight: number;
  /** Last height (inclusive, default tip). At most 2,000 blocks past `fromHeight`. */
  toHeight?: number;
  /** Contract address (0x-prefixed, 20 bytes). */
  address?: string;
  topic0?: string;
  topic1?: string;
  topic2?: string;
  topic3?: string;
}

/** A log matched by /tachi_evmLogs. */
export interface EVMLogItem extends EVMLog {
  tx_hash: string;
  height: number;
  tx_index: number;
}

/**
 * Response from /tachi_evmLogs. When `truncated`, call again with
 * `fromHeight = scanned_to + 1`.
 */
export interface EVMLogsResponse {
  logs: EVMLogItem[];
  /** Last height fully scanned. */
  scanned_to: number;
  truncated: boolean;
}

// ── Transaction / deposit / withdraw status ────────────────────────

/** Response from /tachi_txStatus. */
export interface TxStatusResponse {
  tx_hash: string;
  /** not_found, mempool, failed, committed, epoch_closed, or l1_anchored. */
  finality: string;
  /** ABCI execution result once in a block. */
  code?: number;
  log?: string;
  block_height?: number;
  block_time?: number;
  epoch?: number;
  epoch_root?: string;
  l1_settlement_txid?: string;
  /** Epoch whose L1 anchor covers this tx (this one or a later one). */
  settled_by_epoch?: number;
  /** Last block the node committed when it answered. */
  height: number;
}

/** Response from /tachi_withdraw. */
export interface WithdrawResponse {
  tx_hash: string;
  /** "pending" (locked, awaiting the L1 payout) or "settled". */
  status: string;
  amount_sat: number;
  /** Hex L1 scriptPubKey being paid. */
  dest_script: string;
  /** Tachi block that accepted the withdraw. */
  recorded_height: number;
  height: number;
}

/** Response from /tachi_depositStatus. */
export interface DepositStatusResponse {
  txid: string;
  vout: number;
  /** claimed, vault_funding, claimable, confirming, l1_mempool, l1_not_found, or unclaimed (L1 not checked). */
  status: string;
  claimed: boolean;
  /** Vault id when the outpoint funds a vault. */
  funds_vault?: string;
  min_confirmations: number;
  confirmations?: number;
  amount_sat?: number;
  height: number;
}

// ── Vaults ─────────────────────────────────────────────────────────

/** Response from /tachi_vault. */
export interface VaultResponse extends VaultListItem {
  /** Sum of VTXOs currently escrowed to the vault address. */
  locked_sat: number;
  locked_count: number;
  height: number;
}

/** One way out of a vault and whether it is usable now. */
export interface VaultExitPath {
  /** True only when every prerequisite was checked and holds. */
  available: boolean;
  /** Why the path is unavailable. */
  reason?: string;
  /** Who must sign the spend. */
  requires: string;
  /** Cooperative path's t-of-n quorum. */
  threshold?: number;
  quorum_size?: number;
  /** Unilateral path's relative timelock, in L1 blocks. */
  csv_delay_blocks?: number;
  /** Unilateral path's L1 blocks until the timelock matures. */
  blocks_remaining?: number;
  /** Estimated vsize of a 1-in, 1-P2TR-out spend down this leaf. */
  est_vsize?: number;
  /** `est_vsize` at `fee_rate_sat_vb`, rounded up. */
  est_fee_sat?: number;
}

/** Response from /tachi_vaultExits. */
export interface VaultExitsResponse {
  vault_id: string;
  state: string;
  /** False when the node has no bitcoind; both paths then report unavailable. */
  l1_checked: boolean;
  funding_unspent?: boolean;
  funding_confirmations?: number;
  /** VTXOs locked to the vault; the quorum won't co-sign a cooperative exit while any are. */
  locked_count: number;
  cooperative: VaultExitPath;
  unilateral: VaultExitPath;
  fee_rate_sat_vb?: number;
  fee_target_blocks?: number;
  fee_rate_clamped?: boolean;
  height: number;
}

// ── Proofs & settlement ────────────────────────────────────────────

/** Response from /tachi_proofVerify. `valid: false` with a `reason` is still a 200. */
export interface ProofVerifyResponse {
  valid: boolean;
  reason?: string;
  vtxo_id: string;
  origin_epoch: number;
  final_epoch: number;
  /** The node's own root the proof was checked against. */
  final_epoch_root?: string;
  /** Set when `final_epoch`'s root is settled on Bitcoin. */
  l1_settlement_txid?: string;
  /** Exactly what a valid proof establishes. */
  verified: string;
}

/** Response from /tachi_settlementInfo. */
export interface SettlementInfoResponse {
  /** Quorum-controlled L1 output that pays for epoch anchors. */
  address: string;
  latest_settled_epoch?: number;
  latest_txid?: string;
  latest_closed_epoch?: number;
  lag_epochs?: number;
  /** Settlement output the next anchor spends; absent before the first anchor or without bitcoind. */
  balance_sat?: number;
  /** Anchors `balance_sat` pays for at the fee cap. */
  anchors_left?: number;
  height: number;
}

// ── Payment requests ───────────────────────────────────────────────

/** An on-chain payment request, from /tachi_paymentRequest and /tachi_listPaymentRequests. */
export interface PaymentRequest {
  /** Hash of the payment_request tx. */
  request_id: string;
  /** Payee x-only pubkey hex. */
  payee: string;
  amount: number;
  expiry_height: number;
  memo: string;
  created_height: number;
  /** open, paid, cancelled, or expired. */
  status: string;
  closed_height?: number;
  paid_tx?: string;
  /** Who paid. Anyone can pay an open request, so a payee that needs a specific payer must check this. */
  payer?: string;
  paid_amount?: number;
}

/** Response from /tachi_listPaymentRequests. */
export interface ListPaymentRequestsResponse {
  payment_requests: PaymentRequest[];
  /** The payee's request count; the daemon counts at most 1,000 (or to the end of the page, whichever is later). */
  total: number;
  /** True when the count stopped early; `total` is then a lower bound. */
  total_capped: boolean;
}
