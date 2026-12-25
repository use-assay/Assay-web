// What a record says, in words. The bits and levels are Assay's ABI
// (docs/contract-interface.md) and the words follow its glossary, which forbids
// calling any asset safe.
import type { Attestation } from "./registry.ts";

export const SEVERITY = ["clear", "low", "medium", "high", "critical"] as const;

export const POWERS = [
  { bit: 1, short: "Approve", text: "decide who may hold the asset" },
  { bit: 2, short: "Freeze", text: "freeze a balance you already hold" },
  { bit: 4, short: "Take back", text: "take a balance back without your signature" },
] as const;

const LOCKED = 8;
const DOMAIN_UNVERIFIED = 16;
const BLOCKLISTED = 32;

/** Assay's docs suggest about this long for a page that only displays a record. */
export const OLD_AFTER_DAYS = 30;

export function powers(a: Attestation) {
  return POWERS.filter((p) => (a.flags & p.bit) !== 0);
}

export function flagged(a: Attestation): boolean {
  return (a.flags & BLOCKLISTED) !== 0;
}

/** The severity the issuer's powers alone account for. */
export function severityFromPowers(a: Attestation): number {
  if (a.flags & 4) return 3;
  if (a.flags & 2) return 2;
  return a.flags & 1;
}

export function headline(a: Attestation): string {
  const held = powers(a).map((p) => p.text);
  const can = held.length === 0
    ? "The issuer held no special power over holders."
    : `The issuer could ${list(held)}.`;
  return flagged(a) ? `${can} A list that Assay consults had named the issuer or its website as malicious.` : can;
}

function list(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** Everything else the record establishes, one sentence each. */
export function notes(a: Attestation): string[] {
  const out: string[] = [];
  const base = severityFromPowers(a);
  if (a.severity > base) {
    out.push(
      `Its powers alone would make this ${SEVERITY[base]}. The recorded level is higher` +
      (flagged(a)
        ? " because the issuer was flagged."
        : ", and the record does not say why."),
    );
  } else if (a.severity < base) {
    out.push(`Its powers alone would make this ${SEVERITY[base]}. The record does not say why the level is lower.`);
  }
  out.push(a.flags & LOCKED
    ? "The issuer had permanently locked its settings, so these powers cannot change."
    : "The issuer had not locked its settings, so it can add or drop powers at any time.");
  if (a.flags & DOMAIN_UNVERIFIED) {
    out.push("Assay could not confirm that a website claims this asset.");
  }
  return out;
}

export function ageInDays(a: Attestation, at: Date): number {
  return Math.floor((at.getTime() / 1000 - a.attestedAt) / 86400);
}
