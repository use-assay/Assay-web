import { html } from "./html.ts";
import type { Html } from "./html.ts";
import { OLD_AFTER_DAYS, POWERS, SEVERITY, ageInDays, flagged, headline, notes } from "./meaning.ts";
import { PASSPHRASE, RPC_URL, decode, registryKey, split } from "./registry.ts";
import type { Attestation, Read, Snapshot } from "./registry.ts";

const CORE = "https://github.com/use-assay/Assay";
const DOCS = `${CORE}/blob/main/docs`;

interface Entry extends Read {
  code: string;
  issuer: string;
  record: Attestation | null;
}

/** Every file of the site that depends on the snapshot, by path. */
export function pages(snapshot: Snapshot): Map<string, string> {
  if (snapshot.network !== PASSPHRASE) throw new Error(`unexpected network ${snapshot.network}`);
  const entries = snapshot.reads.map((read): Entry => {
    if (registryKey(read.asset) !== read.address) throw new Error(`${read.asset} has the wrong address`);
    return { ...read, ...split(read.asset), record: decode(read.result) };
  });
  const out = new Map([["index.html", index(snapshot, entries)]]);
  for (const e of entries) out.set(`${e.asset}.html`, detail(snapshot, e));
  return out;
}

function layout(title: string, body: Html, script: Html): string {
  const policy = `default-src 'none'; style-src 'self'; script-src 'self'; connect-src ${new URL(RPC_URL).origin}; base-uri 'none'; form-action 'none'`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>${title}</title>
<link rel="stylesheet" href="style.css">
${script}</head>
<body>
<header><a href="index.html">Assay records</a> <a href="${CORE}">About Assay</a></header>
<main>
${body}
</main>
<footer>These pages repeat what a testnet contract stores. They are not advice, and a record is not an
endorsement of an asset.</footer>
</body>
</html>
`.toString();
}

const when = (d: Date): string => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
const day = (a: Attestation): string => new Date(a.attestedAt * 1000).toISOString().slice(0, 10);
const readAt = (s: Snapshot): Date => new Date(s.ledgerClosedAt);

function index(snapshot: Snapshot, entries: Entry[]): string {
  const old = entries.filter((e) => e.record && ageInDays(e.record, readAt(snapshot)) > OLD_AFTER_DAYS).length;
  return layout("Assay records", html`
<h1>What can an asset's issuer do to your balance?</h1>
<p class="lead">On Stellar, some issuers can freeze a balance you hold, or take it back. Assay checks an asset
for those powers and writes the result to a public contract. This page shows what that contract holds.</p>
<p class="notice"><strong>${old === entries.length ? "Every record here is" : `Of these ${entries.length} records, ${old} are`} more than ${OLD_AFTER_DAYS} days old.</strong>
An issuer can change its settings in seconds, so an old record may no longer be true. Read
${when(readAt(snapshot))}.</p>
<div class="table"><table>
<thead><tr><th scope="col">Asset</th>${POWERS.map((p) => html`<th scope="col" class="mark">${p.short}</th>`)}<th scope="col" class="mark">Flagged</th><th scope="col">Assay's level</th><th scope="col">Recorded</th></tr></thead>
<tbody>
${entries.map(row)}
</tbody></table></div>
<dl class="key">
${POWERS.map((p) => html`<div><dt>${p.short}</dt><dd>The issuer could ${p.text}.</dd></div>`)}
<div><dt>Flagged</dt><dd>A list that Assay consults had named the issuer or its website as malicious.</dd></div>
<div><dt>Clear</dt><dd>The issuer had no power to approve, freeze or take back. It does not mean the asset is genuine or worth anything.</dd></div>
</dl>
<h2>What this list is</h2>
<p>These are the assets Assay chose to check. The contract cannot list its own records, so this is not
everything it may hold. The assets are on Stellar's public network. The contract is on the test network, where
data can be reset. Its address is <code>${snapshot.registry}</code>.</p>
`, html``);
}

function row(e: Entry): Html {
  const name = html`<th scope="row"><a href="${e.asset}.html">${e.code}</a> <code>${e.issuer.slice(0, 4)}…${e.issuer.slice(-4)}</code></th>`;
  const { record } = e;
  if (!record) return html`<tr>${name}<td colspan="6">No record</td></tr>\n`;
  const mark = (on: boolean) => html`<td class="mark">${on ? html`<b>Yes</b>` : "No"}</td>`;
  return html`<tr>${name}${POWERS.map((p) => mark((record.flags & p.bit) !== 0))}${mark(flagged(record))}<td>${SEVERITY[record.severity] ?? ""}</td><td>${day(record)}</td></tr>\n`;
}

function detail(snapshot: Snapshot, e: Entry): string {
  const script = html`<script src="live.js" type="module"></script>\n`;
  return layout(`${e.code} · Assay records`, html`
<h1>${e.code}</h1>
<p class="issuer">issued by <code>${e.issuer}</code></p>
${e.record ? recorded(snapshot, e.record) : missing()}
<section id="live" data-url="${RPC_URL}" data-request="${e.request}" data-result="${e.result}" hidden>
<h2>Is this still what the contract holds?</h2>
<p>Your browser can ask the contract now. This sends one request to ${new URL(RPC_URL).host} and needs no wallet.</p>
<p><button type="button">Ask the contract</button> <span role="status"></span></p>
</section>
<h2>Check it yourself</h2>
<p>This runs a new scan of the asset and compares it with the record. It needs the
<a href="${DOCS}/verifying.md">verified Assay program</a>.</p>
<pre><code>./assay verify ${e.asset}</code></pre>
<p>To read only the record, with the Stellar CLI and any account you have set up:</p>
<pre><code>stellar contract invoke --network testnet --source-account YOU --send=no \\
  --id ${snapshot.registry} \\
  -- get_safety --asset ${e.address}</code></pre>
`, script);
}

function missing(): Html {
  return html`<p class="lead">The contract holds no record for this asset.</p>
<p>Either it was never recorded or its record was withdrawn. The contract gives the same answer for both. This
says nothing about the asset.</p>`;
}

function recorded(snapshot: Snapshot, a: Attestation): Html {
  const age = ageInDays(a, readAt(snapshot));
  const old = age > OLD_AFTER_DAYS ? " It may no longer be true." : "";
  return html`<p class="lead">${headline(a)}</p>
<p class="notice"><strong>Recorded ${day(a)}, ${age} days before this page read it.</strong>${old}</p>
<ul>${notes(a).map((n) => html`<li>${n}</li>`)}</ul>
<h2>The record</h2>
<dl class="record">
<div><dt>Severity</dt><dd>${a.severity} (${SEVERITY[a.severity] ?? ""})</dd></div>
<div><dt>Flags</dt><dd>${a.flags}</dd></div>
<div><dt>Recorded at</dt><dd>${when(new Date(a.attestedAt * 1000))}</dd></div>
<div><dt>Evidence hash</dt><dd><code>${a.evidenceHash}</code></dd></div>
<div><dt>Encoding version</dt><dd>${a.preimageVersion ?? "Not stored by this contract"}</dd></div>
<div><dt>Read at</dt><dd>${when(readAt(snapshot))}, ledger ${snapshot.ledger}</dd></div>
</dl>
<h2>What the record does not say</h2>
<ul>
<li>Whether the issuer has changed anything since.</li>
<li>Whether the asset was ever rated higher or withdrawn before.</li>
<li>Whether the issuer will use a power it has, or is who it claims to be.</li>
</ul>`;
}
