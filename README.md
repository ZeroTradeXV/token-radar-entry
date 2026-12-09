# token-radar-entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZeroTradeXV/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZeroTradeXV/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An airdrop-farming radar for the make.fun bounty "Build the best token launch radar" (slug `token-radar-01`). `main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot, ranks 198 pre-token protocols by implied launch value — TVL × peer market-cap/TVL multiple × growth × maturity, snapshot fields only — gives each a concrete 7-step farm plan, and writes the ranked board, an offline dashboard, three screenshots and the judging dossier. All 40 watchlist protocols are covered, and two runs are byte-identical.

## Token Radar (radar-2) — the entry in detail

A program plus the dashboard it writes. `main.ts` (Node 22, standard library only) reads the sealed
DefiLlama snapshot at `/input/snapshot.json`, ranks every protocol that records no token by what its
launch would be worth, gives each a concrete farm plan, and writes `/output/board.json`, the
dashboard's `data.js`, a copy of `dashboard/` and `screenshots/`, and `/output/dossier.json` built
with the kit's `vendor/makefun-board.ts` (shipped byte-for-byte, md5 `5ba220c2671b81b1c453350f3235adf4`).

Run it the way the kit's starter runs:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

## What the board is

198 rows: all 40 watchlist protocols (the floor — coverage is a gate row and is never gambled) plus
every other rankable pre-token protocol in the snapshot, at any TVL (158 early rows). A protocol is
rankable when it records no token (no market cap, no CoinGecko id, no symbol) **and** passes the
watchlist's own product rule: its category is not Bridge, Canonical Bridge, Liquid Staking, Liquid
Restaking, Restaked BTC or CEX, its name carries no whole word *wrapped*, *staked* or *staking*, does
not end in a version marker and does not begin with an exchange's name. A wrapped, staked or bridged
product of a token that already trades (WBTC, a staked-ETH receipt, an exchange's wrapped asset) is
not a launch still to come, so none is ranked, however large its TVL. Protocols whose token already
trades are shown separately, at the market's own market caps, in the dashboard's Live token view.

## The value model

One function of the snapshot's own figures scores every row; no name is special-cased:

```
implied = round( tvl_usd x peer_multiple(category) x growth_multiplier x maturity_multiplier )
```

- **Peer multiple.** The snapshot's live-token protocols are the market's own answer to what a launch
  is worth per dollar of TVL. For each category, take the median market-cap / TVL ratio of that
  category's live protocols with a market cap and a TVL (each ratio winsorised to [0.005, 5] so one
  mispriced micro-cap cannot bend a category), then shrink it toward the all-category median (0.205 in
  this snapshot) with weight n / (n + 6), and hold the result to [0.02, 3]. A category with no traded
  peer uses the all-category median. Thin categories stay visibly thin: the dashboard shows each
  category's peer count, median and the multiple actually used.
- **Growth.** `1 + clamp(change_7d, -50, 100) / 100 x 0.35` — a protocol gaining TVL is worth more
  than a shrinking one, but one week never dominates (range x0.825 to x1.35). Unreported change
  counts as 0.
- **Maturity.** `0.8 + 0.2 x min(age_days, 1460) / 1460`, where age is the time since DefiLlama first
  tracked the protocol — how long it has run with no token. Unknown age counts as 365 days.

The dashboard states this formula, prints the multiples table it derived, and recomputes every row
in the detail view, showing the same number `board.json` carries.

## Farm plans

Seven steps per protocol, generated from its own record — category, chains, TVL, age and seven-day
change — never from a list of names: a dedicated-wallet setup priced for its first chain's fee level;
a category-specific core position (supply-and-borrow for lending, LP plus native swap volume for a
DEX, vault shares for a curator, restaking, minting against collateral for a CDP, and so on) sized
from its TVL ($50–$500); a second, different proof-of-use action; a second-chain position at half
size when the record names more than one chain (depth instead when it names one); a weekly cadence
step; a hold window from its age (30–60 days) with a momentum note from its own seven-day figure and
a claim-safety rule; and an exit rule with a farm log. All 1,386 steps on the board are distinct, and
every step carries its cost and its time.

## The dashboard

`dashboard/` is a static page (index.html, app.css, app.js; 30,499 bytes in all, no network references
of any kind) that renders the board from `data.js`: sortable by rank, name, TVL, 7-day change, age,
peer multiple and implied value; filterable by search text, category and chain, with a watchlist-only
toggle; a detail view per protocol with the model's full breakdown and the farm plan; a Live token
tab; and the model panel with the formula and the multiples table. It is themed as a dark radar
scope: phosphor green on near-black, amber for watchlist rows, tabular numerals.

## Screenshots

`screenshots/` holds the three required renders of this dashboard, captured headlessly
(Chrome for Testing 159, 1440x950 window) from the built page in `out/dashboard/`:

- `1-board.png` — the board as it opens (209,311 bytes);
- `2-detail.png` — the same page with `#p=steakhouse-financial`, the rank-1 detail view
  (277,171 bytes);
- `3-filtered.png` — the same page with `#chain=Ethereum&watch=1`, watchlist-only on one
  chain, 26 of 198 rows (213,896 bytes).

Each is 1440x950 and under the 512 KiB cap; with them in place the rebuilt dossier is
965,659 bytes of its 1.5 MiB cap. All seven gate rows were re-verified end-to-end with the
real screenshots in place, and two runs of `main.ts` produce byte-identical `board.json`,
`data.js` and `dossier.json` (see BUILD_LOG.md).

## Limitations, honestly

- The peer multiple is a proxy: what traded peers are worth per TVL dollar today is evidence about a
  launch's value, not a measurement of it. Categories with one or two live peers (Risk Curators has
  one) get a multiple that is mostly the shrunk global median — the dashboard shows the peer counts
  so a reader can discount them.
- The snapshot is one frozen day (2026-11-14) and `change_7d` is one week of it; the model inherits
  both. DefiLlama's record is not proof: the board says a protocol *records* no token, never that it
  has none.
- Implied value says what a launch would be worth on today's record. It says nothing about whether
  or when a token is issued, and nothing here is a prediction or financial advice.
- Farm steps are generated from category and chain data; they describe the standard way to be a
  genuine user of such a protocol. Read the protocol's own page before acting on any step, and never
  pay a third party to "claim" anything.
