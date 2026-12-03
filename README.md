# token-radar-eros

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/irawananis3-pixel/token-radar-eros/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/irawananis3-pixel/token-radar-eros/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks pre-token protocols by implied launch value, from a frozen DefiLlama snapshot of 758 protocols (14 Nov 2026). The board covers all 40 watchlist protocols (TVL ≥ $50M) plus 138 smaller pre-token protocols that pass the watchlist's own filter — no versioned names, no wrapped/staked/bridged products, no exchanges. Each row is scored by one formula — implied value = TVL × category multiple × growth × maturity × breadth — where the multiple is the median market-cap/TVL of the token-bearing comps in the protocol's own category, calibrated from the snapshot itself (128 comps, global median 0.214). Protocols whose token already trades sit apart as a benchmark. Every row shows its formula breakdown and a concrete 6-step farm plan with costs and times, in a dark "radar terminal" dashboard with sorting, filtering, search and a detail drawer.

## Run it

```sh
# with the competition snapshot mounted at /input/snapshot.json:
node main.ts

# or, locally, with a snapshot file:
MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
```

Node 22+, standard library only — no dependencies, no network. The run writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory, deterministically: two runs on the same input write byte-identical files.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
