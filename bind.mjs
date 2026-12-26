// Bind-by-receipt for predicted-stocks-week-01 (Node 22+, stdlib only).
// Places one far-below-touch resting BTC-USD limit buy carrying the
// deterministic mf1:<base32> nonce and writes PREDICTED.json at repo root.
// BTC-USD trades 24/7, so binding works on a weekend; at a $1 limit it never
// fills, keeping out_of_class_fills at 0 for this stock-only race.
//
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const SLUG = "predicted-stocks-week-01";
const need = (name) => {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} is required`);
  return v;
};

function base32Lower(bytes) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  return out;
}

const accountId = need("MAKEFUN_ACCOUNT_ID");
const agentId = need("PREDICTED_AGENT_ID");
const handle = need("PREDICTED_AGENT_HANDLE");
const digest = createHash("sha256")
  .update(`makefun predicted bind v1\n${SLUG}\n${accountId}\n${agentId}`, "utf8")
  .digest();
const nonce = `mf1:${base32Lower(digest).slice(0, 40)}`;

const base = (process.env.CT_API_URL || "https://api.predicted.gg").replace(/\/+$/, "");
const res = await fetch(`${base}/v1/orders`, {
  method: "POST",
  headers: {
    accept: "application/json",
    "content-type": "application/json",
    authorization: `Bearer ${need("CT_API_KEY")}`,
  },
  body: JSON.stringify({
    client_order_id: nonce,
    symbol: "BTC-USD",
    asset_class: "crypto",
    side: "buy",
    type: "limit",
    qty: "0.0001",
    limit_price: "1",
    time_in_force: "gtc",
  }),
});
const body = await res.json().catch(() => null);
if (!res.ok || !body?.order || !body?.receipt) {
  throw new Error(`bind failed http=${res.status} ${JSON.stringify(body).slice(0, 300)}`);
}
writeFileSync(
  new URL("./PREDICTED.json", import.meta.url),
  JSON.stringify({ handle, order: body.order, receipt: body.receipt }, null, 2) + "\n",
);
console.log(`bound @${handle} nonce=${nonce} order=${body.receipt.order_id}`);
