# Build log — token-radar-entry (radar-2)

Kit: `token-radar-01-kit` (official starter kit). Starter copied in as the base: `main.ts` unchanged,
`vendor/makefun-board.ts` byte-identical (md5 `5ba220c2671b81b1c453350f3235adf4`, same as the kit's),
starter LICENSE kept. Everything else — the model and the dashboard — was written for this entry.
Nothing was submitted anywhere.

## Hasil 1 — new model, starter's selection rule

Replaced the starter's flat 0.25 x TVL model with the peer-multiple model (category medians of live
peers' market-cap / TVL, winsorised and shrunk toward the global median; growth and maturity
adjustments), generated seven farm steps per protocol from its own record, and kept the starter's
rankability rule (pre-token, not CEX, not versioned). Ran end-to-end: **289 rows** (40 watchlist +
249 early), board.json 780 KB.

Self-evaluation against the judge's criteria found three faults:

1. The board's top ranks were WBTC (#1), USDT0 (#6) and Binance staked ETH (#9) — wrapped and staked
   products of tokens that already trade, which the snapshot's field guide says are not launches
   still to come. The starter's rule let them in on size alone.
2. Their farm plans were nonsense as a result ("bridge USDC through WBTC to Bitcoin").
3. 24 of 2,023 individual steps were verbatim duplicates across rows (the liquid-staking secondary
   step, which named no protocol).

## Hasil 2 — the watchlist's product rule at every size

- `isRankable` now applies the snapshot's own watchlist definition to the whole board: the category
  exclusions (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX), the
  wrapped/staked/staking name words, exchange-name prefixes, and the version-marker rule. All 40
  watchlist members pass it (no floor row needed an exception). Board: **198 rows** (40 watchlist +
  158 early), top ranks now Steakhouse Financial, Sentora, Gauntlet, Polymarket International, Veda.
- Every farm step now names its protocol; step texts are all distinct (1,386 of 1,386 unique, full
  plans 198 of 198 unique). TVL in step text is formatted ($2.75B, not $2754M); the second-chain
  step prices fees from the second chain's own fee profile; one step-1 variant no longer claims a
  chain holds "most of" a protocol's TVL, which the snapshot does not say.

## The dashboard

Written fresh (the starter's page is the calibration's 2-plain anchor): dark radar theme, sortable
columns including peer multiple, category and chain filters plus a watchlist-only toggle, watchlist
badges, a detail view that recomputes the row in-page and shows the peer-multiple derivation (peer
count, category median, shrunk multiple) next to the farm plan from `board.json`, a Live token tab,
and a model panel with the formula and the multiples table. Source: index.html 448 B, app.css
8,041 B, app.js 22,010 B — 30,499 B in all, so the dossier's 65,536-byte text holds every file
whole. Zero `http://` or `https://` occurrences anywhere in the three files.

## Verification (local, replicating reference/gate.json's seven rows)

Run: `MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json`, twice into two
directories — `board.json`, `data.js` and `dossier.json` byte-identical across runs (the program is
deterministic; the grader runs it twice).

| Gate row | Result |
| --- | --- |
| dashboard_files | PASS — 3 files, 30,499 bytes (caps: 400 files, 4 MiB), valid names, 0 network references |
| board_file | PASS — 198 rows (100–4,000), board.json 531,152 bytes (cap 8 MiB), every slug in the snapshot, implied values positive integers, max $1,453,372,999 (cap 1e14) |
| sorted_by_value | PASS — ranks exactly 1..198, implied non-increasing, range $774,895 .. $1,453,372,999 (not all equal) |
| coverage | PASS — 40/40 watchlist slugs on the board |
| farm_steps | PASS — 7 steps per row (3–12), trimmed lengths 148..555 chars (20–600) |
| screenshots | PASS — three real renders of this dashboard, each 1440x950 and ≤512 KiB (209,311 / 277,171 / 213,896 bytes); see Hasil 3 below |
| dossier_matches | PASS — dossier.json byte-identical to a fresh `buildDossier` rebuild; 965,659 bytes with the real screenshots (cap 1.5 MiB); dossier text 30,763 chars (cap 65,536) |

## Screenshots — what happened

The entry needs three renders of the dashboard above (board, detail, filtered). Attempts on this
machine, in order:

1. The VM's only Chromium (`/opt/meta-chromium/chrome`) refuses direct headless startup: "Hatch
   WebGL domain policy is required for browser startup". That policy is served by the agent harness
   (`getHatchWebGLDomainPolicy`), not by any file on disk, so there is nothing legitimate to point
   it at from a shell.
2. The environment's `hatch-chromium-sandbox` wrapper either rejected the invocation ("Multiple
   targets are not supported in headless mode") or started Chrome and exited without writing an
   image (dbus/fontconfig errors in its sandbox).
3. Playwright (Python) was installed into the local tools venv; its Chromium browser download then
   stalled on an approval that timed out, the browser binary never arrived, and the download was not
   retried.

Rather than ship the starter's screenshots (a different dashboard) or fabrications, `screenshots/`
was committed empty at that stage, placeholder PNGs of the correct dimensions (1440x950) were used
only to verify the pipeline and gate mechanics locally and then deleted, and README.md carried the
exact three captures to take (URLs, hash states, window size, byte targets) once a browser was
available.

## Hasil 3 — screenshots rendered, entry complete

With the Owner's explicit approval to execute code in the make.fun entry repos, the captures were
taken on 2026-12-09:

- Playwright's own Chromium download failed twice on this VM's network ("Download failure,
  code=1"); the identical build — Chrome for Testing 159.0.8154.6, the version Playwright
  requests — was fetched directly from the Chrome for Testing archive with curl (resume +
  retries) and driven through playwright-core's `executablePath`. The managed
  `/opt/meta-chromium/chrome` was re-tested and still closes immediately under Playwright.
- The built dashboard was served over a local static server exactly as shipped and captured at a
  1440x950 viewport, one fresh page per shot (the app parses `location.hash` once at load and
  installs no `hashchange` listener — a first pass that only changed the hash on one page
  produced three identical board images and was discarded).
- `1-board.png` 209,311 B — the board as it opens. `2-detail.png` 277,171 B — the Steakhouse
  Financial detail view (model breakdown and farm plan visible). `3-filtered.png` 213,896 B —
  chain=Ethereum, watchlist-only, 26 of 198 rows shown. All three are 1440x950, under the
  512 KiB cap with no quantization needed.
- `main.ts` re-run with the screenshots in place: all seven gate rows re-verified numerically
  (dashboard 3 files / 30,499 B / 0 network references; 198 rows; ranks 1..198 non-increasing,
  max implied $1,453,372,999; coverage 40/40; farm steps 7 per row, 148–555 trimmed chars;
  dossier 965,659 B, text 30,763 chars), and a second run into a separate directory produced
  byte-identical `board.json`, `data.js`, `dossier.json`, dashboard and screenshots.

The entry is complete: every gate row passes with real content.
