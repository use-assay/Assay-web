// Reads every asset in core/attested.json from the live registry and writes
// data/snapshot.json. Either every read works or nothing is written.
import { readFileSync, writeFileSync } from "node:fs";
import { PASSPHRASE, RPC_URL, buildRequest, decode, registryKey, split } from "../src/registry.ts";
import type { Read, Snapshot } from "../src/registry.ts";

async function rpc(method: string, params?: object): Promise<any> {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${method}: HTTP ${response.status}`);
  const body: any = await response.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

const { passphrase } = await rpc("getNetwork");
if (passphrase !== PASSPHRASE) throw new Error(`the RPC serves ${passphrase}`);

const core = JSON.parse(readFileSync("core/attested.json", "utf8"));
const ledger = await rpc("getLatestLedger");
const reads: Read[] = [];
for (const { asset } of core.assets as { asset: string }[]) {
  const address = registryKey(asset);
  const request = buildRequest(core.contract_id, address, split(asset).issuer);
  const answer = await rpc("simulateTransaction", { transaction: request });
  if (answer.error) throw new Error(`${asset}: ${answer.error}`);
  const result: string = answer.results[0].xdr;
  const record = decode(result);
  console.log(`${asset}: ${record ? `severity ${record.severity}, flags ${record.flags}` : "no record"}`);
  reads.push({ asset, address, request, result });
}
const snapshot: Snapshot = {
  registry: core.contract_id,
  network: PASSPHRASE,
  ledger: ledger.sequence,
  ledgerClosedAt: new Date(Number(ledger.closeTime) * 1000).toISOString(),
  reads,
};
writeFileSync("data/snapshot.json", JSON.stringify(snapshot, null, 2) + "\n");
