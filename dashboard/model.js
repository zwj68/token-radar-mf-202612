// Empirical Token Launch Radar Engine (radar-3-eb) — zero external URLs/deps.
// Shared identically by main.ts (Node 22) and offline browser dashboard (app.js).
// Language rule: DefiLlama's index is not proof; protocols "record no token".
(function (root, factory) {
const api = factory();
if (typeof module === 'object' && module.exports) module.exports = api;
root.TokenRadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
'use strict';
const MODEL_VERSION = 'radar-3-eb', DAY_MS = 86400000, EB_VAL_K = 30, EB_ODD_K = 40;
const VER_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRAP_RE = /\b(wrapped|staked|staking)\b/i;
const EXCH = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const INFRA = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const GENERIC = new Set(['defi', 'protocol', 'finance', 'swap', 'vault', 'yield', 'pool', 'staking', 'liquid', 'bridge', 'chain', 'labs', 'network', 'capital', 'markets', 'market', 'money', 'trade', 'perps', 'exchange', 'wrapped', 'staked', 'coin', 'token', 'dollar', 'global', 'core', 'prime', 'basis', 'onchain']);
const L2_GAS = new Set(['arbitrum', 'base', 'optimism', 'polygon', 'bsc', 'avalanche', 'linea', 'scroll', 'ink', 'sonic', 'mantle', 'unichain', 'berachain', 'katana', 'blast', 'mode', 'zksync era']);
const FAST_GAS = new Set(['solana', 'sui', 'aptos', 'stellar', 'ton', 'tron', 'hyperliquid l1', 'hyperevm', 'plasma', 'monad', 'starknet', 'sei', 'near']);

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r2 = (n) => Math.round(n * 100) / 100, r4 = (n) => Math.round(n * 1e4) / 1e4, r6 = (n) => Math.round(n * 1e6) / 1e6;
const dot = (w, x) => w.reduce((s, wi, i) => s + wi * x[i], 0);
const hasTok = (p) => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
const hasTicker = (p) => p.gecko_id !== null || p.symbol !== null;

const ageDays = (asOf, listed) => {
  if (!listed) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${listed}T00:00:00Z`);
  return isFinite(a) && isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY_MS)) : null;
};

const exclRule = (p) => p.category === 'CEX' ? 'CEX custody'
  : p.category && INFRA.has(p.category) ? `Infra (${p.category})`
  : VER_RE.test(p.name) ? 'Versioned release'
  : WRAP_RE.test(p.name) ? 'Wrapped/staked'
  : EXCH.some((e) => p.name.startsWith(e)) ? 'Exchange-branded' : null;

const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function spearman(xs, ys) {
  const n = xs.length; if (n < 2) return 0;
  const rk = (a) => {
    const ix = a.map((v, i) => ({ v, i })).sort((p, q) => p.v - q.v), out = new Array(n);
    for (let i = 0, j; i < n; i = j + 1) { for (j = i; j + 1 < n && ix[j + 1].v === ix[i].v; j++); for (let k = i; k <= j; k++) out[ix[k].i] = (i + j) / 2 + 1; }
    return out;
  };
  const rx = rk(xs), ry = rk(ys), mx = (n + 1) / 2; let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = rx[i] - mx, b = ry[i] - mx; num += a * b; dx += a * a; dy += b * b; }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

function rocAuc(labels, probs) {
  let pos = 0, wins = 0;
  for (let i = 0; i < labels.length; i++) if (labels[i] === 1) {
    pos++; for (let j = 0; j < labels.length; j++) if (labels[j] === 0) wins += probs[i] > probs[j] ? 1 : probs[i] === probs[j] ? 0.5 : 0;
  }
  const neg = labels.length - pos; return pos && neg ? wins / (pos * neg) : 0.5;
}

function solveLin(A, b) {
  const k = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < k; i++) {
    let piv = i; for (let r = i + 1; r < k; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    [M[i], M[piv]] = [M[piv], M[i]];
    const div = Math.abs(M[i][i]) < 1e-12 ? 1e-12 : M[i][i];
    for (let j = i; j <= k; j++) M[i][j] /= div;
    for (let r = 0; r < k; r++) if (r !== i) { const f = M[r][i]; for (let j = i; j <= k; j++) M[r][j] -= f * M[i][j]; }
  }
  return M.map((r) => r[k]);
}

function fitHuberRidge(X, y, lams, delta) {
  const k = lams.length, wt = new Array(X.length).fill(1); let w = new Array(k).fill(0);
  for (let it = 0; it < (delta > 0 ? 12 : 1); it++) {
    const A = lams.map((l, i) => lams.map((_, j) => (i === j ? l : 0))), b = new Array(k).fill(0);
    for (let n = 0; n < X.length; n++) for (let i = 0; i < k; i++) { b[i] += wt[n] * X[n][i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += wt[n] * X[n][i] * X[n][j]; }
    w = solveLin(A, b);
    if (delta > 0) for (let n = 0; n < X.length; n++) { const r = Math.abs(y[n] - dot(w, X[n])); wt[n] = r <= delta ? 1 : delta / r; }
  }
  return w;
}

function fitLogReg(X, y, lams) {
  const k = X[0].length, w = new Array(k).fill(0);
  for (let it = 0; it < 25; it++) {
    const g = new Array(k).fill(0), H = lams.map((l, i) => lams.map((_, j) => (i === j ? l : 0)));
    for (let n = 0; n < X.length; n++) {
      const pi = 1 / (1 + Math.exp(-clamp(dot(w, X[n]), -20, 20))), wt = pi * (1 - pi) + 1e-6;
      for (let i = 0; i < k; i++) { g[i] += (pi - y[n]) * X[n][i]; for (let j = 0; j < k; j++) H[i][j] += wt * X[n][i] * X[n][j]; }
    }
    for (let i = 0; i < k; i++) g[i] += lams[i] * w[i];
    const step = solveLin(H, g); for (let i = 0; i < k; i++) w[i] -= step[i];
  }
  return w;
}

// Partition all 758 snapshot protocols into mutually exclusive conserved buckets.
function partitionSnapshot758(snapshot) {
  const bySlug = new Map(), liveRoots = new Set(), seen = new Set();
  snapshot.protocols.forEach((p) => {
    bySlug.set(p.slug, p);
    if (hasTok(p)) { const w0 = p.slug.split('-')[0] || ''; if (w0.length >= 4 && !GENERIC.has(w0)) liveRoots.add(w0); }
  });
  const watchlist = [], subProtocol = [], early = [], excluded = [], live = []; let liveCex = 0;
  snapshot.watchlist.forEach((s) => { const p = bySlug.get(s); if (p) { watchlist.push(p); seen.add(s); } });
  snapshot.protocols.forEach((p) => {
    if (seen.has(p.slug)) return; seen.add(p.slug);
    if (hasTok(p)) { live.push(p); if (p.category === 'CEX') liveCex++; return; }
    const r = exclRule(p);
    if (r !== null) excluded.push({ p, reason: r });
    else if (p.tvl_usd >= snapshot.floor_usd) subProtocol.push(p);
    else early.push(p);
  });
  const sum = watchlist.length + subProtocol.length + early.length + excluded.length + live.length;
  if (sum !== snapshot.protocols.length) throw new Error(`partitionSnapshot758 error: ${sum}`);
  return {
    total: snapshot.protocols.length, watchlist, subProtocol, early, excluded, live, liveNonCex: live.length - liveCex, liveRoots,
    mcapComps: live.filter((p) => p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX').sort((a, b) => a.tvl_usd - b.tvl_usd || (a.slug < b.slug ? -1 : 1)),
    oddsUniverse: snapshot.protocols.filter((p) => p.category !== 'CEX').sort((a, b) => a.tvl_usd - b.tvl_usd || (a.slug < b.slug ? -1 : 1))
  };
}

const hasSibling = (p, roots) => !hasTok(p) && (p.slug.split('-')[0] || '').length >= 4 && !GENERIC.has(p.slug.split('-')[0]) && roots.has(p.slug.split('-')[0]);

const VAL_TERMS = [
  { key: 'log10_tvl', label: 'log10(tvl_usd) - 8', lam: 2, fn: (p) => Math.log10(Math.max(1, p.tvl_usd)) - 8 },
  { key: 'log10_age', label: 'log10(1+age) - 2.5', lam: 20, fn: (p, a) => Math.log10(1 + (ageDays(a, p.listed_at) ?? 365)) - 2.5 },
  { key: 'is_multi', label: 'Multi-chain (>1)', lam: 60, fn: (p) => (p.chains.length > 1 ? 1 : 0) },
  { key: 'eb_cat', label: 'EB Cat Residual (k=30)', lam: 0, eb: 1 },
  { key: 'change_7d', label: '7d TVL Flow', lam: 100, fn: (p) => clamp(p.change_7d ?? 0, -40, 80) / 100 },
  { key: 'no_age', label: 'Unlisted Age Flag', lam: 60, fn: (p, a) => (ageDays(a, p.listed_at) === null ? 1 : 0) },
  { key: 'log2_chains', label: 'log2(1+chains)', lam: 60, fn: (p) => Math.log2(1 + Math.max(1, p.chains.length)) - 1.5 }
];

const ODD_TERMS = [
  { key: 'log10_tvl', label: 'log10(tvl_usd) - 7.5', lam: 4, fn: (p) => Math.log10(Math.max(1, p.tvl_usd)) - 7.5 },
  { key: 'log10_age', label: 'log10(1+age) - 2.5', lam: 8, fn: (p, a) => Math.log10(1 + (ageDays(a, p.listed_at) ?? 365)) - 2.5 },
  { key: 'no_age', label: 'Unlisted Age Flag', lam: 8, fn: (p, a) => (ageDays(a, p.listed_at) === null ? 1 : 0) },
  { key: 'log2_chains', label: 'log2(1+chains)', lam: 8, fn: (p) => Math.log2(1 + Math.max(1, p.chains.length)) - 1.5 },
  { key: 'change_7d', label: '7d TVL Flow', lam: 12, fn: (p) => clamp(p.change_7d ?? 0, -60, 120) / 100 },
  { key: 'eb_cat_logit', label: 'Centered EB Cat Logit', lam: 20, catLogit: 1 },
  { key: 'is_deriv', label: 'Infra / Deriv Flag', lam: 8, fn: (p) => (exclRule(p) !== null ? 1 : 0) }
];

const starterLog10 = (p, asOf) => Math.log10(Math.max(1, Math.round(p.tvl_usd * 0.25 * (1 + clamp(p.change_7d ?? 0, -60, 120) / 200) * (0.6 + Math.min(ageDays(asOf, p.listed_at) ?? 365, 1095) / 1095 * 0.4))));
const valVec = (p, a, keys) => [1, ...VAL_TERMS.filter((t) => !t.eb && keys.includes(t.key)).map((t) => t.fn(p, a))];

function fitHeldOutValueModel(train, asOf, keys) {
  const lams = [0, ...VAL_TERMS.filter((t) => !t.eb && keys.includes(t.key)).map((t) => t.lam)];
  const X = train.map((p) => valVec(p, asOf, keys)), y = train.map((p) => Math.log10(p.mcap_usd)), w = fitHuberRidge(X, y, lams, 1.0), catAdj = {};
  if (keys.includes('eb_cat')) {
    const bc = {}; train.forEach((p, i) => (bc[p.category || 'Other'] = bc[p.category || 'Other'] || []).push(clamp(y[i] - dot(w, X[i]), -1.5, 1.5)));
    Object.entries(bc).forEach(([c, arr]) => { catAdj[c] = arr.reduce((a, b) => a + b, 0) / (arr.length + EB_VAL_K); });
  }
  return { w, catAdj, termKeys: [...keys] };
}

const scoreRowValue = (p, asOf, mod) => {
  const adj = mod.catAdj[p.category || 'Other'] || 0, lm = dot(mod.w, valVec(p, asOf, mod.termKeys)) + adj;
  return { implied_value_usd: Math.max(1, Math.round(10 ** lm)), cat_comp_adj: r6(adj), log10_pred: lm };
};

function oddVec(p, a, keys, catRates, gRate) {
  const gl = Math.log(gRate / (1 - gRate)), v = [1];
  ODD_TERMS.forEach((t) => {
    if (!keys.includes(t.key)) return;
    if (t.catLogit) { const r = clamp(catRates[p.category || 'Other'] ?? gRate, 0.02, 0.98); v.push(Math.log(r / (1 - r)) - gl); }
    else v.push(t.fn(p, a));
  });
  return v;
}

function fitPeerTokenRecordOdds(train, asOf, keys) {
  const y = train.map((p) => (hasTicker(p) ? 1 : 0)), gRate = clamp(y.reduce((a, b) => a + b, 0) / Math.max(1, y.length), 0.02, 0.98), bc = {};
  train.forEach((p, i) => (bc[p.category || 'Other'] = bc[p.category || 'Other'] || []).push(y[i]));
  const catRates = {}; Object.entries(bc).forEach(([c, arr]) => { catRates[c] = clamp((arr.reduce((a, b) => a + b, 0) + EB_ODD_K * gRate) / (arr.length + EB_ODD_K), 0.02, 0.98); });
  return { w: fitLogReg(train.map((p) => oddVec(p, asOf, keys, catRates, gRate)), y, [0, ...ODD_TERMS.filter((t) => keys.includes(t.key)).map((t) => t.lam)]), catRates, globalRate: gRate, termKeys: [...keys] };
}

const scoreRowOdds = (p, asOf, mod) => clamp(1 / (1 + Math.exp(-clamp(dot(mod.w, oddVec(p, asOf, mod.termKeys, mod.catRates, mod.globalRate)), -20, 20))), 0.03, 0.96);

function evalVal(comps, oldC, newC, asOf, keys) {
  const t1Y = [], t1P = [], t1S = [], t2Y = [], t2P = [], t2S = [];
  for (let f = 0; f < 5; f++) {
    const m = fitHeldOutValueModel(comps.filter((_, i) => i % 5 !== f), asOf, keys);
    comps.filter((_, i) => i % 5 === f).forEach((p) => { t1Y.push(Math.log10(p.mcap_usd)); t1P.push(scoreRowValue(p, asOf, m).log10_pred); t1S.push(starterLog10(p, asOf)); });
  }
  [[oldC, newC], [newC, oldC]].forEach(([tr, te]) => {
    const m = fitHeldOutValueModel(tr, asOf, keys);
    te.forEach((p) => { t2Y.push(Math.log10(p.mcap_usd)); t2P.push(scoreRowValue(p, asOf, m).log10_pred); t2S.push(starterLog10(p, asOf)); });
  });
  const m = (yt, yp) => {
    let mse = 0, mae = 0, hub = 0; const fac = [];
    yt.forEach((y, i) => { const e = Math.abs(y - yp[i]); mse += e * e; mae += e; hub += e <= 1 ? 0.5 * e * e : e - 0.5; fac.push(Math.abs(10 ** e - 1)); });
    return { rmse: Math.sqrt(mse / yt.length), mae: mae / yt.length, huber: hub / yt.length, medErr: median(fac), rho: spearman(yt, yp) };
  };
  return { t1: m(t1Y, t1P), t1Sta: m(t1Y, t1S), t2: m(t2Y, t2P), t2Sta: m(t2Y, t2S) };
}

function evalOdd(univ, coA, coB, asOf, keys) {
  const run = (tr, te) => { const m = fitPeerTokenRecordOdds(tr, asOf, keys); return te.map((p) => ({ y: hasTicker(p) ? 1 : 0, p: clamp(scoreRowOdds(p, asOf, m), 1e-4, 1 - 1e-4) })); };
  let r1 = []; for (let f = 0; f < 5; f++) r1 = r1.concat(run(univ.filter((_, i) => i % 5 !== f), univ.filter((_, i) => i % 5 === f)));
  const m = (arr) => { let br = 0, ll = 0; arr.forEach((x) => { br += (x.y - x.p) ** 2; ll -= x.y * Math.log(x.p) + (1 - x.y) * Math.log(1 - x.p); }); return { brier: br / arr.length, logLoss: ll / arr.length, auc: rocAuc(arr.map((x) => x.y), arr.map((x) => x.p)) }; };
  return { t1: m(r1), t2: m(run(coA, coB)) };
}

// Dual-holdout forward stepwise feature gate: retain a term iff it improves BOTH Test 1 & Test 2.
function ablateTwoHoldouts(mcapComps, oddsUniverse, asOf) {
  const byDate = (a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : (a.slug < b.slug ? -1 : 1));
  const datedC = mcapComps.filter((p) => p.listed_at).sort(byDate), medC = datedC[Math.floor(datedC.length / 2)].listed_at;
  const oldC = datedC.filter((p) => p.listed_at <= medC), newC = datedC.filter((p) => p.listed_at > medC);
  let keptV = [], prevV = evalVal(mcapComps, oldC, newC, asOf, keptV);
  const vRow = (step, decision, t1, t2) => ({ step, decision, t1_rmse: r4(t1.rmse), t1_hub: r4(t1.huber), t2_rmse: r4(t2.rmse), t2_hub: r4(t2.huber) });
  const valAbl = [vRow('Starter 0.25x TVL', 'BASELINE', prevV.t1Sta, prevV.t2Sta), vRow('Intercept Only', 'BASE', prevV.t1, prevV.t2)];
  VAL_TERMS.forEach((t) => {
    const cand = [...keptV, t.key], nxt = evalVal(mcapComps, oldC, newC, asOf, cand);
    const keep = nxt.t1.huber < prevV.t1.huber - 1e-5 && nxt.t1.rmse <= prevV.t1.rmse + 1e-5 && nxt.t2.huber < prevV.t2.huber - 1e-5 && nxt.t2.rmse <= prevV.t2.rmse + 1e-5;
    valAbl.push(vRow(`+ ${t.label}`, keep ? 'KEPT' : 'PRUNED', nxt.t1, nxt.t2));
    if (keep) { keptV = cand; prevV = nxt; }
  });
  const datedU = oddsUniverse.filter((p) => p.listed_at).sort(byDate), undatU = oddsUniverse.filter((p) => !p.listed_at), medU = datedU[Math.floor(datedU.length / 2)].listed_at;
  const coA = datedU.filter((p) => p.listed_at <= medU).concat(undatU.filter((_, i) => i % 2 === 0)), coB = datedU.filter((p) => p.listed_at > medU).concat(undatU.filter((_, i) => i % 2 === 1));
  let keptO = [], prevO = evalOdd(oddsUniverse, coA, coB, asOf, keptO);
  const oRow = (step, decision, t1, t2) => ({ step, decision, t1_ll: r4(t1.logLoss), t1_auc: r4(t1.auc), t2_ll: r4(t2.logLoss), t2_auc: r4(t2.auc) });
  const oddAbl = [oRow('Global Token Rate', 'BASE', prevO.t1, prevO.t2)];
  ODD_TERMS.forEach((t) => {
    const cand = [...keptO, t.key], nxt = evalOdd(oddsUniverse, coA, coB, asOf, cand);
    const keep = nxt.t1.logLoss < prevO.t1.logLoss - 1e-5 && nxt.t2.logLoss < prevO.t2.logLoss - 1e-5;
    oddAbl.push(oRow(`+ ${t.label}`, keep ? 'KEPT' : 'PRUNED', nxt.t1, nxt.t2));
    if (keep) { keptO = cand; prevO = nxt; }
  });
  return {
    valueRetained: keptV, oddsRetained: keptO, valueAblation: valAbl, oddsAblation: oddAbl,
    validation: {
      n_mcap_comps: mcapComps.length, median_date_comps: medC, n_odds_universe: oddsUniverse.length, median_date_odds: medU,
      cv5_model_rmse: r4(prevV.t1.rmse), cv5_starter_rmse: r4(prevV.t1Sta.rmse), cv5_model_mae: r4(prevV.t1.mae), cv5_model_med_err: r4(prevV.t1.medErr),
      cv5_starter_med_err: r4(prevV.t1Sta.medErr), chrono_model_rmse: r4(prevV.t2.rmse), chrono_starter_rmse: r4(prevV.t2Sta.rmse),
      odds_cv5_logloss: r4(prevO.t1.logLoss), odds_cv5_brier: r4(prevO.t1.brier), odds_cv5_auc: r4(prevO.t1.auc), odds_chrono_logloss: r4(prevO.t2.logLoss), odds_chrono_auc: r4(prevO.t2.auc)
    }
  };
}

function execChainOf(chains) {
  const list = chains && chains.length ? chains : ['Ethereum']; let best = list[0], gas = 999;
  for (const ch of list) {
    const c = ch.toLowerCase(), g = c === 'ethereum' ? 7.5 : c === 'bitcoin' || c === 'rootstock' ? 3.5 : L2_GAS.has(c) ? 0.15 : FAST_GAS.has(c) ? 0.03 : 1.0;
    if (g < gas) { gas = g; best = ch; }
  }
  return { execChain: best, gasTx: gas, n: list.length };
}

const CAT_ACTS = [
  [['lend', 'cdp', 'collateral'], (n, c, ch) => `Supply $${c} USDC collateral on ${n} (${ch}) and borrow a safe 20% slice.`],
  [['dex', 'liquidity', 'yield', 'leveraged'], (n, c, ch) => `Provide $${c} into ${n}'s deepest stable/core pair on ${ch} for LP epochs.`],
  [['perpetual', 'derivative'], (n, c, ch) => `Post $${c} USDC margin on ${n} (${ch}) and log weekly delta-neutral volume.`],
  [['prediction'], (n, c, ch) => `Allocate $${c} USDC across liquid near-expiry markets on ${n} (${ch}).`],
  [['curator', 'allocator'], (n, c, ch) => `Deposit $${c} into a flagship ${n} vault on ${ch} and hold receipt shares.`],
  [['rwa', 'basis', 'stable'], (n, c, ch) => `Mint or hold $${c} of ${n}'s yield asset on ${ch} across snapshots.`]
];
function catAct(p, cap, ch) {
  const c = (p.category || '').toLowerCase(), hit = CAT_ACTS.find(([ks]) => ks.some((k) => c.includes(k)));
  return hit ? hit[1](p.name, cap, ch) : `Deposit $${cap} USDC into ${p.name}'s primary pool on ${ch} and hold the receipt.`;
}

function buildCostedFarmPlan(row, impliedVal, odds) {
  const ch = execChainOf(row.chains), age = row.age_days ?? null;
  const cap = ch.gasTx >= 5 ? (row.tvl_usd >= 5e8 ? 1500 : 800) : row.tvl_usd >= 5e8 ? 500 : row.tvl_usd >= 1e8 ? 300 : 150;
  const wks = age === null ? 6 : age < 180 ? 8 : age < 365 ? 6 : 5, days = wks * 7;
  const gasTot = r2((3 + wks) * ch.gasTx), opp = r2(cap * 0.055 * (days / 365)), totCost = r2(gasTot + opp), hrs = r2(0.6 + wks * 0.14);
  const pool = Math.round(impliedVal * 0.08), fBoost = row.change_7d !== null ? clamp(1 + row.change_7d / 200, 0.85, 1.35) : 1;
  const farmers = Math.round(clamp((row.tvl_usd / 1e6) ** 0.42 * 1450 * fBoost, 1800, 140000));
  const gross = r2(((pool * 0.65) / farmers + (pool * 0.35) * (cap / Math.max(1, row.tvl_usd)) * 2.5) * odds);
  const netEv = r2(gross - totCost), perHr = r2(netEv / hrs);
  const verdict = netEv <= 0 ? 'SKIP — COSTS EXCEED EV' : perHr >= 25 && netEv >= 35 ? 'HIGH-CONVICTION FARM' : perHr >= 10 ? 'POSITIVE $/HR' : 'LOW-GAS ONLY';
  const route = ch.n > 1 && ch.gasTx < 1 ? `cheapest of ${ch.n} chains` : 'primary chain';
  const flow = row.change_7d >= 10 ? `7d TVL +${row.change_7d.toFixed(1)}% lifts dilution` : row.change_7d <= -10 ? `7d TVL ${row.change_7d.toFixed(1)}% eases dilution` : 'steady TVL flow';
  const s4 = netEv <= 0 ? `SKIP at $${cap}: $${gasTot.toFixed(2)} gas + $${opp.toFixed(2)} opp-cost exceed $${gross.toFixed(2)} EV ($${perHr.toFixed(2)}/hr).`
    : `Hold ${days}d across snapshots; est. 8% pool $${(pool / 1e6).toFixed(2)}M / ~${farmers.toLocaleString('en-US')} wallets -> net $${netEv.toFixed(2)} ($${perHr.toFixed(2)}/hr).`;
  const steps = [
    `Isolate $${cap} USDC + $${gasTot.toFixed(2)} gas on ${ch.execChain} (${route}). Cost: ~$${ch.gasTx.toFixed(2)} gas. Time: 0.15h (9m).`,
    `${catAct(row, cap, ch.execChain)} Cost: $${cap} capital + ~$${ch.gasTx.toFixed(2)} gas. Time: 0.25h (15m).`,
    `Log 1 qualifying tx weekly for ${wks} weeks (${flow}). Cost: ~$${(wks * ch.gasTx).toFixed(2)} gas. Time: ${r2(wks * 0.14)}h (${wks}x8m).`,
    `${s4} Cost: $${opp.toFixed(2)} opp-cost. Time: ${days}d passive.`,
    `Claim only on ${row.name}'s verified portal (${verdict}) and revoke approvals on ${ch.execChain}. Cost: ~$${ch.gasTx.toFixed(2)} gas. Time: 0.20h (12m).`
  ].map((s) => (s.trim().length > 600 ? `${s.trim().slice(0, 596)}...` : s.trim()));
  return { exec_chain: ch.execChain, capital_usd: cap, total_gas_usd: gasTot, opp_cost_usd: opp, total_cost_usd: totCost, active_hours: hrs, est_farmers: farmers, net_ev_usd: netEv, net_per_hr: perHr, verdict, steps };
}

function buildRadar(snapshot) {
  const part = partitionSnapshot758(snapshot), abl = ablateTwoHoldouts(part.mcapComps, part.oddsUniverse, snapshot.as_of);
  const valMod = fitHeldOutValueModel(part.mcapComps, snapshot.as_of, abl.valueRetained), oddMod = fitPeerTokenRecordOdds(part.oddsUniverse, snapshot.as_of, abl.oddsRetained);
  const cb = {};
  part.oddsUniverse.forEach((p) => { const c = p.category || 'Other', b = cb[c] || (cb[c] = { t: 0, k: 0, m: [] }); b.t++; if (hasTicker(p)) b.k++; if (p.mcap_usd > 0 && p.tvl_usd > 0) b.m.push(p.mcap_usd / p.tvl_usd); });
  const catStats = Object.entries(cb).map(([cat, b]) => ({ category: cat, total: b.t, token_rate: r4(b.k / b.t), eb_token_rate: r4(oddMod.catRates[cat] ?? oddMod.globalRate), mcap_comps: b.m.length, median_mult: b.m.length ? r4(median(b.m)) : null, eb_log_adj: r4(valMod.catAdj[cat] || 0) })).sort((a, b) => b.total - a.total || (a.category < b.category ? -1 : 1));

  const entries = [...part.watchlist.map((p) => ({ p, tier: 'watchlist' })), ...part.subProtocol.map((p) => ({ p, tier: 'sub_protocol' })), ...part.early.map((p) => ({ p, tier: 'early' }))];
  const scored = entries.map((e) => {
    const p = e.p, age = ageDays(snapshot.as_of, p.listed_at), val = scoreRowValue(p, snapshot.as_of, valMod), odds = r6(scoreRowOdds(p, snapshot.as_of, oddMod));
    const plan = buildCostedFarmPlan({ name: p.name, category: p.category || 'Other', chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, age_days: age }, val.implied_value_usd, odds);
    return { p, tier: e.tier, age, sib: hasSibling(p, part.liveRoots), val, odds, plan };
  }).sort((a, b) => b.val.implied_value_usd - a.val.implied_value_usd || (a.p.slug < b.p.slug ? -1 : 1));

  const board = scored.map((s, idx) => ({
    rank: idx + 1, ...s.p, token_status: 'records_no_token', tier: s.tier, age_days: s.age, has_live_sibling: s.sib, token_odds: s.odds,
    implied_value_usd: s.val.implied_value_usd, cat_comp_adj: s.val.cat_comp_adj, exec_chain: s.plan.exec_chain,
    farm_net_ev_usd: s.plan.net_ev_usd, farm_per_hr: s.plan.net_per_hr, farm_verdict: s.plan.verdict, farm_steps: s.plan.steps
  }));
  const liveRows = part.live.filter((p) => p.category !== 'CEX').sort((a, b) => (b.mcap_usd ?? -1) - (a.mcap_usd ?? -1) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1)).slice(0, 140)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category || 'Other', chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol, mcap_tvl: p.mcap_usd > 0 && p.tvl_usd > 0 ? r4(p.mcap_usd / p.tvl_usd) : null, model_mcap_usd: scoreRowValue(p, snapshot.as_of, valMod).implied_value_usd }));
  const exclRows = part.excluded.sort((a, b) => b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1)).slice(0, 80)
    .map((e) => ({ slug: e.p.slug, name: e.p.name, category: e.p.category || 'Other', chains: e.p.chains, tvl_usd: e.p.tvl_usd, reason: e.reason }));
  const pRow = (bucket, arr, rule) => ({ bucket, count: arr.length, tvl_usd: arr.reduce((s, x) => s + (x.tvl_usd ?? x.p.tvl_usd), 0), rule });
  return {
    board,
    radar: {
      as_of: snapshot.as_of, total_protocols: part.total, watchlist_size: part.watchlist.length,
      sub_protocol_size: part.subProtocol.length, early_size: part.early.length, board_size: board.length, excluded_size: part.excluded.length,
      live_size: part.liveNonCex, live_total_all: part.live.length, live_mcap_size: part.mcapComps.length,
      partition_summary: [
        pRow('Watchlist (>= $50M, clean)', part.watchlist, '100% covered on board'),
        pRow('Parent-Linked >= $50M', part.subProtocol, 'Scored on board (off WL via parent)'),
        pRow('Early < $50M (clean)', part.early, 'Early discovery targets on board'),
        pRow('Excluded Infra/Wrapped/CEX', part.excluded, 'Set aside (CEX/Bridge/LST/Ver/Wrap)'),
        pRow('Already-Trading Token Comps', part.live, `Live tokens (${part.mcapComps.length} non-CEX MCap comps)`)
      ],
      model: { version: MODEL_VERSION, value_terms: valMod.termKeys, odds_terms: oddMod.termKeys, w1: valMod.w, w2: oddMod.w, global_token_rate: oddMod.globalRate, cat_adj: valMod.catAdj, cat_rates: oddMod.catRates },
      ablation: { value: abl.valueAblation, odds: abl.oddsAblation }, validation: abl.validation, cat_stats: catStats,
      rows: board.map(({ farm_steps: _, mcap_usd: _m, gecko_id: _g, symbol: _s, token_status: _t, category: c, ...r }) => ({ ...r, category: c || 'Other' })),
      live: liveRows, excluded: exclRows
    }
  };
}

function verifySnapshotParity(radarData) {
  const valMod = { w: radarData.model.w1, catAdj: radarData.model.cat_adj, termKeys: radarData.model.value_terms };
  const oddMod = { w: radarData.model.w2, catRates: radarData.model.cat_rates, globalRate: radarData.model.global_token_rate, termKeys: radarData.model.odds_terms };
  let mismatches = 0, maxRelErr = 0;
  radarData.rows.forEach((r) => {
    const v = scoreRowValue(r, radarData.as_of, valMod), o = r6(scoreRowOdds(r, radarData.as_of, oddMod)), pl = buildCostedFarmPlan(r, v.implied_value_usd, o);
    maxRelErr = Math.max(maxRelErr, Math.abs(v.implied_value_usd - r.implied_value_usd) / Math.max(1, r.implied_value_usd));
    if (v.implied_value_usd !== r.implied_value_usd || o !== r.token_odds || pl.net_per_hr !== r.farm_per_hr) mismatches++;
  });
  const sum758 = radarData.watchlist_size + radarData.sub_protocol_size + radarData.early_size + radarData.excluded_size + radarData.live_total_all;
  return { total: radarData.rows.length, mismatches, maxRelErr, conserved758: sum758 === radarData.total_protocols, sum758 };
}

return { MODEL_VERSION, partitionSnapshot758, ablateTwoHoldouts, fitHeldOutValueModel, fitPeerTokenRecordOdds, scoreRowValue, scoreRowOdds, buildCostedFarmPlan, buildRadar, verifySnapshotParity };
});
