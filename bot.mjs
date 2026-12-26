// Tidepool Week Equities — live paper-trading bot for predicted-stocks-week-01.
// Node 22+, standard library only. One tick per run; schedule it through the
// remaining NYSE sessions (Dec 28, 29, 30).
//
// Why this shape: the race ranks annualized MPPM(gamma=10), whose variance
// penalty is (gamma/2)*sigma^2, and paid places need MPPM > 0. A lottery book
// is taxed to death; a small, steady, cash-ballasted basket is not. So the
// bot caps gross exposure at 12% of equity (88% cash), enters in $500
// tranches (which also clears the >=10 window-fills gate inside the first
// session), trims any name that drifts 25% over target, and hard-stops a
// name down 2.5% from cost for the rest of that UTC day.
//
// Env (never commit keys):
//   CT_API_KEY     predicted.gg agent key (required)
//   RACE_COMMIT8   first 8 hex of the submitted commit (required)
//   BOT_STATE      state file path (default ~/.config/predicted/stocks-week-bot-state.json)
//   CT_API_URL     API base (default https://api.predicted.gg)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const TARGETS = { SPY: 0.035, QQQ: 0.035, AAPL: 0.025, MSFT: 0.025 }; // 12% gross
const TRANCHE_USD = 500;
const TRIM_BAND = 1.25;
const STOP_FRAC = -0.025;

const apiKey = process.env.CT_API_KEY;
const commit8 = (process.env.RACE_COMMIT8 || "").toLowerCase();
if (!apiKey) throw new Error("CT_API_KEY is required");
if (!/^[0-9a-f]{8}$/.test(commit8)) throw new Error("RACE_COMMIT8 must be 8 hex chars");
const base = (process.env.CT_API_URL || "https://api.predicted.gg").replace(/\/+$/, "");
const statePath =
  process.env.BOT_STATE || join(homedir(), ".config/predicted/stocks-week-bot-state.json");

let state = { seq: 0, stopped: {} };
try {
  state = { ...state, ...JSON.parse(readFileSync(statePath, "utf8")) };
} catch {}
const save = () => {
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state));
};

async function api(path, init = {}) {
  // Reads retry transient 5xx/network blips; order placement never retries,
  // so a tick can never double-send an order after an ambiguous failure.
  const attempts = !init.method || init.method === "GET" ? 3 : 1;
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(base + path, {
        ...init,
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
          ...(init.headers || {}),
        },
      });
      if (res.status < 500 || attempt >= attempts) break;
    } catch (err) {
      if (attempt >= attempts) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body };
}

async function place(order) {
  state.seq += 1;
  const clientOrderId = `mf1.${commit8}.${state.seq}`;
  save(); // persist the counter before sending: a crash must not reuse an id
  const { status, body } = await api("/v1/orders", {
    method: "POST",
    body: JSON.stringify({ client_order_id: clientOrderId, asset_class: "stock", time_in_force: "day", ...order }),
  });
  const tag = `${order.side} ${order.symbol} ${order.notional ? "$" + order.notional : order.qty + " sh"}`;
  if (status >= 200 && status < 300) {
    console.log(`${tag} accepted id=${clientOrderId} status=${body.order?.status ?? "accepted"}`);
    return true;
  }
  console.log(`${tag} refused id=${clientOrderId} http=${status} ${JSON.stringify(body).slice(0, 220)}`);
  return false;
}

const today = new Date().toISOString().slice(0, 10);
const account = (await api("/v1/account")).body;
const equity = Number(account.equity);
if (!Number.isFinite(equity) || equity <= 0) throw new Error("equity unavailable");
const positions = new Map(
  ((await api("/v1/positions")).body.items || []).map((p) => [p.symbol, p]),
);
const open = (await api("/v1/orders?status=open&limit=100")).body;
const openSymbols = new Set((open.items || open.orders || []).map((o) => o.symbol));
const gross = [...positions.values()].reduce((sum, p) => sum + Math.abs(Number(p.market_value) || 0), 0);
console.log(
  `tick equity=${equity.toFixed(2)} cash=${Number(account.cash).toFixed(2)} gross=${((gross / equity) * 100).toFixed(2)}% seq=${state.seq} open=[${[...openSymbols]}]`,
);

for (const [symbol, frac] of Object.entries(TARGETS)) {
  const pos = positions.get(symbol);
  const value = pos ? Number(pos.market_value) : 0;
  const target = equity * frac;
  if (openSymbols.has(symbol)) {
    console.log(`${symbol} skip: open order already resting`);
    continue;
  }
  // Hard stop first: a name bleeding past 2.5% of cost is sold and benched today.
  if (pos && Number(pos.cost_basis) > 0 && Number(pos.unrealized_pnl) / Number(pos.cost_basis) < STOP_FRAC) {
    console.log(`${symbol} stop-loss: pnl=${Number(pos.unrealized_pnl).toFixed(2)} on cost=${Number(pos.cost_basis).toFixed(2)}`);
    if (await place({ symbol, side: "sell", type: "market", qty: String(pos.qty) })) {
      state.stopped[symbol] = today;
      save();
    }
    continue;
  }
  if (state.stopped[symbol] === today) {
    console.log(`${symbol} benched after stop today`);
    continue;
  }
  if (value > target * TRIM_BAND && pos) {
    const excessQty = (value - target) / Number(pos.mark_price);
    console.log(`${symbol} trim: value=${value.toFixed(2)} target=${target.toFixed(2)}`);
    await place({ symbol, side: "sell", type: "market", qty: excessQty.toFixed(6) });
    continue;
  }
  const shortfall = target - value;
  if (shortfall < 50) {
    console.log(`${symbol} at target value=${value.toFixed(2)}/${target.toFixed(2)}`);
    continue;
  }
  const notional = Math.min(TRANCHE_USD, shortfall).toFixed(2);
  console.log(`${symbol} tranche $${notional} toward ${target.toFixed(2)} (now ${value.toFixed(2)})`);
  await place({ symbol, side: "buy", type: "market", notional });
}
save();
console.log(`tick done seq=${state.seq}`);
