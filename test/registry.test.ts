import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { nativeToScVal, xdr } from "@stellar/stellar-base";
import { buildRequest, decode, registryKey, split } from "../src/registry.ts";
import type { Snapshot } from "../src/registry.ts";

const snapshot: Snapshot = JSON.parse(readFileSync("data/snapshot.json", "utf8"));
const core = JSON.parse(readFileSync("core/attested.json", "utf8"));

/** An invented record as the contract would return it. */
function record(changes: Record<string, xdr.ScVal | undefined> = {}): string {
  const fields: Record<string, xdr.ScVal | undefined> = {
    attested_at: nativeToScVal(1_800_000_000n, { type: "u64" }),
    evidence_hash: xdr.ScVal.scvBytes(Buffer.alloc(32, 7)),
    flags: xdr.ScVal.scvU32(6),
    severity: xdr.ScVal.scvU32(3),
    ...changes,
  };
  const entries = Object.entries(fields).flatMap(([key, val]) =>
    val ? [new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })] : []);
  return xdr.ScVal.scvMap(entries).toXDR("base64");
}

test("decodes both known record shapes", () => {
  const expected = {
    severity: 3, flags: 6, evidenceHash: "07".repeat(32), attestedAt: 1_800_000_000, preimageVersion: null,
  };
  assert.deepEqual(decode(record()), expected);
  assert.deepEqual(decode(record({ preimage_version: xdr.ScVal.scvU32(4) })), { ...expected, preimageVersion: 4 });
});

test("no record is null, not a clear record", () => {
  assert.equal(decode(xdr.ScVal.scvVoid().toXDR("base64")), null);
});

test("refuses a record it does not fully understand", () => {
  const bad: Record<string, Record<string, xdr.ScVal | undefined>> = {
    "no severity": { severity: undefined },
    "no flags": { flags: undefined },
    "no hash": { evidence_hash: undefined },
    "no date": { attested_at: undefined },
    "unknown severity": { severity: xdr.ScVal.scvU32(5) },
    "unknown flag": { flags: xdr.ScVal.scvU32(64) },
    "short hash": { evidence_hash: xdr.ScVal.scvBytes(Buffer.alloc(31)) },
    "zero date": { attested_at: nativeToScVal(0n, { type: "u64" }) },
    "impossible date": { attested_at: nativeToScVal(2n ** 63n, { type: "u64" }) },
    "text version": { preimage_version: xdr.ScVal.scvString("4") },
    "new field": { max_severity_ever: xdr.ScVal.scvU32(4) },
  };
  for (const [name, changes] of Object.entries(bad)) {
    assert.throws(() => decode(record(changes)), Error, name);
  }
  assert.throws(() => decode(xdr.ScVal.scvU32(0).toXDR("base64")), /did not return a record/);
});

test("derives the addresses Assay's docs/deployment.md publishes", () => {
  const published: Record<string, string> = {
    AQUA: "CDJF2JQINO7WRFXB2AAHLONFDPPI4M3W2UM5THGQQ7JMJDIEJYC4CMPG",
    USDC: "CA2E53VHFZ6YSWQIEIPBXJQGT6VW3VKWWZO555XKRQXYJ63GEBJJGHY7",
    USDZ: "CAOM5NKBTSGEXTZZKH3STWSFWURMODC3TZ4NS2THN7W5YUDFK3IOHIHU",
    BERKSHIRE: "CALAZXOC32XF2DFRKDOFQK7XQETZZTUK7C2OKC6YKPX6KY2YWU2YSPQW",
    DOGE: "CDUV37BUTYKKWNGECZZNRYMM7JIQYYWAI7L2TPTXWQAEMIPG4SXRBRPD",
  };
  for (const [code, address] of Object.entries(published)) {
    const read = snapshot.reads.find((r) => split(r.asset).code === code);
    assert.ok(read, code);
    assert.equal(registryKey(read.asset), address, code);
  }
});

test("the snapshot answers exactly the questions it claims to", () => {
  assert.deepEqual(snapshot.reads.map((r) => r.asset), core.assets.map((a: { asset: string }) => a.asset));
  assert.equal(snapshot.registry, core.contract_id);
  for (const r of snapshot.reads) {
    assert.equal(r.address, registryKey(r.asset));
    assert.equal(r.request, buildRequest(snapshot.registry, r.address, split(r.asset).issuer));
  }
});
