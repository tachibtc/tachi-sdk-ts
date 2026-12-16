# @tachibtc/tachi-sdk-ts

TypeScript SDK for the Tachi BTC daemon RPC.

## Installation

```bash
npm install @tachibtc/tachi-sdk-ts
```

## Quick Start

> **Endpoint paths:** every daemon route is namespaced under `tachi_` (e.g. `GET /tachi_status`) except `/health` and the Bitcoin JSON-RPC proxy at `POST /`. If you hand-roll `fetch` calls alongside the SDK, unprefixed paths will 404.

```ts
import { TachiClient } from "@tachibtc/tachi-sdk-ts";

const client = new TachiClient({
  baseUrl: "https://rpc-regtest.tachibtc.com", // or "https://rpc-signet.tachibtc.com"
});

// Health check
const health = await client.getHealth();
console.log(health.status, health.validators);

// Get all validators
const { validators } = await client.getValidators();

// Get live validators
const live = await client.getLiveValidators();

// VTXOs owned by an address or x-only public key
const { vtxos } = await client.getAddressVtxos("bcrt1p...");

// Vaults owned by that same user
const { vaults } = await client.listVaults("bcrt1p...");

// Broadcast a transaction
const result = await client.broadcastTxSync("deadbeef...");

// Query ABCI
const query = await client.query({ path: "/store/key" });

// Bitcoin RPC proxy
const info = await client.bitcoinRPC({ method: "getblockchaininfo" });
console.log(info.result);
```

## Documentation

- [Tutorial: Build Your First App](https://tachibtc.github.io/tachi-sdk-ts/tutorial.html) — Simple guide to get started
- [API Reference](https://tachibtc.github.io/tachi-sdk-ts/) — Full TypeDoc documentation
- [Brand Kit](https://tachibtc.github.io/tachi-sdk-ts/brand-kit.html) — Logos, colours, typography, and assets

> Docs site source lives in [tachibtc/tachi-docs-website](https://github.com/tachibtc/tachi-docs-website), not this repo.

> **Note:** Transaction hex strings do **not** use a `0x` prefix (e.g. `"deadbeef"`, not `"0xdeadbeef"`).

### Methods

| Method | Endpoint | Description |
|--------|----------|-------------|
| `getHealth()` | `GET /health` | Daemon liveness probe |
| `getStatus()` | `GET /tachi_status` | Node info & sync status |
| `getPeerInfo()` | `GET /tachi_peerInfo` | This node's peer info |
| `getValidators()` | `GET /tachi_validators` | All known validators |
| `getValidatorCount()` | `GET /tachi_validators/count` | Validator count |
| `getLiveValidators()` | `GET /tachi_validators/live` | Currently connected validators |
| `waitForValidatorsReady(expected?)` | `GET /tachi_validators/ready` | Long-poll until validators ready |
| `getNetInfo()` | `GET /tachi_netInfo` | Network connection info |
| `getVtxo(id)` | `GET /tachi_vtxo` | Look up one VTXO by hex ID |
| `listVtxos(params?)` | `GET /tachi_listVtxos` | Paginated list of all VTXOs |
| `getAddressVtxos(address, includeSpent?)` | `GET /tachi_addressVtxos` | VTXOs owned by an address/pubkey |
| `getLockedVtxos(vault)` | `GET /tachi_vtxoLocked` | VTXOs locked to a vault |
| `listVaults(user, options?)` | `GET /tachi_listVaults` | Paginated list of a user's vaults |
| `getVault(vaultId, opts?)` | `GET /tachi_vault` | One vault plus its locked balance |
| `getVaultExits(vaultId, apiKey)` | `GET /tachi_vaultExits` | Usable exit paths and fee estimates (API key required) |
| `broadcastTxAsync(tx)` | `POST /tachi_txBroadcastAsync` | Broadcast tx (fire & forget) |
| `broadcastTxSync(tx)` | `POST /tachi_txBroadcastSync` | Broadcast tx (wait for CheckTx) |
| `query(params)` | `GET /tachi_query` | ABCI query |
| `bitcoinRPC(request)` | `POST /` | Bitcoin JSON-RPC proxy |
| `getAddress(address)` | `GET /tachi_address` | Balance, nonce & VTXO count |
| `getBalance(address)` | `GET /tachi_balance` | Total, available, locked & pending balance |
| `getNonce(address)` | `GET /tachi_nonce` | Next expected nonce: sign with `nonce`. `next_nonce` is deprecated; older daemons report it one higher |
| `getAddressTransactions(address, opts?)` | `GET /tachi_addressTransactions` | Address history, optional `type` / `afterHeight` filters (paged — see below) |
| `getTransaction(hash, opts?)` | `GET /tachi_tx` | Transaction by hash, optional HAT/RIP proofs |
| `getRawTransaction(hash)` | `GET /tachi_txRaw` | Raw transaction hex |
| `listTransactions(opts?)` | `GET /tachi_listTransactions` | Recent transactions (paged) |
| `getMempool()` | `GET /tachi_mempool` | Pending transactions |
| `getMempoolByAddress(address)` | `GET /tachi_mempoolByAddress` | Pending transactions for an address |
| `decodeTransaction(tx)` | `POST /tachi_txDecode` | Decode raw hex without broadcasting |
| `validateTransaction(tx)` | `POST /tachi_txValidate` | Validate raw hex without broadcasting |
| `getFeeEstimate(opts?)` | `GET /tachi_feeEstimate` | Recommended / avg / min fee, optionally per `type` and for `gas` units |
| `getTxStatus(hash)` | `GET /tachi_txStatus` | Finality: mempool → committed → epoch_closed → l1_anchored |
| `getWithdraw(txHash)` | `GET /tachi_withdraw` | L1 payout record of a TxWithdraw |
| `getDepositStatus(txid, vout)` | `GET /tachi_depositStatus` | Whether an L1 outpoint can be deposited |
| `verifyProof(rip)` | `POST /tachi_proofVerify` | Verify a RIP proof against this node's epoch roots |
| `getSettlementInfo()` | `GET /tachi_settlementInfo` | L1 settlement address, lag & anchor budget |
| `getPaymentRequest(id)` | `GET /tachi_paymentRequest` | One on-chain payment request |
| `listPaymentRequests(params)` | `GET /tachi_listPaymentRequests` | A payee's payment requests (`limit` / `offset`); `total` is a lower bound when `total_capped` |
| `getBlockByHeight(height)` | `GET /tachi_block` | Block with transactions |
| `getBlock({height\|hash})` | `GET /tachi_getBlock` | Block by height or hash |
| `getBlockHash(height)` | `GET /tachi_getBlockHash` | Block hash at a height |
| `getBlockHeader({height\|hash})` | `GET /tachi_getBlockHeader` | Header only |
| `listBlocks(params?)` | `GET /tachi_listBlocks` | Paginated block list |
| `getEpoch({id\|hash})` | `GET /tachi_epoch` | Epoch by id or hash |
| `listEpochs(params?)` | `GET /tachi_listEpochs` | Paginated epoch list |
| `getStats()` | `GET /tachi_stats` | Chain-wide counters |
| `getSupply()` | `GET /tachi_supply` | Total supply & VTXO count |
| `search(q)` | `GET /tachi_search` | Resolve height/hash/address/VTXO |
| `getNodeInfo()` | `GET /tachi_nodeInfo` | Node identity, sync status, feature activations & EVM chain id |
| `getConsensusState()` | `GET /tachi_consensusState` | CometBFT consensus dump |
| `getValidatorsPower()` | `GET /tachi_validatorsPower` | Voting power distribution |
| `getWatchtowerStatus()` | `GET /tachi_watchtower/status` | Watchtower mode & scan progress |
| `getWatchtowerReceipts(opts?)` | `GET /tachi_watchtower/receipts` | Observed L1 vault spends |
| `signTransaction(refund)` | `POST /tachi_signTransaction` | Quorum co-sign a vault refund |
| `signTransfer(transfer)` | `POST /tachi_signTransfer` | Quorum co-sign a cooperative vault transfer |
| `evmCall(request)` | `POST /tachi_evmCall` | Read-only EVM call, or deploy gas estimate |
| `getEvmCode(address)` | `GET /tachi_evmCode` | Runtime code at an EVM address |
| `getEvmReceipt(hash)` | `GET /tachi_evmReceipt` | Receipt of a deploy or call |
| `waitForEvmReceipt(txOrHash, opts?)` | `GET /tachi_evmReceipt` | Poll until the receipt exists |
| `getEvmLogs(filter)` | `GET /tachi_evmLogs` | Event logs by height range, address & topics (`eth_getLogs`) |
| `iterEvmLogs(filter)` | `GET /tachi_evmLogs` | Every log in a height range of any length |
| `getEvmPubkey(address)` | `GET /tachi_evmPubkey` | Pubkey and P2TR address an EVM address derives from |
| `getEvmAccount(address)` | `GET /tachi_evmAccount` | EVM nonce and contract info |
| `getEvmStorage(address, slot)` | `GET /tachi_evmStorage` | One contract storage slot |
| `getEvmNonce(pubKey)` | `GET /tachi_nonce` | Nonce to sign the next EVM tx with |
| `sendEvmTx(tx)` | `POST /tachi_txBroadcastSync` | Broadcast a signed EVM tx (object or hex) |
| `watch(filters, opts?)` | `WS /tachi_ws` | Live event stream |

> **Note:** every endpoint except `/health` and the Bitcoin RPC proxy is namespaced under `tachi_`. SDK versions before 0.2.0 used unprefixed paths and will 404 against current daemons.

This covers every daemon route except `POST /tachi_validators/register` (documented below) and `GET /health/chain`.

### Live events

`watch()` streams daemon events over WebSocket. At least one filter is required — the daemon rejects a filterless connection.

```ts
const ac = new AbortController();
setTimeout(() => ac.abort(), 30_000);

for await (const ev of client.watch({ blocks: true }, { signal: ac.signal })) {
  if (ev.event === "block") console.log(ev.block);
}
```

Filters: `address`, `vault`, `vaultId`, `blocks`, `validators`. Transaction alerts arrive **twice** — `state: "pending"` when CheckTx accepts, then `state: "committed"` once the block durably commits.

Leaving the loop by any means (`break`, `return`, throw, or aborting the signal) closes the socket, so there's no separate teardown call.

This uses the global `WebSocket`, which Node provides natively from **v22** — hence this package's `engines` floor. To run on an older runtime or supply a browser/test implementation, pass `options.WebSocket`.

**Backpressure.** Events arriving while your loop body is busy are buffered, bounded by `maxQueuedEvents` (default 10,000). Past that the stream throws rather than growing without limit — a consumer that can't keep up is a real problem, and silently dropping events would hide it as a gap that looks like the daemon never sent them. Buffered events are still delivered before the error surfaces. Set to `0` to disable the bound.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `signal` | `AbortSignal` | — | Abort to stop the stream and close the socket |
| `WebSocket` | `typeof WebSocket` | `globalThis.WebSocket` | Custom implementation |
| `maxQueuedEvents` | `number` | `10000` | Buffer bound; `0` disables |

### Paging history

`getAddressTransactions()` and `listTransactions()` are indexed on the node, so a page returns in milliseconds. For a long history, pass `pageSize` and page backwards with the `next_before_height` cursor:

```ts
let cursor: number | undefined;
do {
  const page = await client.getAddressTransactions(addr, { pageSize: 25, beforeHeight: cursor });
  handle(page.transactions);
  cursor = page.next_before_height || undefined;
} while (cursor);
```

### EVM contracts

Contracts run on the EVM. A `TxDeploy` or `TxCall` spends your VTXOs to pay for gas. You set aside `gasLimit` at `gasPrice` (in millisats per gas), and whatever goes unused comes back to you as a refund VTXO.

The SDK builds, encodes and hashes these transactions without any runtime dependencies. Signing is up to you: pass any BIP-340 Schnorr signer. This example uses `@noble/curves`:

```ts
import { schnorr } from "@noble/curves/secp256k1";
import {
  TachiClient, buildDeployTx, buildCallTx, signEVMTx,
  evmAddressFromPubKey, contractAddress, maxGasFeeSats,
} from "@tachibtc/tachi-sdk-ts";

const client = new TachiClient({ baseUrl: "http://127.0.0.1:26670" });
const pubKey = Buffer.from(schnorr.getPublicKey(privateKey)).toString("hex");
const signer = (sigHash: Uint8Array) => schnorr.sign(sigHash, privateKey);
const me = evmAddressFromPubKey(pubKey); // your msg.sender

// 1. Size the gas: simulate the deploy and add headroom.
const sim = await client.evmCall({ from: me, data: initCode });
if (sim.status !== 1) throw new Error(sim.error ?? "init code reverted");
const gasLimit = BigInt(Math.ceil(sim.gas_used * 1.2));

// 2. Build, sign and send. Inputs must cover the outputs plus maxGasFeeSats.
const nonce = await client.getEvmNonce(pubKey);
const deploy = buildDeployTx({
  inputs: [vtxoId], outputs: [{ owner: pubKey, amount: change }],
  pubKey, nonce, gasLimit, gasPrice: 1n, initCode,
});
console.log("sets aside", maxGasFeeSats(deploy), "sats for gas");
const signed = await signEVMTx(deploy, signer);
const sent = await client.sendEvmTx(signed);
const check = sent.result as { code: number; log: string };
if (check.code !== 0) throw new Error(`CheckTx rejected: ${check.log}`);

// 3. Wait for it to land in a block, about one block (~5s) later.
const receipt = await client.waitForEvmReceipt(signed); // polls for up to 60s
if (receipt.status !== 1) throw new Error(receipt.error);
const token = receipt.contract_address; // also contractAddress(me, nonce)

// Calls work the same way with buildCallTx({ ..., to: token, data }).
// Reads need no transaction:
const res = await client.evmCall({ from: me, to: token, data: balanceOfCalldata });
```

Use any ABI library (viem, ethers) to build `initCode` and calldata, and to decode `return_data` and logs.

Things to know:

- **The gas cap covers deploys.** Every deploy or call gets at most 1,000,000 gas (`MAX_GAS_PER_EVM_CALL`). Storing runtime code costs 200 gas per byte on top of running the constructor, so a contract's runtime code tops out around 4 to 4.5 KB. Past that the deploy fails with `contract creation code storage out of gas`. Simulate the deploy with `evmCall` first, and to fit: compile with optimizer `runs = 1` and `viaIR`, move code into libraries, or split the contract.
- **Odd-Y keys get a different address in Ethereum tools.** Tachi uses the x-only key, which stands for the even-Y point, so `msg.sender` is `evmAddressFromPubKey(xOnly)`. For about half of all keys the full point has an odd Y, and viem, ethers or MetaMask show a different address for the same secret key. Signing is unaffected. To use those tools with the same address, give them `evenYSecretKey(sk, secp256k1.getPublicKey(sk, true))`, which returns n - sk for an odd-Y key.
- **Reading events.** There is no `eth_getLogs`; use `getEvmLogs` (at most 2,000 blocks per request) or `iterEvmLogs`, which walks any range:

  ```ts
  const tip = (await client.getStats()).height;
  for await (const log of client.iterEvmLogs({ fromHeight: 1, toHeight: tip, address: token, topic0 })) {
    console.log(log.height, log.tx_hash, log.topics);
  }
  ```
- **Status 0 still costs you.** A reverted or out-of-gas transaction still applied: its inputs were spent, its gas was charged and its nonce was used. Always check the receipt's `status`, not just the broadcast result code. A failed deploy still reports a `contract_address`.
- **The refund VTXO is not in `outputs`.** It sits at the output index right after your outputs. `refundVtxoId(signed)` gives its ID. It only exists if some gas went unused.
- **Use `getEvmNonce`.** It returns the nonce to sign with. The raw `/tachi_nonce` response also has a deprecated `next_nonce` field. Daemons before tachibtc/daemon#162 report it one higher, so don't sign with that.
- **Sending several at once.** The daemon admits a nonce up to 64 past the next expected one, so you can broadcast nonce N+1 before N commits: count up from `getEvmNonce` locally. The cap is lower than that range: a node holds at most 16 of a sender's transactions waiting past the next expected nonce (1,024 across all senders), so keep at most 17 in flight, counting the next expected one. One more is rejected with code 9, `queued nonce limit reached`: broadcast any earlier nonce you skipped, wait for some to commit, then send it again. `getEvmNonce` reads committed state, so it still returns N while N is pending: keep track of the nonces you've handed out, across batches and across anything else signing for the same key, until each one commits, or two transactions end up with the same nonce and only one lands. Pay each transaction's gas from different VTXOs, because an input already pending in the mempool is rejected. A block still applies them in exact nonce order.
- **Only EVM transactions are nonce-checked.** Transfers, payment requests and vault transactions sign a nonce too, but the daemon never checks it. Spending their VTXO inputs is what stops a replay.
- **No native BTC in contracts yet.** Every balance reads zero, and any call or deploy that sends value fails. Tokens like ERC-20 keep their balances in contract storage, so they work fine.
- The EVM chain ID is `EVM_CHAIN_ID` (`0x54434849`). Use it in EIP-712 domains.

### Client options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `baseUrl` | `string` | — | Base URL of the Tachi daemon RPC |
| `fetch` | `fetch` | `globalThis.fetch` | Custom fetch implementation |
| `timeoutMs` | `number` | `30000` | Per-request timeout in ms. `0` disables |
| `maxResponseBytes` | `number` | `67108864` (64 MiB) | Reject responses larger than this. `0` disables |

### Errors

Failed requests reject with the daemon's own explanation appended, not just the status line:

```
GET /tachi_addressVtxos failed: 400 Bad Request — address "bc1q…" is not a taproot (P2TR) address — use a raw pubkey hex or a bc1p/tb1p/bcrt1p address
```

Timeouts and transport failures name the endpoint and host, and keep the original error as `cause`:

```
GET /health timed out after 30000ms (rpc-regtest.tachibtc.com)
```

Both are typed, so you can branch on fields instead of matching message text:

| Error | When | Fields |
|-------|------|--------|
| `TachiHttpError` | The daemon answered with a non-2xx status | `status`, `statusText`, `body` (the daemon's message), `method`, `path`, `retryable` (429 or 5xx) |
| `TachiRequestError` | No response: timeout or connection failure | `timedOut`, `method`, `path`, `cause` |

```ts
import { TachiHttpError, TachiRequestError } from "@tachibtc/tachi-sdk-ts";

try {
  await client.getEvmLogs({ fromHeight, toHeight });
} catch (err) {
  if (err instanceof TachiHttpError && err.retryable) {
    // node busy (429) or a 5xx: back off and retry
  } else if (err instanceof TachiRequestError) {
    // no response: retry a read; for a broadcast, check the tx hash first
  } else {
    throw err; // 4xx: the request itself is wrong
  }
}
```

Both extend `Error` and keep the message format above.

> **A resolved promise is not always success.** `query()`, `broadcastTxAsync()`, `broadcastTxSync()`, and `bitcoinRPC()` pass through protocols that report failures *inside* an HTTP 200. Check `result.response.code` / `result.code` (with `result.log`) for the CometBFT calls, and `error !== null` for `bitcoinRPC()`. Only HTTP-level failures reject.

Validator registration (`POST /tachi_validators/register`) is intentionally **not** exposed by the SDK, and deliberately stays that way.

It is a bootstrap-node-internal endpoint for validators joining the network. Its allowlist and signature checks exist to prevent registration-flood abuse, and shipping a convenient SDK wrapper would invite exactly that. This is a deliberate exclusion, not a coverage gap — please don't add it in a future "complete the coverage" pass.

Operators who legitimately need it should call it directly. The signature is BIP-340 Schnorr over:

```
sha256("tachi-register-v1\n" + lowercase(pub_key_hex) + "\n" + peer_id + "\n" + host + "\n" + p2p_port + "\n" + rpc_addr + "\n" + timestamp)
```

`listVaults` redacts each vault's reconstruction parameters (`csv_delay`, `threshold`, `quorum_keyset`, `user_key`) unless you pass an `apiKey`:

```ts
const { vaults } = await client.listVaults(pubkeyHex, { apiKey: process.env.TACHI_API_KEY });
```

## Development

```bash
npm install
npm run build
npm run docs    # Generate TypeDoc documentation
npm test        # Run tests
```

## License

MIT
