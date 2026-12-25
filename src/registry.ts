// Reading Assay's registry. Nothing here signs or submits: every read is a
// simulated call.
import {
  Account, Address, Asset, Contract, Networks, TransactionBuilder, scValToNative, xdr,
} from "@stellar/stellar-base";

export const RPC_URL = "https://soroban-testnet.stellar.org";
/** The registry lives on testnet. The assets it describes live on the public network. */
export const PASSPHRASE = Networks.TESTNET;

/** One registry answer, kept as the exact bytes that were sent and received. */
export interface Read {
  /** CODE-ISSUER */
  asset: string;
  /** The asset's contract address on testnet, which is the registry's key. */
  address: string;
  /** The simulated transaction, base64 XDR. */
  request: string;
  /** The value the registry returned, base64 XDR. */
  result: string;
}

export interface Snapshot {
  registry: string;
  network: string;
  /** A ledger that had closed when the reads began, and when it closed. */
  ledger: number;
  ledgerClosedAt: string;
  reads: Read[];
}

export interface Attestation {
  severity: number;
  flags: number;
  evidenceHash: string;
  /** Seconds since 1970, by the ledger's clock. */
  attestedAt: number;
  /** null when the registry does not store it, as the live one does not. */
  preimageVersion: number | null;
}

export function split(asset: string): { code: string; issuer: string } {
  const [code, issuer, ...rest] = asset.split("-");
  if (!code || !issuer || rest.length > 0) throw new Error(`${asset} is not CODE-ISSUER`);
  return { code, issuer };
}

export function registryKey(asset: string): string {
  const { code, issuer } = split(asset);
  return new Asset(code, issuer).contractId(PASSPHRASE);
}

/**
 * The read as a transaction. It never expires and needs no real account, because
 * it is only simulated, so the same bytes can be sent again later.
 */
export function buildRequest(registry: string, address: string, issuer: string): string {
  const call = new Contract(registry).call("get_safety", new Address(address).toScVal());
  return new TransactionBuilder(new Account(issuer, "0"), { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(call)
    .setTimeout(0)
    .build()
    .toXDR();
}

/**
 * Decodes what get_safety returned. null means the registry holds no record,
 * which is the same answer for "never attested" and "revoked". Anything it does
 * not fully understand throws: a missing severity must not become 0.
 */
export function decode(result: string): Attestation | null {
  const value = xdr.ScVal.fromXDR(result, "base64");
  if (value.switch() === xdr.ScValType.scvVoid()) return null;
  const record: unknown = scValToNative(value);
  if (typeof record !== "object" || record === null) throw new Error("the registry did not return a record");
  const { severity, flags, evidence_hash, attested_at, preimage_version, ...extra } =
    record as Record<string, unknown>;
  const unknown = Object.keys(extra);
  if (unknown.length > 0) throw new Error(`the record has fields this page does not know: ${unknown.join(", ")}`);
  if (!isInteger(severity) || severity > 4) throw new Error(`severity is ${String(severity)}, not 0 to 4`);
  if (!isInteger(flags) || flags > 63) throw new Error(`flags are ${String(flags)}, not 0 to 63`);
  if (!(evidence_hash instanceof Uint8Array) || evidence_hash.length !== 32) {
    throw new Error("the evidence hash is not 32 bytes");
  }
  if (typeof attested_at !== "bigint" || attested_at <= 0n || attested_at > 253402300799n) {
    throw new Error(`attested_at is ${String(attested_at)}, not a date`);
  }
  if (preimage_version !== undefined && !isInteger(preimage_version)) {
    throw new Error("preimage_version is not a number");
  }
  return {
    severity,
    flags,
    evidenceHash: Buffer.from(evidence_hash).toString("hex"),
    attestedAt: Number(attested_at),
    preimageVersion: preimage_version ?? null,
  };
}

function isInteger(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}
