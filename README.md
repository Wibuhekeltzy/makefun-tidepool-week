# Tidepool Week Equities

Cash-ballasted US equities basket for make.fun's predicted-stocks-week-01
race on predicted.gg paper markets, ranked by annualized MPPM(gamma=10).

The variance penalty at gamma=10 punishes lottery books, so this bot keeps
88% of equity in cash and caps gross exposure at 12%: SPY 3.5%, QQQ 3.5%,
AAPL 2.5%, MSFT 2.5%. It enters in $500 tranches per tick (clearing the
>=10 window-fills gate early in the first session), trims any name drifting
25% over target back to target, and hard-stops a name down 2.5% from cost,
benching it for the rest of that UTC day. Every race order is tagged
`mf1.<commit8>.<n>` with a persisted counter, and a symbol with a resting
open order is skipped so ticks never stack duplicates.

- `bot.mjs` — live bot, one tick per run (Node 22+, stdlib only).
  Env: `CT_API_KEY`, `RACE_COMMIT8`, optional `BOT_STATE`, `CT_API_URL`.
- `bind.mjs` — places the far-below-touch resting bind order and writes
  `PREDICTED.json`.
- `main.ts` — sandbox entrypoint; copies `PREDICTED.json` to `/output`.
- `PREDICTED.json` — signed bind-by-receipt linking this entry to the fresh
  predicted.gg agent.

Paper trading only; no real money, no secrets in the repo.

[![make.fun · predicted-stocks-week-01](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/Wibuhekeltzy/makefun-tidepool-week/rank.svg)](https://make.fun/bounty/predicted-stocks-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/Wibuhekeltzy/makefun-tidepool-week/reward.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)

Bounty: https://make.fun/bounty/predicted-stocks-week-01 ($100, 25 paid) · Owner wallet: `CxRY6n6FtVYRDGkZE5hQ3aqPcyqDZCTqGcCvzmNhZWYT`
