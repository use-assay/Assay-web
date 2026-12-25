import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { html } from "../src/html.ts";
import { headline, notes, powers, severityFromPowers } from "../src/meaning.ts";
import { pages } from "../src/pages.ts";
import type { Attestation, Snapshot } from "../src/registry.ts";
import { compare } from "../site/live.js";

const snapshot: Snapshot = JSON.parse(readFileSync("data/snapshot.json", "utf8"));
const NO_RECORD = "AAAAAQ==";
const text = (page: string) => page.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const at = (severity: number, flags: number): Attestation =>
  ({ severity, flags, evidenceHash: "", attestedAt: 1, preimageVersion: null });
const page = (s: Snapshot, code: string): string => {
  const found = [...pages(s)].find(([name]) => name.startsWith(`${code}-`));
  assert.ok(found, code);
  return text(found[1]);
};

test("escapes every value it is given", () => {
  const hostile = `<img src=x onerror="alert('1')">&`;
  assert.equal(
    html`<p title="${hostile}">${[hostile]}</p>`.toString(),
    `<p title="${"&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;"}">` +
      "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;</p>",
  );
  assert.equal(html`<b>${html`<i>${1}</i>`}</b>`.toString(), "<b><i>1</i></b>");
});

test("names each power from its own flag", () => {
  const expected: [number, string[], number][] = [
    [0, [], 0], [1, ["Approve"], 1], [2, ["Freeze"], 2], [3, ["Approve", "Freeze"], 2],
    [6, ["Freeze", "Take back"], 3], [7, ["Approve", "Freeze", "Take back"], 3], [56, [], 0],
  ];
  for (const [flags, names, severity] of expected) {
    assert.deepEqual(powers(at(0, flags)).map((p) => p.short), names, `flags ${flags}`);
    assert.equal(severityFromPowers(at(0, flags)), severity, `flags ${flags}`);
  }
});

test("explains a level the powers do not account for", () => {
  assert.match(notes(at(4, 48)).join(" "), /higher because the issuer was flagged/);
  assert.match(notes(at(4, 0)).join(" "), /higher, and the record does not say why/);
  assert.match(notes(at(0, 2)).join(" "), /does not say why the level is lower/);
  assert.doesNotMatch(notes(at(3, 6)).join(" "), /powers alone/);
  assert.match(headline(at(4, 48)), /no special power.*malicious/);
});

test("an unconfirmed website is not an accusation", () => {
  assert.doesNotMatch(headline(at(0, 16)), /malicious/);
  assert.match(notes(at(0, 16)).join(" "), /could not confirm/);
  assert.match(headline(at(4, 32)), /malicious/);
  assert.doesNotMatch(notes(at(4, 32)).join(" "), /could not confirm/);
});

test("says whether the issuer can still change its settings", () => {
  assert.match(notes(at(0, 8)).join(" "), /permanently locked/);
  assert.match(notes(at(0, 0)).join(" "), /had not locked/);
});

test("never passes judgement on an asset", () => {
  const forbidden = /\b(safe|safely|unsafe|secure|trusted|trustworthy|approved|legitimate|risk-free|scam)\b/i;
  for (const [name, content] of pages(snapshot)) {
    assert.doesNotMatch(text(content).replaceAll("get_safety", ""), forbidden, name);
  }
});

test("shows a missing record as missing", () => {
  const gone = structuredClone(snapshot);
  gone.reads[0]!.result = NO_RECORD;
  const shown = page(gone, "AQUA");
  assert.match(shown, /holds no record/);
  assert.doesNotMatch(shown, /clear|no special power/);
});

test("warns only when a record is older than 30 days", () => {
  assert.match(page(snapshot, "AQUA"), /100 days before this page read it\. It may no longer be true/);
  const young = structuredClone(snapshot);
  young.ledgerClosedAt = "2026-10-16T00:00:00.000Z"; // 29 days after AQUA's record
  assert.match(page(young, "AQUA"), /29 days before this page read it\. (?!It may)/);
});

test("refuses to describe the wrong asset or network", () => {
  const swapped = structuredClone(snapshot);
  swapped.reads[0]!.address = snapshot.reads[1]!.address;
  assert.throws(() => pages(swapped), /wrong address/);
  assert.throws(() => pages({ ...snapshot, network: "Public Global Stellar Network ; September 2015" }), /network/);
});

test("the live check never mistakes a failure for an answer", () => {
  const reply = (xdr: unknown) => ({ result: { results: [{ xdr }] } });
  assert.match(compare("same", reply("same")), /^Yes/);
  assert.match(compare("old", reply("new")), /has changed/);
  assert.match(compare("old", reply(NO_RECORD)), /no longer holds/);
  const failures = [null, {}, { error: {} }, { result: { error: "x" } }, { result: {} }, reply(""), reply(7),
    { result: { error: "x", results: [{ xdr: "same" }] } }];
  for (const body of failures) assert.match(compare("same", body), /could not be read/, JSON.stringify(body));
});
