# token-radar-mf-202612

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/competitions/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/rank.svg)](https://make.fun/competitions/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/reward.svg)](https://make.fun/competitions/token-radar-01)

Cross-validated empirical Token Launch Radar (`radar-6-eb`) for [make.fun `token-radar-01`](https://make.fun/bounty/token-radar-01).

## Overview

- **758-Protocol Partition (`partitionSnapshot758`)**: Reads `/input/snapshot.json` (Node 22+ stdlib only, zero network calls) and partitions all 758 snapshot protocols into mutually exclusive buckets (`40` Watchlist + `20` Parent-Linked >= `$50M` + `138` Early < `$50M` = `198` unrecorded-token board rows; `144` Excluded CEX/Bridge/LST/Versioned/Wrapped; `416` Already-Trading Token Comps, all `402` non-CEX and `144` excluded exposed in full).
- **Stage 1 Conditional Valuation (`fitHeldOutValueModel`)**: Huber-IRLS Ridge + Empirical-Bayes category residuals (`k=30`) predicting conditional launch `implied_value_usd` if the protocol's record stayed as is (not multiplied by `token_odds`). Candidate terms—including bounded `7d TVL Flow (tanh)` and a synthetic `Noise Control` hash term—are tested via `ablateTwoHoldouts` on BOTH Test 1 (5-fold TVL-stratified CV) and Test 2 (chronological `listed_at` split), kept iff BOTH improve (`0.9873 -> 0.9000` T1, `0.9453 -> 0.8187` T2; `7d Flow` and `Noise Control` pruned).
- **Stage 2 Peer Record Rate (`fitPeerTokenRecordOdds`)**: Separate L2 Ridge logistic regression across `702` non-CEX protocols gated by dual-holdout ablation (`AUC 0.7513` T1, `0.6797` T2; keeps `7d TVL Flow`, `Noise Control` pruned).
- **Dated Costed Farm Plans & Offline Parity (`buildCostedFarmPlan` / `verifySnapshotParity`)**: Shared [`dashboard/model.js`](dashboard/model.js) runs identically in Node and browser, yielding dated 6-step plans anchored to `as_of`, category-specific tx cadences, `<= -20%` 7d TVL outflow caution gates, exact gross/net pool-share arithmetic, `$/hr`, and `0` parity mismatches across all 198 rows.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Built for [make.fun · token-radar-01](https://make.fun/bounty/token-radar-01) · Empirical Token Launch Radar (`radar-6-eb`)</sub>
