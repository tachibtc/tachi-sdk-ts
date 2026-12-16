import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TachiClient } from "./client";
import { TachiHttpError, TachiRequestError } from "./errors";
import {
  buildCallTx,
  buildDeployTx,
  bytesToHex,
  contractAddress,
  encodeEVMTx,
  evenYSecretKey,
  evmAddressFromPubKey,
  evmSigHash,
  evmTxHash,
  evmTxHex,
  gasFeeSats,
  keccak256,
  maxGasFeeSats,
  refundVtxoId,
  signEVMTx,
  vtxoId,
  type EVMTx,
} from "./evm";

// Vectors produced by the daemon's own code (types.EncodeTx, types.SigHash,
// types.TxHash, types.ComputeVTXOID, satvm.EVMAddressFromPubKey and
// satvm.DeriveContractAddress) for the key 0x11 repeated 32 times.
const PUBKEY = "4f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa";
const EVM_ADDRESS = "0xeb88ae7a94086cbbe948cdd6a13c0bd41e12d470";
const INPUTS = ["a1".repeat(32), "b2".repeat(32)];
const OUTPUTS = [{ owner: PUBKEY, amount: 1_500_000n }];

const DEPLOY = {
  hex: "01080002a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100204f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa000000000016e36000000000000000000000000000000000000000204f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa00409539770c6a29741150972a11b39c3d0106b31ad9b6050e303ab58daaae7f40eba01a5fd5ec66021d949cc4e5724283b4be1efab4e7d31f99faa3fe404c1be296000000000000000000061a8000000000000003e800000000000000000000000000000000000000000000000560006000f3",
  sighash: "7d07a5212dfac37cd90aa9567265b2899ff883d44688bf6f63f44f651dd76976",
  signature:
    "9539770c6a29741150972a11b39c3d0106b31ad9b6050e303ab58daaae7f40eba01a5fd5ec66021d949cc4e5724283b4be1efab4e7d31f99faa3fe404c1be296",
  hash: "9fab5cfbfaeff43d353cdc5200a1120e0ad50c5459d117b407744cd93785d506",
  refundVtxoId: "ca4bfc0808613c18e3340892227ecbf90f5121ff9879760d44a0fa566ad6c4db",
};

const CALL = {
  hex: "01090002a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100204f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa000000000016e36000000000000000000000000000000000000100204f355bdcb7cc0af728ef3cceb9615d90684bb5b2ca5f859ab0f0b704075871aa0040d6488c4d35282146b7fcc75897674571d050c0bc168d493a73b28fec8e046e14bc650dbdee17d604b0f8daf8b07898eb74a15b6ad8214bd0a61c459e7c37cbf4000000000000000000061a8000000000000003e82ccbb0ba7bcdce5877c937005b525cad49ea77880000000470a08231",
  sighash: "a353f8dc945f69210b14c2b44a872317c644833dc99e7390e1aa5deb42d9a438",
  signature:
    "d6488c4d35282146b7fcc75897674571d050c0bc168d493a73b28fec8e046e14bc650dbdee17d604b0f8daf8b07898eb74a15b6ad8214bd0a61c459e7c37cbf4",
  hash: "f71e851261330f1bd453a42ead8b17b4ac642a4132d93d39749cba756070fd77",
  refundVtxoId: "4779375109206a46175d3a9ac2066de4a38dad99c92114e5253f5d25122f9eea",
};

const common = { inputs: INPUTS, outputs: OUTPUTS, pubKey: PUBKEY, gasLimit: 400_000n, gasPrice: 1000n };
const deployTx = () => buildDeployTx({ ...common, nonce: 0n, initCode: "0x60006000f3" });
const callTx = () =>
  buildCallTx({ ...common, nonce: 1n, to: "0x2ccbb0ba7bcdce5877c937005b525cad49ea7788", data: "70a08231" });

/** A signer that checks it was handed the expected digest. */
function vectorSigner(v: { sighash: string; signature: string }) {
  return (sigHash: Uint8Array) => {
    assert.equal(bytesToHex(sigHash), v.sighash);
    return Uint8Array.from(Buffer.from(v.signature, "hex"));
  };
}

describe("EVM transactions match the daemon", () => {
  for (const [name, build, v] of [
    ["deploy", deployTx, DEPLOY],
    ["call", callTx, CALL],
  ] as const) {
    it(`${name}: signing digest, encoding, hash and refund VTXO ID`, async () => {
      const tx = build();
      assert.equal(bytesToHex(await evmSigHash(tx)), v.sighash);
      const signed = await signEVMTx(tx, vectorSigner(v));
      assert.equal(evmTxHex(signed), v.hex);
      assert.equal(await evmTxHash(signed), v.hash);
      assert.equal(await refundVtxoId(signed), v.refundVtxoId);
    });
  }

  it("signing leaves the unsigned tx unchanged", async () => {
    const tx = deployTx();
    await signEVMTx(tx, vectorSigner(DEPLOY));
    assert.equal(tx.signature, undefined);
    assert.throws(() => evmTxHex(tx), /not signed/);
  });

  it("omits the EVM payload slot when there is none", () => {
    const tx: EVMTx = { ...deployTx(), data: new Uint8Array(0) };
    // Ends with GasLimit and GasPrice, no address or length after them.
    assert.ok(bytesToHex(encodeEVMTx(tx)).endsWith("0000000000061a80" + "00000000000003e8"));
  });

  it("later edits to the unsigned tx do not change the signed one", async () => {
    const tx = deployTx();
    const signed = await signEVMTx(tx, vectorSigner(DEPLOY));
    tx.inputs[0].fill(0);
    tx.outputs[0].owner.fill(0);
    tx.pubKey.fill(0);
    tx.data.fill(0);
    assert.equal(evmTxHex(signed), DEPLOY.hex);
  });

  it("rejects a nonce outside uint64", () => {
    assert.throws(() => encodeEVMTx({ ...deployTx(), nonce: 1n << 64n }), /uint64/);
    assert.throws(() => encodeEVMTx({ ...deployTx(), nonce: -1n }), /uint64/);
  });

  it("rejects a signature that is not 64 bytes", () => {
    assert.throws(() => evmTxHex({ ...deployTx(), signature: new Uint8Array(0) }), /64-byte/);
  });

  it("rejects an output index outside uint32", async () => {
    const signed = await signEVMTx(deployTx(), vectorSigner(DEPLOY));
    await assert.rejects(vtxoId(signed, 2 ** 32), /uint32/);
    await assert.rejects(vtxoId(signed, -1), /uint32/);
    await assert.rejects(vtxoId(signed, 0.5), /uint32/);
  });

  it("encodes a tx with the most inputs the daemon allows", () => {
    const tx: EVMTx = { ...deployTx(), inputs: Array.from({ length: 65_535 }, () => new Uint8Array(32)) };
    assert.ok(encodeEVMTx(tx).length > 65_535 * 32);
  });
});

describe("EVM addresses", () => {
  it("keccak256 matches known digests", () => {
    assert.equal(bytesToHex(keccak256(new Uint8Array(0))), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    assert.equal(bytesToHex(keccak256(new TextEncoder().encode("abc"))), "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
    // Crosses the 136-byte block boundary.
    assert.equal(
      bytesToHex(keccak256(new Uint8Array(200).fill(0x61))),
      "96ea54061def936c4be90b518992fdc6f12f535068a256229aca54267b4d084d",
    );
  });

  it("derives the Ethereum address of a Tachi key", () => {
    assert.equal(evmAddressFromPubKey(PUBKEY), EVM_ADDRESS);
    // Private key 1: the generator point, whose Ethereum address is well known.
    const g = "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798";
    assert.equal(evmAddressFromPubKey(g), "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf");
    assert.equal(evmAddressFromPubKey("02" + g), "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf");
  });

  it("rejects keys that are not on the curve or the wrong size", () => {
    assert.throws(() => evmAddressFromPubKey("00".repeat(32)), /not on secp256k1/);
    assert.throws(() => evmAddressFromPubKey("00".repeat(31)), /want 32/);
    assert.throws(() => evmAddressFromPubKey("04" + "00".repeat(64)), /not on secp256k1/);
  });

  it("evenYSecretKey maps an odd-Y key to n - d and keeps an even one", () => {
    const gx = "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798";
    const one = "00".repeat(31) + "01";
    // n - 1 is the key of -G: same x as G, odd Y.
    const nMinus1 = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364140";
    assert.equal(bytesToHex(evenYSecretKey(nMinus1, "03" + gx)), one);
    assert.equal(bytesToHex(evenYSecretKey(one, "02" + gx)), one);
    // The Ethereum address of the returned key (1) is the Tachi msg.sender of x-only G.
    assert.equal(evmAddressFromPubKey(gx), "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf");
    assert.throws(() => evenYSecretKey("00".repeat(32), "02" + gx), /out of range/);
    assert.throws(() => evenYSecretKey(one, gx), /33-byte/);
    assert.throws(() => evenYSecretKey(one, "04" + gx), /0x02 or 0x03/);
  });

  it("derives contract addresses like CREATE", () => {
    assert.equal(contractAddress(EVM_ADDRESS, 0n), "0x2ccbb0ba7bcdce5877c937005b525cad49ea7788");
    assert.equal(contractAddress(EVM_ADDRESS, 1n), "0x32dfc62318cc0bd2a28f54382c2dab3d93dff958");
    assert.equal(contractAddress(EVM_ADDRESS, 300n), "0xdc9311cbe462de21c1d81adc09fc299347dee97e");
  });
});

describe("EVM transaction validation", () => {
  it("rejects what the daemon would reject", () => {
    const base = { inputs: INPUTS, pubKey: PUBKEY, nonce: 0n, gasLimit: 100_000n };
    assert.throws(() => buildDeployTx({ ...base, initCode: "" }), /initCode/);
    assert.throws(() => buildDeployTx({ ...base, gasLimit: 0n, initCode: "00" }), /gasLimit/);
    assert.throws(() => buildDeployTx({ ...base, gasLimit: 1_000_001n, initCode: "00" }), /gasLimit/);
    assert.throws(() => buildDeployTx({ ...base, gasPrice: 0n, initCode: "00" }), /gasPrice/);
    assert.throws(() => buildDeployTx({ ...base, inputs: [], initCode: "00" }), /input/);
    assert.throws(() => buildDeployTx({ ...base, pubKey: "02" + PUBKEY, initCode: "00" }), /x-only/);
    assert.throws(() => buildCallTx({ ...base, to: "00".repeat(20), data: "" }), /non-zero/);
    assert.throws(() => buildCallTx({ ...base, to: "zz", data: "" }), /hex/);
  });

  it("defaults the gas price to the minimum", () => {
    const tx = buildDeployTx({ inputs: INPUTS, pubKey: PUBKEY, nonce: 0n, gasLimit: 100_000n, initCode: "00" });
    assert.equal(tx.gasPrice, 1n);
  });

  it("rejects a signer that does not return 64 bytes", async () => {
    await assert.rejects(signEVMTx(deployTx(), () => new Uint8Array(32)), /64-byte/);
  });
});

describe("EVM gas fees", () => {
  it("prices gas in millisats, rounding up", () => {
    assert.equal(gasFeeSats(21_000n, 1n), 21n);
    assert.equal(gasFeeSats(1n, 1n), 1n);
    assert.equal(gasFeeSats(1_000n, 1_000n), 1_000n);
    assert.equal(gasFeeSats(0n, 5n), 0n);
    assert.equal(maxGasFeeSats(deployTx()), 400_000n);
  });
});

describe("TachiClient EVM methods", () => {
  function client(body: unknown) {
    const calls: { input: string; init?: RequestInit }[] = [];
    const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input: String(input), init });
      return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
    };
    return { c: new TachiClient({ baseUrl: "https://example.com", fetch }), calls };
  }

  it("evmCall posts the request to /tachi_evmCall", async () => {
    const { c, calls } = client({ status: 1, gas_used: 2400, return_data: "0x01", logs: [] });
    const res = await c.evmCall({ to: "0xc0ffee0000000000000000000000000000000000", data: "0x70a08231" });
    assert.equal(res.status, 1);
    assert.ok(calls[0].input.endsWith("/tachi_evmCall"));
    assert.equal(calls[0].init?.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
      to: "0xc0ffee0000000000000000000000000000000000",
      data: "0x70a08231",
    });
  });

  it("getEvmCode and getEvmReceipt query by address and hash", async () => {
    const { c, calls } = client({ address: "0x00", code: "0x" });
    await c.getEvmCode("0xc0ffee0000000000000000000000000000000000");
    await c.getEvmReceipt(DEPLOY.hash);
    assert.ok(calls[0].input.includes("/tachi_evmCode?address=0xc0ffee"));
    assert.ok(calls[1].input.includes(`/tachi_evmReceipt?hash=${DEPLOY.hash}`));
  });

  it("getEvmReceipt returns the receipt body", async () => {
    const receipt = { status: 1, gas_used: 2400, logs: [] };
    const { c } = client(receipt);
    assert.deepEqual(await c.getEvmReceipt(DEPLOY.hash), receipt);
  });

  it("getEvmNonce returns the nonce to sign with, not next_nonce", async () => {
    const { c, calls } = client({ address: PUBKEY, nonce: 3, next_nonce: 4 });
    assert.equal(await c.getEvmNonce(PUBKEY), 3n);
    assert.ok(calls[0].input.includes(`/tachi_nonce?address=${PUBKEY}`));
  });

  it("sendEvmTx broadcasts the signed hex", async () => {
    const { c, calls } = client({ jsonrpc: "2.0", id: 1, result: { code: 0 } });
    await c.sendEvmTx(await signEVMTx(deployTx(), vectorSigner(DEPLOY)));
    assert.ok(String(calls[0].init?.body).includes(DEPLOY.hex));
  });

  it("sendEvmTx also takes the hex from evmTxHex, with or without 0x", async () => {
    const { c, calls } = client({ jsonrpc: "2.0", id: 1, result: { code: 0 } });
    const hex = evmTxHex(await signEVMTx(deployTx(), vectorSigner(DEPLOY)));
    await c.sendEvmTx(hex);
    await c.sendEvmTx("0x" + hex.toUpperCase());
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { tx: DEPLOY.hex });
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { tx: DEPLOY.hex });
    await assert.rejects(() => c.sendEvmTx("0xabc"), /not valid hex/);
    await assert.rejects(() => c.sendEvmTx(""), /not valid hex/);
    assert.equal(calls.length, 2);
  });
});

/** A client whose fetch answers from `responses` in order (status, body). */
function scripted(responses: Array<[number, unknown]>) {
  const calls: string[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    calls.push(String(input));
    const [status, body] = responses[Math.min(calls.length, responses.length) - 1];
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: status === 200 ? "OK" : "Bad Request",
      text: async () => String(body),
      json: async () => body,
    } as unknown as Response;
  };
  return { c: new TachiClient({ baseUrl: "https://example.com", fetch }), calls };
}

describe("TachiClient errors and EVM helpers", () => {
  it("rejects with a TachiHttpError carrying status and body", async () => {
    const { c } = scripted([[400, "no evm receipt for tx\n"]]);
    await assert.rejects(
      () => c.getEvmReceipt("ab"),
      (e: unknown) => {
        assert.ok(e instanceof TachiHttpError);
        assert.equal(e.name, "TachiHttpError");
        assert.equal(e.status, 400);
        assert.equal(e.method, "GET");
        assert.equal(e.path, "/tachi_evmReceipt");
        assert.equal(e.body, "no evm receipt for tx");
        assert.equal(e.retryable, false);
        assert.match(e.message, /GET \/tachi_evmReceipt failed: 400 Bad Request — no evm receipt for tx/);
        return true;
      },
    );
    const busy = scripted([[429, "busy"]]);
    await assert.rejects(() => busy.c.getEvmLogs({ fromHeight: 1 }), (e: unknown) => e instanceof TachiHttpError && e.retryable);
  });

  it("rejects with a TachiRequestError on timeouts", async () => {
    const fetch = async () => {
      throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    };
    const c = new TachiClient({ baseUrl: "https://example.com", fetch });
    await assert.rejects(
      () => c.getHealth(),
      (e: unknown) => e instanceof TachiRequestError && e.timedOut && e.path === "/health" && /timed out/.test(e.message),
    );
  });

  it("waitForEvmReceipt polls until the receipt exists", async () => {
    const receipt = { status: 1, gas_used: 2400, logs: [] };
    const { c, calls } = scripted([
      [400, "no evm receipt for tx"],
      [429, "busy"],
      [200, receipt],
    ]);
    const signed = await signEVMTx(deployTx(), vectorSigner(DEPLOY));
    assert.deepEqual(await c.waitForEvmReceipt(signed, { intervalMs: 1 }), receipt);
    assert.equal(calls.length, 3);
    assert.ok(calls[0].includes(`hash=${DEPLOY.hash}`));
  });

  it("waitForEvmReceipt stops on other errors and on timeout", async () => {
    const bad = scripted([[400, "hash must be 32 bytes"]]);
    await assert.rejects(() => bad.c.waitForEvmReceipt("zz", { intervalMs: 1 }), /hash must be 32 bytes/);
    assert.equal(bad.calls.length, 1);

    const never = scripted([[400, "no evm receipt for tx"]]);
    await assert.rejects(
      () => never.c.waitForEvmReceipt("ab", { timeoutMs: 20, intervalMs: 5 }),
      (e: Error) => /no receipt for ab after 20ms/.test(e.message) && e.cause instanceof TachiHttpError,
    );

    const ac = new AbortController();
    ac.abort(new Error("stop"));
    await assert.rejects(() => never.c.waitForEvmReceipt("ab", { intervalMs: 5, signal: ac.signal }), /stop/);
  });

  it("iterEvmLogs walks 2,000-block windows and resumes truncated scans", async () => {
    const log = (height: number) => ({ address: "0xaa", topics: [], data: "0x", tx_hash: "h", height, tx_index: 0 });
    const { c, calls } = scripted([
      [200, { logs: [log(5)], scanned_to: 900, truncated: true }],
      [200, { logs: [log(1500)], scanned_to: 2900, truncated: false }],
      [200, { logs: [log(4000)], scanned_to: 4500, truncated: false }],
    ]);
    const heights: number[] = [];
    for await (const l of c.iterEvmLogs({ fromHeight: 1, toHeight: 4500, address: "0xaa" })) heights.push(l.height);
    assert.deepEqual(heights, [5, 1500, 4000]);
    assert.equal(calls.length, 3);
    assert.ok(calls[0].includes("from_height=1&to_height=2000&address=0xaa"), calls[0]);
    assert.ok(calls[1].includes("from_height=901&to_height=2900"), calls[1]);
    assert.ok(calls[2].includes("from_height=2901&to_height=4500"), calls[2]);
  });
});
