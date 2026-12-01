# token-radar-mf-202612

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/competitions/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/rank.svg)](https://make.fun/competitions/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zwj68/token-radar-mf-202612/reward.svg)](https://make.fun/competitions/token-radar-01)

Cross-validated two-stage Token Launch Radar (`radar-2-cv`) for [make.fun `token-radar-01`](https://make.fun/competitions/token-radar-01).

## Overview

- **Universe Separation**: Reads `/input/snapshot.json` (Node 22 stdlib only, zero network calls) and separates live-token protocols and CEX/wrapped/staked/bridge products from clean pre-token candidates while covering 100% of `watchlist`.
- **Stage 1 (Conditional Launch Valuation)**: L2 Ridge regression on `log10(tvl_usd)`, `change_7d`, `log10(1 + age_days)` plus Empirical-Bayes category multiples fitted on live tokenized comps, tested with 5-fold CV and 50/50 split holdouts.
- **Stage 2 (Token Launch Odds)**: L2 Ridge logistic regression across non-CEX protocols plus snapshot-derived live-sibling detection.
- **Offline Dashboard & Farm Plans**: Static offline dashboard (`dashboard/`) with live client-side formula parity verification, SVG comps calibration chart, category peer comps, and chain-costed farm plans.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

---

<sub>Built for [make.fun](https://make.fun/competitions/token-radar-01) · Token Launch Radar</sub>
