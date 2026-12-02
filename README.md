# token-radar-mf-202612

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/competitions/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/rank.svg)](https://make.fun/competitions/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/reward.svg)](https://make.fun/competitions/token-radar-01)

Conformal dual-holdout Token Launch Radar (`radar-7-conformal`) for [make.fun `token-radar-01`](https://make.fun/bounty/token-radar-01).

## Overview

- **758-Protocol Ledger Conservation (`partitionSnapshot758`)**: Reads `/input/snapshot.json` (Node 22+ stdlib only, zero network calls) and partitions all 758 protocols into mutually exclusive buckets (`40` Watchlist + `20` Off-List >= `$50M` parent-linked + `138` Early < `$50M` = `198` board rows; `144` Excluded CEX/Bridge/LST/Versioned/Wrapped; `92` Clean Priced Comps + `152` Clean Tokens w/o MCap + `172` Excluded Live Tokens = `416` live tokens). Every bucket sums to `758` (`0` unaccounted) and `0/198` ranked names appear in source code.
- **Stage 1 Conditional Value + Conformal Intervals (`fitValueModel`, `scoreValue`)**: Huber/Ridge log-MCap fit on `n=92` clean comps with Empirical-Bayes category shrinkage (`k=64`) and finite-sample leverage-adjusted LOO conformal quantiles (`P25-75`, `P10-90`). Dual-holdout ablation (`ablateTwoHoldouts`) prunes uninformative terms (`7d Flow`, `ln Age`, `ln Chains`, and synthetic `hash noise`), beating a flat `0.24x` median multiple on both LOO (`×4.65 -> ×3.22`) and chronological Walk-Forward (`×4.69 -> ×2.45`, `42 -> 28`) with exact empirical interval coverage (`50%` / `80%` LOO, `54%` / `68%` WF).
- **Stage 2 Two-Year Conditional Launch Hazard (`fitOddsModel`, `scoreOdds`)**: Ridge logistic survival curve across `442` clean peers (`383` dated, `229 -> 154` WF), reducing Brier score from `0.2485` to `0.1912` (10-fold CV, `70%` acc) and `0.3025` to `0.2110` (WF, `68%` acc), while rejecting `ln Chains` and `hash noise`.
- **Implied Value, Family Attribution & Bootstrap Stability (`bootstrapStability`)**: `implied_value_usd = round(IfLaunches_P50 × h2y × parent_or_sibling_factor)` (`0.55x` for parent-linked `sub_protocol`, `0.35x` for `has_live_sibling`), with deterministic `200`-refit bootstrap (`Mulberry32` + Hessian Cholesky) reporting `rank_p10–rank_p90` stability bands and coefficient SEs.
- **Pro-Rata Yield-Aware Farm Plans (`buildCostedFarmPlan`, `verifyBoardParity`)**: Shared [`dashboard/model.js`](dashboard/model.js) drives both `main.ts` and the offline dashboard, modeling pool dilution (`cap / (tvl + cap)`), carry cost vs `4.5%` T-bill, chain-specific gas, and `<= -20%` 7d outflow caution gates (`18 FARM`, `82 THIN`, `2 CAUTION`, `96 SKIP` at default `$5,000` ticket, `0` parity mismatches).

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Built for [make.fun · token-radar-01](https://make.fun/bounty/token-radar-01) · Conformal Empirical Token Launch Radar (`radar-7-conformal`)</sub>
