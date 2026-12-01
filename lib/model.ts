// Empirical Token Launch Radar Model (radar-2):
// Two-stage cross-validated valuation & launch-odds engine fitted solely from /input/snapshot.json.
// Stage 1: Ridge regression + Empirical-Bayes category multiples on live tokenized comps (mcap_usd > 0).
// Stage 2: Ridge logistic regression on all non-CEX protocols estimating token launch odds.
// Zero hardcoded protocol names; all parameters and held-out validations are recomputed deterministically.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface FarmPlan {
  chain: string;
  capital_usd: number;
  gas_per_tx_usd: number;
  hold_days: number;
  total_gas_usd: number;
  opp_cost_usd: number;
  total_cost_usd: number;
  airdrop_pool_usd: number;
  est_farmers: number;
  est_gross_usd: number;
  net_ev_usd: number;
  verdict: 'STRONG EV' | 'POSITIVE EV' | 'SELECTIVE' | 'LOW MARGIN';
  steps: string[];
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  tier: 'watchlist' | 'sub_protocol' | 'early';
  age_days: number | null;
  has_live_sibling: boolean;
  cond_mcap_usd: number;
  token_odds: number;
  implied_value_usd: number;
  cat_comp_adj: number;
  farm_cost_usd: number;
  farm_net_ev_usd: number;
  farm_verdict: string;
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  tier: 'watchlist' | 'sub_protocol' | 'early';
  has_live_sibling: boolean;
  cond_mcap_usd: number;
  token_odds: number;
  implied_value_usd: number;
  cat_comp_adj: number;
  farm_cost_usd: number;
  farm_net_ev_usd: number;
  farm_verdict: string;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  symbol: string | null;
  listed_at: string | null;
  age_days: number | null;
  mcap_tvl: number | null;
  model_mcap_usd: number;
}

export interface ExcludedRow {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  reason: string;
}

export interface CatStat {
  category: string;
  total: number;
  tokenized: number;
  token_rate: number;
  mcap_comps: number;
  median_mult: number | null;
  eb_log_adj: number;
  eb_token_rate: number;
}

export interface ValidationMetrics {
  n_mcap_comps: number;
  n_odds_universe: number;
  cv5_model_rmse: number;
  cv5_starter_rmse: number;
  cv5_model_med_err: number;
  cv5_starter_med_err: number;
  cv5_model_spearman: number;
  cv5_starter_spearman: number;
  split2_model_rmse: number;
  split2_starter_rmse: number;
  split2_model_med_err: number;
  odds_cv5_model_brier: number;
  odds_cv5_base_brier: number;
  odds_cv5_model_logloss: number;
  odds_cv5_base_logloss: number;
  odds_cv5_auc: number;
}

export interface FittedParams {
  version: string;
  w1: number[];
  w2: number[];
  lams1: number[];
  lam2: number;
  cat_eb_k1: number;
  cat_eb_k2: number;
  global_token_rate: number;
  sibling_odds_mult: number;
  cat_adj: Record<string, number>;
  cat_rates: Record<string, number>;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  total_protocols: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  sub_protocol_size: number;
  live_size: number;
  live_total_all: number;
  live_mcap_size: number;
  excluded_size: number;
  model: FittedParams;
  validation: ValidationMetrics;
  cat_stats: CatStat[];
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCH_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const INFRA_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const GENERIC_ROOTS = new Set([
  'defi', 'protocol', 'finance', 'swap', 'vault', 'yield', 'pool', 'staking',
  'liquid', 'bridge', 'chain', 'labs', 'network', 'capital', 'markets', 'market',
  'money', 'trade', 'perps', 'exchange', 'wrapped', 'staked', 'coin', 'token',
  'dollar', 'global', 'core', 'prime', 'basis',
]);

export const MODEL_VERSION = 'radar-2-cv';
const LAMS1 = [0.0, 4.0, 40.0, 40.0];
const LAM2 = 8.0;
const CAT_EB_K1 = 20.0;
const CAT_EB_K2 = 10.0;
const SIBLING_ODDS_MULT = 0.35;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isLiveToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category === 'CEX') return 'CEX custody';
  if (p.category !== null && INFRA_CATS.has(p.category)) return `Infra category (${p.category})`;
  if (VERSIONED_RE.test(p.name)) return 'Versioned deployment';
  if (WRAPPED_RE.test(p.name)) return 'Wrapped/staked asset';
  if (EXCH_PREFIXES.some((ex) => p.name.startsWith(ex))) return 'Exchange-branded product';
  return null;
}

function buildLiveRoots(protocols: SnapshotProtocol[]): Set<string> {
  const roots = new Set<string>();
  for (const p of protocols) {
    if (!isLiveToken(p)) continue;
    const w0 = p.slug.split('-')[0] ?? '';
    if (w0.length >= 4 && !GENERIC_ROOTS.has(w0)) roots.add(w0);
  }
  return roots;
}

function hasSibling(p: SnapshotProtocol, liveRoots: Set<string>): boolean {
  if (isLiveToken(p)) return false;
  const w0 = p.slug.split('-')[0] ?? '';
  return w0.length >= 4 && !GENERIC_ROOTS.has(w0) && liveRoots.has(w0);
}

function solveLinear(A: number[][], b: number[]): number[] {
  const k = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let i = 0; i < k; i++) {
    let piv = i;
    for (let r = i + 1; r < k; r++) {
      if (Math.abs(M[r]![i]!) > Math.abs(M[piv]![i]!)) piv = r;
    }
    const tmp = M[i]!;
    M[i] = M[piv]!;
    M[piv] = tmp;
    const div = Math.abs(M[i]![i]!) < 1e-12 ? 1e-12 : M[i]![i]!;
    for (let j = i; j <= k; j++) M[i]![j] /= div;
    for (let r = 0; r < k; r++) {
      if (r === i) continue;
      const f = M[r]![i]!;
      for (let j = i; j <= k; j++) M[r]![j] -= f * M[i]![j]!;
    }
  }
  return M.map((row) => row[k]!);
}

function fitRidge(X: number[][], y: number[], lams: number[]): number[] {
  const k = lams.length;
  const A = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (__, j) => (i === j ? lams[i]! : 0.0)),
  );
  const b = new Array<number>(k).fill(0.0);
  for (let n = 0; n < X.length; n++) {
    const row = X[n]!;
    const yi = y[n]!;
    for (let i = 0; i < k; i++) {
      b[i]! += row[i]! * yi;
      for (let j = 0; j < k; j++) {
        A[i]![j]! += row[i]! * row[j]!;
      }
    }
  }
  return solveLinear(A, b);
}

function fitLogReg(X: number[][], y: number[], lam: number, iters = 30): number[] {
  const k = X[0]!.length;
  let w = new Array<number>(k).fill(0.0);
  for (let it = 0; it < iters; it++) {
    const g = new Array<number>(k).fill(0.0);
    const H = Array.from({ length: k }, (_, i) =>
      Array.from({ length: k }, (__, j) => (i === j && i > 0 ? lam : 0.0)),
    );
    for (let n = 0; n < X.length; n++) {
      const row = X[n]!;
      const yi = y[n]!;
      let z = 0;
      for (let i = 0; i < k; i++) z += w[i]! * row[i]!;
      z = clamp(z, -20, 20);
      const pi = 1 / (1 + Math.exp(-z));
      const wt = pi * (1 - pi) + 1e-6;
      for (let i = 0; i < k; i++) {
        g[i]! += (pi - yi) * row[i]!;
        for (let j = 0; j < k; j++) {
          H[i]![j]! += wt * row[i]! * row[j]!;
        }
      }
    }
    for (let i = 1; i < k; i++) g[i]! += lam * w[i]!;
    const step = solveLinear(H, g);
    w = w.map((wi, i) => wi - step[i]!);
  }
  return w;
}

function dot(w: number[], x: number[]): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i]! * x[i]!;
  return s;
}

function featsStage1(p: SnapshotProtocol, asOf: string): number[] {
  const ltvl = Math.log10(Math.max(1, p.tvl_usd)) - 8.0;
  const g = clamp(p.change_7d ?? 0, -60, 120) / 100;
  const ag = ageDays(asOf, p.listed_at);
  const lage = Math.log10(1 + (ag ?? 365)) - 2.5;
  return [1.0, ltvl, g, lage];
}

function featsStage2(
  p: SnapshotProtocol,
  asOf: string,
  catRates: Record<string, number>,
  globalRate: number,
): number[] {
  const ltvl = Math.log10(Math.max(1, p.tvl_usd)) - 7.5;
  const ag = ageDays(asOf, p.listed_at);
  const lage = Math.log10(1 + (ag ?? 365)) - 2.5;
  const noAge = ag === null ? 1.0 : 0.0;
  const deriv = exclusionReason(p) !== null ? 1.0 : 0.0;
  const rate = clamp(catRates[p.category ?? 'Other'] ?? globalRate, 0.02, 0.98);
  const catLogit = Math.log(rate / (1 - rate));
  return [1.0, ltvl, lage, noAge, deriv, catLogit];
}

function starterLog10Pred(p: SnapshotProtocol, asOf: string): number {
  const growth = clamp(p.change_7d ?? 0, -60, 120);
  const gm = 1 + (growth / 100) * 0.5;
  const ag = ageDays(asOf, p.listed_at) ?? 365;
  const mm = 0.6 + (Math.min(ag, 1095) / 1095) * 0.4;
  return Math.log10(Math.max(1, Math.round(p.tvl_usd * 0.25 * gm * mm)));
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

function spearman(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const rankOf = (arr: number[]): number[] => {
    const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const out = new Array<number>(n);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && idx[j + 1]!.v === idx[i]!.v) j++;
      const r = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) out[idx[k]!.i] = r;
      i = j + 1;
    }
    return out;
  };
  const rx = rankOf(xs);
  const ry = rankOf(ys);
  const mx = (n + 1) / 2;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const a = rx[i]! - mx;
    const b = ry[i]! - mx;
    num += a * b;
    dx2 += a * a;
    dy2 += b * b;
  }
  return dx2 === 0 || dy2 === 0 ? 0 : num / Math.sqrt(dx2 * dy2);
}

function rocAuc(labels: number[], probs: number[]): number {
  let pos = 0;
  let neg = 0;
  let wins = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== 1) continue;
    pos++;
    for (let j = 0; j < labels.length; j++) {
      if (labels[j] !== 0) continue;
      if (probs[i]! > probs[j]!) wins += 1;
      else if (probs[i]! === probs[j]!) wins += 0.5;
    }
  }
  neg = labels.length - pos;
  return pos === 0 || neg === 0 ? 0.5 : wins / (pos * neg);
}

function fitStage1On(
  train: SnapshotProtocol[],
  asOf: string,
): { w1: number[]; catAdj: Record<string, number> } {
  const X = train.map((p) => featsStage1(p, asOf));
  const y = train.map((p) => Math.log10(p.mcap_usd!));
  const w1 = fitRidge(X, y, LAMS1);
  const resByCat = new Map<string, number[]>();
  for (let i = 0; i < train.length; i++) {
    const c = train[i]!.category ?? 'Other';
    const r = y[i]! - dot(w1, X[i]!);
    const list = resByCat.get(c);
    if (list) list.push(r);
    else resByCat.set(c, [r]);
  }
  const catAdj: Record<string, number> = {};
  for (const [c, vals] of resByCat.entries()) {
    const sum = vals.reduce((a, b) => a + b, 0);
    catAdj[c] = sum / (vals.length + CAT_EB_K1);
  }
  return { w1, catAdj };
}

function fitStage2On(
  train: SnapshotProtocol[],
  asOf: string,
): { w2: number[]; catRates: Record<string, number>; globalRate: number } {
  const y = train.map((p) => (p.gecko_id !== null || p.symbol !== null ? 1.0 : 0.0));
  const globalRate = y.reduce((a, b) => a + b, 0) / Math.max(1, y.length);
  const byCat = new Map<string, number[]>();
  for (let i = 0; i < train.length; i++) {
    const c = train[i]!.category ?? 'Other';
    const list = byCat.get(c);
    if (list) list.push(y[i]!);
    else byCat.set(c, [y[i]!]);
  }
  const catRates: Record<string, number> = {};
  for (const [c, vals] of byCat.entries()) {
    const s = vals.reduce((a, b) => a + b, 0);
    catRates[c] = (s + CAT_EB_K2 * globalRate) / (vals.length + CAT_EB_K2);
  }
  const X = train.map((p) => featsStage2(p, asOf, catRates, globalRate));
  const w2 = fitLogReg(X, y, LAM2, 30);
  return { w2, catRates, globalRate };
}

function runStage1Cv(
  comps: SnapshotProtocol[],
  asOf: string,
  folds: number,
): { modelRmse: number; starterRmse: number; modelMedErr: number; starterMedErr: number; modelRho: number; starterRho: number } {
  const yTrue: number[] = [];
  const yMod: number[] = [];
  const ySta: number[] = [];
  for (let f = 0; f < folds; f++) {
    const tr = comps.filter((_, i) => i % folds !== f);
    const te = comps.filter((_, i) => i % folds === f);
    const { w1, catAdj } = fitStage1On(tr, asOf);
    for (const p of te) {
      yTrue.push(Math.log10(p.mcap_usd!));
      const yh = dot(w1, featsStage1(p, asOf)) + (catAdj[p.category ?? 'Other'] ?? 0.0);
      yMod.push(yh);
      ySta.push(starterLog10Pred(p, asOf));
    }
  }
  const mseM = yTrue.reduce((s, y, i) => s + (y - yMod[i]!) ** 2, 0) / yTrue.length;
  const mseS = yTrue.reduce((s, y, i) => s + (y - ySta[i]!) ** 2, 0) / yTrue.length;
  const facM = median(yTrue.map((y, i) => Math.abs(10 ** Math.abs(y - yMod[i]!) - 1)));
  const facS = median(yTrue.map((y, i) => Math.abs(10 ** Math.abs(y - ySta[i]!) - 1)));
  return {
    modelRmse: round4(Math.sqrt(mseM)),
    starterRmse: round4(Math.sqrt(mseS)),
    modelMedErr: round4(facM),
    starterMedErr: round4(facS),
    modelRho: round4(spearman(yTrue, yMod)),
    starterRho: round4(spearman(yTrue, ySta)),
  };
}

function runStage2Cv(
  universe: SnapshotProtocol[],
  asOf: string,
  folds: number,
): { modelBrier: number; baseBrier: number; modelLogLoss: number; baseLogLoss: number; auc: number } {
  const ys: number[] = [];
  const pMod: number[] = [];
  const pBase: number[] = [];
  for (let f = 0; f < folds; f++) {
    const tr = universe.filter((_, i) => i % folds !== f);
    const te = universe.filter((_, i) => i % folds === f);
    const { w2, catRates, globalRate } = fitStage2On(tr, asOf);
    for (const p of te) {
      const yi = p.gecko_id !== null || p.symbol !== null ? 1 : 0;
      const z = clamp(dot(w2, featsStage2(p, asOf, catRates, globalRate)), -20, 20);
      const pi = clamp(1 / (1 + Math.exp(-z)), 1e-4, 1 - 1e-4);
      ys.push(yi);
      pMod.push(pi);
      pBase.push(globalRate);
    }
  }
  const bM = ys.reduce((s, y, i) => s + (y - pMod[i]!) ** 2, 0) / ys.length;
  const bB = ys.reduce((s, y, i) => s + (y - pBase[i]!) ** 2, 0) / ys.length;
  const llM = -ys.reduce((s, y, i) => s + y * Math.log(pMod[i]!) + (1 - y) * Math.log(1 - pMod[i]!), 0) / ys.length;
  const llB = -ys.reduce((s, y, i) => s + y * Math.log(pBase[i]!) + (1 - y) * Math.log(1 - pBase[i]!), 0) / ys.length;
  return {
    modelBrier: round4(bM),
    baseBrier: round4(bB),
    modelLogLoss: round4(llM),
    baseLogLoss: round4(llB),
    auc: round4(rocAuc(ys, pMod)),
  };
}

function gasPerTxFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8.5;
  if (c === 'bitcoin' || c === 'rootstock') return 3.0;
  if (c === 'arbitrum' || c === 'base' || c === 'optimism' || c === 'polygon' || c === 'bsc' || c === 'avalanche' || c === 'linea' || c === 'scroll') return 0.2;
  if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'stellar' || c === 'ton' || c === 'tron' || c === 'hyperliquid l1') return 0.03;
  return 1.0;
}

function capitalFor(p: SnapshotProtocol, gasTx: number): number {
  if (gasTx >= 5) return p.tvl_usd >= 5e8 ? 500 : 250;
  if (p.tvl_usd >= 1e9) return 200;
  if (p.tvl_usd >= 1e8) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function categoryAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} USDC as collateral in ${n} on ${chain} and borrow a conservative 20% slice.`;
  }
  if (c.includes('dex') || c.includes('liquidity') || c.includes('yield') || c.includes('leveraged')) {
    return `Provide $${capital} into ${n}'s highest-volume stable or core pair on ${chain} to accrue LP epochs.`;
  }
  if (c.includes('perpetual') || c.includes('derivative')) {
    return `Deposit $${capital} USDC margin on ${n} (${chain}) and place delta-neutral taker/maker volume weekly.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} on ${n} (${chain}) across liquid near-expiry markets to build resolved volume.`;
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return `Deposit $${capital} into a flagship ${n} curated vault on ${chain} and hold receipt tokens.`;
  }
  if (c.includes('rwa') || c.includes('basis') || c.includes('stable')) {
    return `Mint or hold $${capital} of ${n}'s yield-bearing or basis asset on ${chain} across snapshots.`;
  }
  if (c.includes('restak') || c.includes('staking')) {
    return `Stake $${capital} of native collateral via ${n} on ${chain} and keep the receipt position active.`;
  }
  return `Deposit $${capital} USDC into ${n}'s primary pool on ${chain} and retain the position receipt.`;
}

function clampStep(s: string): string {
  let out = s.trim();
  if (out.length > 600) out = `${out.slice(0, 596)}...`;
  if (out.length < 20) out = `${out} Verify on the official protocol portal.`;
  return out;
}

export function buildFarmPlan(
  p: SnapshotProtocol,
  age: number | null,
  impliedValueUsd: number,
): FarmPlan {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its primary chain';
  const gasTx = gasPerTxFor(chain);
  const capital = capitalFor(p, gasTx);
  const holdDays = holdDaysFor(age);
  const weeks = Math.max(4, Math.ceil(holdDays / 7));
  const totalTx = 2 + weeks;
  const totalGas = Math.round(totalTx * gasTx * 100) / 100;
  const oppCost = Math.round(capital * 0.05 * (holdDays / 365) * 100) / 100;
  const totalCost = Math.round((totalGas + oppCost) * 100) / 100;
  const airdropPool = Math.round(impliedValueUsd * 0.08);
  const estFarmers = Math.min(180_000, Math.max(1_500, Math.round(p.tvl_usd / 25_000)));
  const estGross = Math.round((airdropPool / estFarmers) * 100) / 100;
  const netEv = Math.round((estGross - totalCost) * 100) / 100;
  const verdict: FarmPlan['verdict'] =
    netEv >= 150 ? 'STRONG EV' : netEv >= 40 ? 'POSITIVE EV' : netEv >= 5 ? 'SELECTIVE' : 'LOW MARGIN';

  const momentumNote =
    p.change_7d !== null && p.change_7d >= 10
      ? `7d TVL is surging (+${p.change_7d.toFixed(1)}%), so enter early before dilution climbs.`
      : p.change_7d !== null && p.change_7d <= -10
        ? `7d TVL cooled (${p.change_7d.toFixed(1)}%), lowering competition per epoch.`
        : `TVL flow is steady; focus on consistent weekly checkpoints.`;

  const steps = [
    `Isolate $${capital} plus $${totalGas.toFixed(2)} gas reserve in a dedicated wallet on ${chain}. Cost: ~$${gasTx.toFixed(2)} initial funding gas. Time: 5 min.`,
    `${categoryAction(p, capital, chain)} Cost: $${capital} working capital + ~$${gasTx.toFixed(2)} setup gas. Time: 15 min.`,
    `Execute 1 qualifying action weekly for ${weeks} weeks (${momentumNote}) Cost: ~$${(weeks * gasTx).toFixed(2)} total weekly gas. Time: 8 min/week.`,
    `Hold through ${holdDays} days of snapshot windows; estimated pool ~$${(airdropPool / 1e6).toFixed(2)}M across ~${estFarmers.toLocaleString('en-US')} wallets (net EV $${netEv.toFixed(0)}). Cost: $${oppCost.toFixed(2)} capital opp-cost. Time: ${holdDays} days.`,
    `Claim only from ${p.name}'s verified portal link and revoke unused token approvals on ${chain}. Cost: ~$${gasTx.toFixed(2)} exit gas. Time: 10 min.`,
  ].map(clampStep);

  return {
    chain,
    capital_usd: capital,
    gas_per_tx_usd: gasTx,
    hold_days: holdDays,
    total_gas_usd: totalGas,
    opp_cost_usd: oppCost,
    total_cost_usd: totalCost,
    airdrop_pool_usd: airdropPool,
    est_farmers: estFarmers,
    est_gross_usd: estGross,
    net_ev_usd: netEv,
    verdict,
    steps,
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const wlSet = new Set(snapshot.watchlist);
  const liveRoots = buildLiveRoots(snapshot.protocols);

  const mcapComps = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));

  const oddsUniverse = snapshot.protocols
    .filter((p) => p.category !== 'CEX')
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));

  const cv5 = runStage1Cv(mcapComps, snapshot.as_of, 5);
  const split2 = runStage1Cv(mcapComps, snapshot.as_of, 2);
  const oddsCv5 = runStage2Cv(oddsUniverse, snapshot.as_of, 5);

  const { w1, catAdj } = fitStage1On(mcapComps, snapshot.as_of);
  const { w2, catRates, globalRate } = fitStage2On(oddsUniverse, snapshot.as_of);

  const validation: ValidationMetrics = {
    n_mcap_comps: mcapComps.length,
    n_odds_universe: oddsUniverse.length,
    cv5_model_rmse: cv5.modelRmse,
    cv5_starter_rmse: cv5.starterRmse,
    cv5_model_med_err: cv5.modelMedErr,
    cv5_starter_med_err: cv5.starterMedErr,
    cv5_model_spearman: cv5.modelRho,
    cv5_starter_spearman: cv5.starterRho,
    split2_model_rmse: split2.modelRmse,
    split2_starter_rmse: split2.starterRmse,
    split2_model_med_err: split2.modelMedErr,
    odds_cv5_model_brier: oddsCv5.modelBrier,
    odds_cv5_base_brier: oddsCv5.baseBrier,
    odds_cv5_model_logloss: oddsCv5.modelLogLoss,
    odds_cv5_base_logloss: oddsCv5.baseLogLoss,
    odds_cv5_auc: oddsCv5.auc,
  };

  // Build category calibration table
  const catBuckets = new Map<string, { tot: number; tok: number; mults: number[] }>();
  for (const p of oddsUniverse) {
    const c = p.category ?? 'Other';
    let b = catBuckets.get(c);
    if (!b) {
      b = { tot: 0, tok: 0, mults: [] };
      catBuckets.set(c, b);
    }
    b.tot++;
    if (p.gecko_id !== null || p.symbol !== null) b.tok++;
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) b.mults.push(p.mcap_usd / p.tvl_usd);
  }
  const catStats: CatStat[] = [...catBuckets.entries()]
    .map(([category, b]) => ({
      category,
      total: b.tot,
      tokenized: b.tok,
      token_rate: round4(b.tok / b.tot),
      mcap_comps: b.mults.length,
      median_mult: b.mults.length > 0 ? round4(median(b.mults)) : null,
      eb_log_adj: round4(catAdj[category] ?? 0.0),
      eb_token_rate: round4(catRates[category] ?? globalRate),
    }))
    .sort((a, b) => b.total - a.total || (a.category < b.category ? -1 : 1));

  // Partition pre-token universe into Clean Board vs Excluded Derivatives/CEX
  const cleanSet = new Map<string, { p: SnapshotProtocol; tier: BoardRow['tier'] }>();
  const excluded: ExcludedRow[] = [];

  for (const slug of snapshot.watchlist) {
    const p = snapshot.protocols.find((q) => q.slug === slug);
    if (p) cleanSet.set(p.slug, { p, tier: 'watchlist' });
  }
  for (const p of snapshot.protocols) {
    if (cleanSet.has(p.slug) || isLiveToken(p)) continue;
    const reason = exclusionReason(p);
    if (reason !== null) {
      excluded.push({
        slug: p.slug,
        name: p.name,
        category: p.category ?? 'Other',
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        reason,
      });
    } else {
      cleanSet.set(p.slug, {
        p,
        tier: p.tvl_usd >= snapshot.floor_usd ? 'sub_protocol' : 'early',
      });
    }
  }
  excluded.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));

  const scored = [...cleanSet.values()].map(({ p, tier }) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const adj = catAdj[p.category ?? 'Other'] ?? 0.0;
    const logMcap = dot(w1, featsStage1(p, snapshot.as_of)) + adj;
    const condMcap = Math.max(1, Math.round(10 ** logMcap));
    const z = clamp(dot(w2, featsStage2(p, snapshot.as_of, catRates, globalRate)), -20, 20);
    const sib = hasSibling(p, liveRoots);
    const rawOdds = 1 / (1 + Math.exp(-z));
    const odds = clamp(sib ? rawOdds * SIBLING_ODDS_MULT : rawOdds, 0.03, 0.96);
    const implied = Math.max(1, Math.round(condMcap * odds));
    const plan = buildFarmPlan(p, age, implied);
    return { p, tier, age, sib, condMcap, odds, implied, adj, plan };
  });

  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, idx) => ({
    rank: idx + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    tier: s.tier,
    age_days: s.age,
    has_live_sibling: s.sib,
    cond_mcap_usd: s.condMcap,
    token_odds: round6(s.odds),
    implied_value_usd: s.implied,
    cat_comp_adj: round6(s.adj),
    farm_cost_usd: s.plan.total_cost_usd,
    farm_net_ev_usd: s.plan.net_ev_usd,
    farm_verdict: s.plan.verdict,
    farm_steps: s.plan.steps,
  }));

  const liveAll = snapshot.protocols.filter((p) => isLiveToken(p) && p.category !== 'CEX');
  const liveTotalAll = snapshot.protocols.filter((p) => isLiveToken(p)).length;
  const live: LiveRow[] = liveAll
    .slice()
    .sort((a, b) => (b.mcap_usd ?? -1) - (a.mcap_usd ?? -1) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 140)
    .map((p) => {
      const adj = catAdj[p.category ?? 'Other'] ?? 0.0;
      const modelMcap = Math.max(1, Math.round(10 ** (dot(w1, featsStage1(p, snapshot.as_of)) + adj)));
      return {
        slug: p.slug,
        name: p.name,
        category: p.category ?? 'Other',
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        change_7d: p.change_7d,
        symbol: p.symbol,
        listed_at: p.listed_at,
        age_days: ageDays(snapshot.as_of, p.listed_at),
        mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
        model_mcap_usd: modelMcap,
      };
    });

  const fullCatAdj: Record<string, number> = {};
  for (const [k, v] of Object.entries(catAdj)) fullCatAdj[k] = v;
  const fullCatRates: Record<string, number> = {};
  for (const [k, v] of Object.entries(catRates)) fullCatRates[k] = v;

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => r.tier === 'early').length,
    sub_protocol_size: board.filter((r) => r.tier === 'sub_protocol').length,
    live_size: liveAll.length,
    live_total_all: liveTotalAll,
    live_mcap_size: mcapComps.length,
    excluded_size: excluded.length,
    model: {
      version: MODEL_VERSION,
      w1,
      w2,
      lams1: LAMS1,
      lam2: LAM2,
      cat_eb_k1: CAT_EB_K1,
      cat_eb_k2: CAT_EB_K2,
      global_token_rate: globalRate,
      sibling_odds_mult: SIBLING_ODDS_MULT,
      cat_adj: fullCatAdj,
      cat_rates: fullCatRates,
    },
    validation,
    cat_stats: catStats,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category ?? 'Other',
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      tier: r.tier,
      has_live_sibling: r.has_live_sibling,
      cond_mcap_usd: r.cond_mcap_usd,
      token_odds: r.token_odds,
      implied_value_usd: r.implied_value_usd,
      cat_comp_adj: r.cat_comp_adj,
      farm_cost_usd: r.farm_cost_usd,
      farm_net_ev_usd: r.farm_net_ev_usd,
      farm_verdict: r.farm_verdict,
    })),
    live,
    excluded: excluded.slice(0, 80),
  };

  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`protocol ${i} lacks slug, name or tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const validSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of board) {
    if (!validSlugs.has(r.slug)) return `unknown slug: ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug: ${r.slug}`;
    seen.add(r.slug);
  }
  const missing = snapshot.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `row count ${board.length} outside 100..4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share the same implied_value_usd';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} invalid implied_value_usd=${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} farm step len ${t.length}`;
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
