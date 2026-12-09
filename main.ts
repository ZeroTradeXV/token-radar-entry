// Token Radar entrypoint — authored for the token-radar-01 entry (Hasil 4).
//
// What this program does, in order:
//   1. locate the sealed snapshot (a file path, or a folder holding one),
//   2. hand it to the ranking model in lib/model.ts and sanity-check the
//      board the model produces,
//   3. publish the board and the dashboard's data script into the output
//      folder, followed by copies of the dashboard/ and screenshots/ that
//      sit beside this file,
//   4. write the dossier the judge reads — last of all, because the dossier
//      describes the finished output folder.
//
// Node 22+, standard library only; the TypeScript is the erasable kind the
// runtime strips on the fly.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// Screenshot names the gate accepts: a letter, digit or underscore first,
// then up to 127 more of those plus dots and dashes.
const SHOT_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Caps passed to the dossier builder, mirroring the kit's published limits
// for this competition: dossier text budget, screenshot count/size budget
// and the dashboard file/size budget.
const DOSSIER_LIMITS = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};

/** End the run: message on stderr, process out with the given code. */
function bail(code: number, message: string): never {
  process.stderr.write(`token-radar: ${message}\n`);
  process.exit(code);
}

/**
 * Fetch one command-line option given as `--flag value` or `--flag=value`.
 * Returns undefined when the flag is absent (or left valueless).
 */
function flagValue(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === `--${flag}`) return args[i + 1];
    if (arg.startsWith(`--${flag}=`)) return arg.slice(flag.length + 3);
  }
  return undefined;
}

/** An --input value names either the snapshot file or the folder holding it. */
function snapshotPath(raw: string): string {
  return raw.endsWith('.json') ? raw : join(raw, 'snapshot.json');
}

/**
 * Mirror the regular files of one directory into another, skipping dotfiles
 * and anything that is not a plain file. Returns the names copied, in the
 * order the directory listed them.
 */
function shipFiles(sourceDir: string, targetDir: string): string[] {
  mkdirSync(targetDir, { recursive: true });
  const shipped: string[] = [];
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || !entry.isFile()) continue;
    copyFileSync(join(sourceDir, entry.name), join(targetDir, entry.name));
    shipped.push(entry.name);
  }
  return shipped;
}

// The folder this file lives in — dashboard/ and screenshots/ are its
// neighbours in the repository and travel with the entry.
const entryDir = dirname(fileURLToPath(import.meta.url));

const inputFile = snapshotPath(flagValue('input') ?? '/input');
if (!existsSync(inputFile)) {
  bail(2, `no snapshot found at ${inputFile} — pass --input <snapshot.json|folder>`);
}
const outDir = flagValue('output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) {
  bail(1, `the model produced a board the gate would refuse: ${problem}`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

// Both asset folders ship with the entry; if one is missing the run can
// never satisfy the gate, so fail loudly here instead of dying inside a
// directory read with a bare ENOENT.
const pageSource = join(entryDir, 'dashboard');
const shotSource = join(entryDir, 'screenshots');
for (const needed of [pageSource, shotSource]) {
  if (!existsSync(needed)) {
    bail(1, `required asset folder ${needed} is missing from the entry`);
  }
}
const pageFiles = shipFiles(pageSource, join(outDir, 'dashboard'));
const shotFiles = shipFiles(shotSource, join(outDir, 'screenshots'));
if (shotFiles.length < 3) {
  bail(1, `screenshots/ contributed ${shotFiles.length} image(s); the gate wants at least 3`);
}
for (const name of shotFiles) {
  if (!SHOT_NAME_OK.test(name)) {
    bail(1, `screenshot name "${name}" uses characters outside the allowed set`);
  }
}

// Written last on purpose: the dossier is rebuilt from the output folder by
// the scorer and compared, so everything it describes must already exist.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, DOSSIER_LIMITS));

process.stdout.write(
  `token-radar: scanned ${snapshot.protocols.length} protocols ` +
    `(${snapshot.watchlist.length} on the watchlist), ranked ${board.length} rows ` +
    `— ${radar.early_size} early, ${radar.live_size} live set aside.\n` +
    `token-radar: published board.json, data.js, ${pageFiles.length} dashboard file(s), ` +
    `${shotFiles.length} screenshot(s) and dossier.json into ${outDir}\n`,
);
