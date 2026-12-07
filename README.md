# token-radar-eros

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/irawananis3-pixel/token-radar-eros/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/irawananis3-pixel/token-radar-eros/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks pre-token protocols by expected launch value, from a frozen DefiLlama snapshot of 758 protocols (14 Nov 2026). The board covers all 40 watchlist protocols (TVL ≥ $50M) plus 138 smaller pre-token protocols that pass the watchlist's own filter — no versioned names, no wrapped/staked/bridged products, no exchanges. Each row is scored by one fitted size curve — log10(market cap) on log10(TVL) plus a shrunk category offset, fitted by least squares on the 113 traded comps — times its launch odds: the ranked value is the expected launch value, not the fitted value alone. Age is not in the price — it predicts whether a token launches, not how big it is: the age coefficient fitted on old listings alone swings to +1.01 against −0.02 on the full fit, and keeping it in the price lost the 730-day walk-forward. Growth is not in the price either — its coefficient 0.38 ± 1.08 (t=0.35, p=0.73) is indistinguishable from zero, and dropping it improves leave-one-out; the 7-day change stays on the board as a column, visible but not fitted. The peer multiple (median mcap/TVL of the category's comps) is kept as supporting evidence in the detail view. Each row's band uses its own category's residual spread, shrunk toward the global one with the same k=8 as the offsets (RWA ×3.44, Canonical Bridge ×9.22, most categories near the global ×5.34). Launch odds are the observed share with a token per age bucket, read off all 758 protocols and pooled where neighbouring buckets are statistically the same rate — five-fold cross-validated log-loss 0.614, against 0.626 for the logistic curve v5 used; age-unknown protocols keep their own observed rate (protocols with no date are mostly old ones — 79% already have a token). Farm verdicts are expected value on a $1,000 ticket (7.5% airdrop share, gas + 8%/yr opportunity cost, net ≥ $25 is FARM). Held-out validation is printed on the page, next to the flat baseline — leave-one-out ×6.20 vs flat ×7.32 (TVL-only ×6.12), walk-forward wins 3/3 splits by listing date (365d ×5.56, 730d ×4.99, 1095d ×5.19), a second leave-one-out on the 96 live-token comps alone (×3.43 vs flat ×5.11), Spearman(expected value, TVL) 0.790, and a per-category fit table. Protocols whose token already trades sit apart as a benchmark. Every row shows its formula breakdown, its three nearest traded comps, and a concrete 6-step farm plan with costs and times, in a dark "radar terminal" dashboard with sorting, filtering, search and a detail drawer.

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
