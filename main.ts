// token-radar-01 entrypoint (Node 22+, standard library only).
// Loads ./dashboard/model.js (shared identically with the offline browser dashboard),
// writes /output/board.json and /output/data.js, copies dashboard/ and screenshots/ to /output,
// and writes /output/dossier.json via vendor/makefun-board.ts.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

interface SnapshotProtocol {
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

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  farm_steps: string[];
}

const here = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(import.meta.url);
const model = require('./dashboard/model.js') as {
  buildRadar: (s: Snapshot) => { board: BoardRow[]; radar: Record<string, unknown> };
  verifyBoardParity: (r: Record<string, unknown>) => { total: number; mismatches: number; monoOk: boolean; sealOk: boolean; seal: string; conserved758: boolean };
};

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('snapshot.json must be an object');
  if (typeof raw.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.as_of)) throw new Error('missing as_of');
  if (typeof raw.floor_usd !== 'number' || !Number.isSafeInteger(raw.floor_usd) || raw.floor_usd <= 0) throw new Error('invalid floor_usd');
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('missing arrays');
  const protocols = raw.protocols.map((v, i) => {
    const p = v as Record<string, unknown>;
    if (!p || typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new Error(`invalid protocol at ${i}`);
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
    as_of: raw.as_of,
    source: typeof raw.source === 'string' ? raw.source : '',
    floor_usd: raw.floor_usd,
    protocols,
    watchlist: raw.watchlist as string[],
  };
}

function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const valid = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of board) {
    if (!valid.has(r.slug)) return `unknown slug: ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug: ${r.slug}`;
    seen.add(r.slug);
  }
  const missing = snapshot.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `misses watchlist: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `row count ${board.length} outside 100..4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `unsorted at ${i + 1}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'constant implied_value_usd';
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) return `bad implied_value_usd for ${r.slug}`;
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `bad farm_steps count for ${r.slug}`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `bad step length ${t.length} for ${r.slug}`;
    }
  }
  return null;
}

function copyRegularFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: missing snapshot at ${inputFile}\n`);
  process.exit(2);
}

const outDir = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = model.buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: board rejected: ${issue}\n`);
  process.exit(1);
}
const parity = model.verifyBoardParity(radar);
if (!parity.conserved758 || !parity.monoOk || !parity.sealOk || parity.mismatches !== 0) {
  process.stderr.write(`token radar: parity failed (${JSON.stringify(parity)})\n`);
  process.exit(1);
}

const dashSrc = readdirSync(join(here, 'dashboard')).sort().map((f) => readFileSync(join(here, 'dashboard', f), 'utf8')).join('\n').toLowerCase();
const namesInCode = board.filter((r) => {
  const n = r.name.toLowerCase();
  return n.length >= 4 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(dashSrc);
}).length;
radar.names_in_code = namesInCode;

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), `window.RADAR=${JSON.stringify(radar)};\n`);

const dashFiles = copyRegularFiles(join(here, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyRegularFiles(join(here, 'screenshots'), join(outDir, 'screenshots'));

if (!hasFlag('prepare-dashboard')) {
  if (shots.length < 3 || shots.length > 4) {
    process.stderr.write(`token radar: screenshots/ has ${shots.length} images (expected 3 or 4)\n`);
    process.exit(1);
  }
  for (const name of shots) {
    if (!IMAGE_NAME.test(name)) {
      process.stderr.write(`token radar: invalid screenshot filename ${name}\n`);
      process.exit(1);
    }
  }
  const dossier = buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

const ic = radar.interval_check as { loo: Record<string, number>; wf: Record<string, number> };
const oc = radar.odds_check as { final: { cv10: Record<string, number>; wf: Record<string, number> } };
process.stdout.write(
  `token radar (${(radar.model as Record<string, string>).version}, seal=${parity.seal}): ${snapshot.protocols.length} total, ${radar.watchlist_size} watchlist, ` +
    `${board.length} board (${radar.sub_protocol_size} sub, ${radar.early_size} early), ${radar.live_comps_size} clean comps, ${radar.excluded_size} excluded\n` +
    `validation: Value LOO x${ic.loo.miss} (P25-75 ${(ic.loo.cov50 * 100).toFixed(0)}%, P10-90 ${(ic.loo.cov80 * 100).toFixed(0)}%) | ` +
    `WF x${ic.wf.miss} (P25-75 ${(ic.wf.cov50 * 100).toFixed(0)}%, P10-90 ${(ic.wf.cov80 * 100).toFixed(0)}%) | ` +
    `Odds Brier 10F=${oc.final.cv10.brier} WF=${oc.final.wf.brier}\n` +
    `output: ${outDir} (dashboard=${dashFiles.length} files, screenshots=${shots.length} images, parity=${parity.total}/${parity.total})\n`,
);
