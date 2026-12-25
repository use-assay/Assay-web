// Repeats the read this page was built from and compares the two raw answers.

/** The value the contract returns when it holds no record. */
const NO_RECORD = "AAAAAQ==";

/**
 * @param {string} recorded the answer the page was built from
 * @param {any} body the JSON-RPC reply
 */
export function compare(recorded, body) {
  const now = body?.result?.results?.[0]?.xdr;
  if (typeof now !== "string" || now === "" || body.result.error) {
    return "The contract could not be read. That says nothing about the record.";
  }
  if (now === recorded) return "Yes. The contract returned exactly the same record just now.";
  if (now === NO_RECORD) return "No. The contract no longer holds a record for this asset.";
  return "No. The record has changed since this page was built, so do not rely on what is shown here.";
}

if (typeof document !== "undefined") {
  const section = /** @type {HTMLElement} */ (document.getElementById("live"));
  const button = /** @type {HTMLButtonElement} */ (section.querySelector("button"));
  const status = /** @type {HTMLElement} */ (section.querySelector("[role=status]"));
  const { url = "", request = "", result = "" } = section.dataset;
  section.hidden = false;
  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "Asking…";
    let body = null;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: { transaction: request },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) body = await response.json();
    } catch {
      // Reported below: an unreadable contract is not an absent record.
    }
    status.textContent = compare(result, body);
    button.disabled = false;
  });
}
