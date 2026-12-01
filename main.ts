// token-radar-01 entrypoint (Node 22+, standard library only).
// Reads /input/snapshot.json (or --input <file|dir>), runs the two-stage cross-validated radar model,
// writes /output/board.json and /output/data.js, copies dashboard/ and screenshots/ to /output,
// and writes /output/dossier.json using the vendored make.fun dossier builder.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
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
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: board rejected by gate check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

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
  const dossier = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

process.stdout.write(
  `token radar (${radar.model.version}): ${snapshot.protocols.length} total, ${radar.watchlist_size} watchlist, ${board.length} pre-token rows (${radar.early_size} early, ${radar.sub_protocol_size} sub-protocol), ${radar.live_size} live, ${radar.excluded_size} excluded\n` +
    `validation: 5-fold CV RMSE=${radar.validation.cv5_model_rmse} vs starter=${radar.validation.cv5_starter_rmse} | odds AUC=${radar.validation.odds_cv5_auc}\n` +
    `output: ${outDir} (dashboard=${dashFiles.length} files, screenshots=${shots.length} images)\n`,
);
