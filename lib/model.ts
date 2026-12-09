// The token radar's model (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every other
// rankable pre-token protocol the snapshot carries: the early rows the radar exists to find. A protocol
// is pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); protocols
// whose token already trades are kept apart and shown at the market's own values, never ranked. The
// board applies the watchlist's own product rule at every size: a wrapped, staked or bridged product
// of a token that already trades (WBTC, a staked-ETH receipt, an exchange's wrapped asset) is not a
// launch still to come, so it is never ranked, however large its TVL.
//
// Implied value follows only from the snapshot's own figures, in three parts:
//
//   peer multiple  The snapshot's live-token protocols are the market's own answer to what a launch is
//                  worth per dollar of TVL. For each category, take the median market-cap / TVL ratio
//                  of that category's live protocols (ratios winsorised to [0.005, 5] so one mispriced
//                  micro-cap cannot bend a category), then shrink it toward the all-category median
//                  with weight n / (n + 6): a category with many traded peers mostly speaks for
//                  itself, a thin one mostly borrows the market's average. A category with no traded
//                  peer uses the all-category median.
//   growth         clamp(change_7d, -50, 100) per cent, applied as 1 + pct / 100 x 0.35: a protocol
//                  gaining TVL is worth more than a shrinking one, but one week never doubles a value.
//   maturity       0.8 + 0.2 x min(age_days, 1460) / 1460: the longer a protocol has run with no
//                  token, the more of its record a launch price can rest on. Unknown age counts 365.
//
//   implied = max(1, round(tvl_usd x peer_multiple x growth_multiplier x maturity_multiplier))
//
// No protocol name is ever special-cased: the same function scores every row, and the dashboard states
// the formula and the multiples it derived, category by category.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  ratio_floor: number;
  ratio_cap: number;
  shrink_prior: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.005,
  ratio_cap: 5,
  shrink_prior: 6,
  multiple_floor: 0.02,
  multiple_cap: 3,
  growth_weight: 0.35,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.8,
  maturity_range: 0.2,
  maturity_days: 1460,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's peer multiple, as derived from the snapshot's live protocols. */
export interface CategoryMultiple {
  category: string;
  peers: number;
  median_ratio: number;
  multiple: number;
  board_rows: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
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
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_count: number;
    category_median_ratio: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: the board row's figures plus its farm plan, so page and board agree. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  peer_multiple: number;
  peer_count: number;
  category_median_ratio: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the multiples and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_median_ratio: number;
  multiples: CategoryMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of a token that already trades, per the snapshot's own watchlist rule. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A name carrying a whole word wrapped, staked or staking is a product of another token. */
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

/** Names that begin with an exchange's name are that exchange's product, not a launch of their own. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged
 * product of a token that already trades — the watchlist's own rule, applied at every TVL.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || PRODUCT_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The category label the multiples group by. */
function categoryOf(p: SnapshotProtocol): string {
  return p.category ?? 'Uncategorised';
}

export interface PeerModel {
  global_median_ratio: number;
  by_category: Map<string, { peers: number; median_ratio: number; multiple: number }>;
}

/**
 * The peer multiples, derived from the snapshot alone: every live-token protocol with a market cap
 * and a TVL contributes its market-cap / TVL ratio to its category; each category's multiple is its
 * median ratio shrunk toward the global median by its peer count.
 */
export function peerModel(snapshot: Snapshot, model: ModelConstants = MODEL): PeerModel {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, model.ratio_floor, model.ratio_cap);
    const key = categoryOf(p);
    const list = ratios.get(key);
    if (list === undefined) ratios.set(key, [ratio]);
    else list.push(ratio);
    all.push(ratio);
  }
  const globalMedian = all.length > 0 ? median(all) : 0.2;
  const byCategory = new Map<string, { peers: number; median_ratio: number; multiple: number }>();
  for (const [category, list] of ratios) {
    const med = median(list);
    const shrunk = (list.length * med + model.shrink_prior * globalMedian) / (list.length + model.shrink_prior);
    byCategory.set(category, { peers: list.length, median_ratio: med, multiple: clamp(shrunk, model.multiple_floor, model.multiple_cap) });
  }
  return { global_median_ratio: globalMedian, by_category: byCategory };
}

/** The multiples table for the dashboard: every category on the board, most valuable multiple first. */
export function multiplesTable(snapshot: Snapshot, peers: PeerModel, board: BoardRow[]): CategoryMultiple[] {
  const rowsByCategory = new Map<string, number>();
  for (const row of board) rowsByCategory.set(categoryOf(row as unknown as SnapshotProtocol), (rowsByCategory.get(categoryOf(row as unknown as SnapshotProtocol)) ?? 0) + 1);
  const table: CategoryMultiple[] = [];
  for (const [category, count] of rowsByCategory) {
    const entry = peers.by_category.get(category);
    table.push({
      category,
      peers: entry?.peers ?? 0,
      median_ratio: entry === undefined ? peers.global_median_ratio : entry.median_ratio,
      multiple: entry === undefined ? clamp(peers.global_median_ratio, MODEL.multiple_floor, MODEL.multiple_cap) : entry.multiple,
      board_rows: count,
    });
  }
  return table.sort((a, b) => b.multiple - a.multiple || (a.category < b.category ? -1 : 1));
}

/** One protocol's scoring under the model: its peer multiple and the two adjustments. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  peers: PeerModel,
  model: ModelConstants = MODEL,
): { implied: number; peerMultiple: number; peerCount: number; categoryMedian: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const entry = peers.by_category.get(categoryOf(protocol));
  const peerMultiple = entry === undefined ? clamp(peers.global_median_ratio, model.multiple_floor, model.multiple_cap) : entry.multiple;
  const growthPct = clamp(finite(protocol.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * peerMultiple * growthMult * maturityMult));
  return {
    implied,
    peerMultiple,
    peerCount: entry?.peers ?? 0,
    categoryMedian: entry?.median_ratio ?? peers.global_median_ratio,
    growthPct,
    growthMult,
    maturityMult,
    age,
  };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, at any size. The watchlist is a floor,
  // never a ceiling, and a radar that only repeats the floor finds nothing early.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const peers = peerModel(snapshot, model);
  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, peers, model) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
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
    token_status: 'pre-token' as const,
    watchlist: watch.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      peer_multiple: round4(s.peerMultiple),
      peer_count: s.peerCount,
      category_median_ratio: round4(s.categoryMedian),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** A small stable hash of a slug, so template variants differ per protocol but never between runs. */
function hashOf(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Pick one of `variants` by the protocol's hash: phrasing varies across rows, never within a run. */
function pick<T>(variants: readonly T[], p: SnapshotProtocol, salt: number): T {
  return variants[(hashOf(p.slug) + salt) % variants.length]!;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, when it has one. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

const LOW_FEE_CHAINS = new Set([
  'solana', 'base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'binance', 'avax', 'avalanche', 'fantom',
  'zksync era', 'linea', 'scroll', 'mantle', 'mode', 'blast', 'unichain', 'starknet', 'sui', 'aptos',
  'near', 'tron', 'celo', 'gnosis', 'moonbeam', 'aurora', 'kava', 'sei', 'sonic', 'berachain', 'monad',
  'hyperliquid l1', 'katana', 'flare', 'hemi', 'pharos', 'core', 'babylon genesis', 'bittensor', 'ripple',
]);

/** What moving money on a chain costs, from the chain's name alone. */
function feeProfile(chain: string): { fund: string; action: string; weekly: string } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { fund: '$15 to $40 of mainnet gas to fund and bridge in', action: 'about $12 of mainnet gas', weekly: 'about $6 of mainnet gas a week' };
  if (c === 'bitcoin') return { fund: '$2 to $8 of miner fees to fund', action: 'about $3 of miner fees', weekly: 'about $2 of fees a week' };
  if (LOW_FEE_CHAINS.has(c)) return { fund: 'under $2 of fees to fund and bridge in', action: 'under $1 of fees', weekly: 'under $1 of fees a week' };
  return { fund: 'a few dollars of gas to fund and bridge in', action: 'about $2 of gas', weekly: 'about $1 of gas a week' };
}

/** A TVL in words: $7.91B, $342M, $5.2M. */
function tvlText(tvl: number): string {
  if (tvl >= 1e9) return `$${(tvl / 1e9).toFixed(2)}B`;
  if (tvl >= 1e8) return `$${Math.round(tvl / 1e6)}M`;
  return `$${(tvl / 1e6).toFixed(1)}M`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 75;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 35;
  return 30;
}

/** The category's two actions, in the words a farmer can follow: the position, then the second proof of use. */
function actionsFor(p: SnapshotProtocol, capital: number, chain: string): { primary: string; secondary: string; cadence: string } {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  const usd = `$${capital}`;
  if (c.includes('lend')) return {
    primary: `Supply ${usd} of USDC to ${n} on ${chain} as your lending position`,
    secondary: `Borrow about 20% of the supplied value against the position on ${n}, hold it two days, then repay in full, so the wallet shows both sides of the market`,
    cadence: `add a small top-up deposit or a borrow-and-repay cycle on ${n}`,
  };
  if (c === 'dexs' || c.includes('dex')) return {
    primary: `Provide ${usd} of liquidity to ${n}'s deepest stable or major pair on ${chain}`,
    secondary: `Route your weekly swaps through ${n} itself rather than an aggregator, so the wallet's volume is native to the exchange`,
    cadence: `make two or three swaps through ${n} and rebalance the pool position if it drifts out of range`,
  };
  if (c.includes('cdp')) return {
    primary: `Deposit ${usd} of collateral into a ${n} vault on ${chain} and mint its stablecoin against the position`,
    secondary: `Hold the minted stablecoin in the same wallet, or park it in ${n}'s own stability pool, rather than selling it the same day`,
    cadence: `top the collateral up or mint a small further amount on ${n} so the vault never sits idle for a full week`,
  };
  if (c.includes('liquid staking')) return {
    primary: `Stake ${usd} of ${chain}'s native asset through ${n} and keep the liquid staking receipt in the wallet`,
    secondary: `Use the receipt token once in a second venue on ${chain} (as collateral or in a pool), then bring it back, so the wallet shows the receipt actually circulating`,
    cadence: `stake a small further amount through ${n} or claim and restake the rewards`,
  };
  if (c.includes('restak') || c.includes('restaking')) return {
    primary: `Restake ${usd} of a liquid staking asset through ${n} on ${chain} and keep the restaked position open`,
    secondary: `Pick an operator or strategy inside ${n} deliberately and leave it unchanged for the hold period, rather than hopping between options`,
    cadence: `add a small restake or claim and re-deposit rewards through ${n}`,
  };
  if (c.includes('staking')) return {
    primary: `Stake ${usd} of the staking asset through ${n} on ${chain} and keep the position bonded`,
    secondary: `Claim staking rewards once they accrue and restake them through ${n} instead of withdrawing them`,
    cadence: `claim and restake rewards, or add a small new stake, on ${n}`,
  };
  if (c.includes('bridge')) return {
    primary: `Bridge ${usd} of USDC through ${n} to ${chain} and put the bridged funds to work in one app on the far side`,
    secondary: `Bridge a smaller amount back through ${n} two or three weeks later, so the wallet shows a round trip spread over time rather than a same-day bounce`,
    cadence: `bridge a small amount through ${n} in the other direction or to another chain it serves`,
  };
  if (c.includes('derivative') || c.includes('options')) return {
    primary: `Deposit ${usd} of USDC as margin on ${n} on ${chain} and open one small position hedged against a spot holding`,
    secondary: `Close and reopen a modest position on ${n} in a later week at a similar size, so the account shows returning volume rather than one trade`,
    cadence: `trade a small hedged position on ${n}, keeping margin usage under a fifth of the deposit`,
  };
  if (c.includes('yield') || c.includes('farm') || c.includes('liquidity manager')) return {
    primary: `Deposit ${usd} into ${n}'s main vault or pool on ${chain} and keep the shares in the wallet`,
    secondary: `Harvest the accrued yield on ${n} once and re-deposit it into the same vault, so the position compounds on record`,
    cadence: `harvest and re-deposit the yield on ${n}, or add a small top-up`,
  };
  if (c.includes('curator') || c.includes('allocator') || c.includes('collateral')) return {
    primary: `Deposit ${usd} into a ${n} vault on ${chain} and keep the vault shares for the whole hold`,
    secondary: `Read the vault's allocation report on ${n}'s own page and, if it offers more than one vault, move a small part into a second one`,
    cadence: `add a small top-up deposit to the ${n} vault so the share balance keeps moving`,
  };
  if (c.includes('rwa')) return {
    primary: `Mint or subscribe ${usd} of ${n}'s tokenised asset on ${chain} and hold it in the wallet`,
    secondary: `Claim the first yield or coupon payment ${n} distributes and leave it in the wallet as evidence of a held position`,
    cadence: `check the position's reported value on ${n} and add a small subscription if the round is open`,
  };
  if (c.includes('basis')) return {
    primary: `Deposit ${usd} of USDC into ${n}'s basis vault on ${chain} and keep the shares`,
    secondary: `Leave the position untouched through at least one funding cycle on ${n} before judging it, since basis returns arrive unevenly`,
    cadence: `add a small top-up deposit to ${n} or claim and re-deposit distributions`,
  };
  if (c.includes('launchpad')) return {
    primary: `Register the wallet on ${n} and take a small ${usd} allocation in the next sale it hosts on ${chain}`,
    secondary: `Complete every participation step ${n} asks for (registration, deposit window, claim) inside its own deadlines rather than only the first`,
    cadence: `join each new sale ${n} opens at the same small size while you farm it`,
  };
  if (c.includes('prediction')) return {
    primary: `Fund ${usd} on ${n} and take positions in three or four of its most liquid markets on ${chain}`,
    secondary: `Settle or roll at least one position on ${n} to completion so the account shows resolved activity, not only open bets`,
    cadence: `trade one or two markets on ${n} at small size`,
  };
  if (c.includes('insurance')) return {
    primary: `Buy ${usd} of cover from ${n} on ${chain} against a position you actually hold, and keep the policy to expiry`,
    secondary: `Renew or extend the cover on ${n} once, so the wallet shows a second premium rather than a single purchase`,
    cadence: `keep the cover in force and note its renewal date from ${n}'s page`,
  };
  if (c.includes('synthetic') || c.includes('stable') || c.includes('algo')) return {
    primary: `Mint ${usd} of ${n}'s stable or synthetic asset against collateral on ${chain} and hold the minted asset`,
    secondary: `Provide a small part of the asset minted on ${n} as liquidity on ${chain}, or repay and re-mint once, so the wallet shows ${n}'s asset being used rather than only minted`,
    cadence: `adjust the collateral on ${n} to keep the position at a steady ratio`,
  };
  if (c.includes('index')) return {
    primary: `Deposit ${usd} into ${n}'s index vault on ${chain} and hold the position`,
    secondary: `Rebalance or top up once on ${n} after its next scheduled rebalance so the wallet tracks the index's own rhythm`,
    cadence: `add a small top-up to the ${n} position`,
  };
  if (c.includes('chain')) return {
    primary: `Bridge ${usd} to ${n}'s chain and make it the wallet's home chain for the hold period`,
    secondary: `Use two or three native apps on ${n} (a swap, a lend, a bridge out and back) so the wallet reads as a real user of the chain`,
    cadence: `transact on ${n} in the chain's own apps, a few transactions each week`,
  };
  if (c.includes('privacy')) return {
    primary: `Deposit ${usd} into ${n} on ${chain} and make one shielded transfer to a second wallet you control`,
    secondary: `Withdraw part of the position from ${n} after the hold so the wallet shows a full deposit-use-withdraw cycle`,
    cadence: `make one further shielded transfer through ${n} at small size`,
  };
  if (c.includes('btc')) return {
    primary: `Deposit ${usd} of BTC or its wrapped form through ${n} on ${chain} and keep the position open`,
    secondary: `Claim or compound the first yield ${n} pays on the BTC position rather than withdrawing it`,
    cadence: `add a small BTC top-up through ${n} or compound its yield`,
  };
  if (c.includes('payment') || c.includes('card')) return {
    primary: `Open a ${n} account, fund it with ${usd} on ${chain} and make your first real payment through it`,
    secondary: `Use ${n} for ordinary spending across several days rather than one transaction, so the account shows a genuine pattern`,
    cadence: `make two or three ordinary payments through ${n}`,
  };
  if (c.includes('ai')) return {
    primary: `Fund ${usd} on ${n} on ${chain} and use its agent or inference service for a real task each week`,
    secondary: `Keep any usage balance or credits on ${n} in the wallet between sessions instead of draining them after each use`,
    cadence: `run one real task through ${n} and top the balance up when it runs low`,
  };
  if (c.includes('locker')) return {
    primary: `Lock a small position (about ${usd}) through ${n} on ${chain} for at least the hold period`,
    secondary: `Extend or add to the lock on ${n} once before it expires, so the wallet shows commitment rather than a single click`,
    cadence: `check the lock's status on ${n} and extend it when the option opens`,
  };
  if (c.includes('nft')) return {
    primary: `Buy one modest item (about ${usd}) on ${n} on ${chain} and hold it rather than flipping it the same day`,
    secondary: `List one item for sale on ${n} at a fair price so the wallet shows both sides of the marketplace`,
    cadence: `make one small trade or listing update on ${n}`,
  };
  return {
    primary: `Deposit ${usd} of USDC into ${n} on ${chain} and keep the position open`,
    secondary: `Make a second, smaller deposit into ${n} a week later, so the wallet shows a returning user rather than a single visit`,
    cadence: `make one qualifying action on ${n}, such as a deposit, a swap or a vote`,
  };
}

/** The momentum sentence for a row, from its own seven-day figure. */
function momentumNote(p: SnapshotProtocol): string {
  const g = p.change_7d;
  if (g === null) return `${p.name}'s record reports no seven-day TVL change, so size the position as if its trend were unknown and rely on the hold period, not momentum.`;
  if (g >= 10) return `${p.name}'s TVL rose ${g.toFixed(1)}% in the last seven days: interest is arriving before any token does, which is when qualifying activity is cheapest to establish.`;
  if (g <= -10) return `${p.name}'s TVL fell ${Math.abs(g).toFixed(1)}% in the last seven days: farm it only at the stated size, and treat a further slide as your signal to stop adding.`;
  if (g >= 0) return `${p.name}'s TVL is roughly steady (${g >= 0 ? '+' : ''}${g.toFixed(1)}% over seven days), so the case rests on its size and record, not on a hot week.`;
  return `${p.name}'s TVL slipped ${Math.abs(g).toFixed(1)}% over seven days: no reason to rush, and a reason to keep the position at the stated size.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. Every step is built from
 * the protocol's own record (category, chains, TVL, age, seven-day change), so no two protocols share
 * a plan, and the generic steps vary their wording by protocol as well.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const second = secondChainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const fees = feeProfile(chain);
  const acts = actionsFor(p, capital, chain);
  const ageNote = age === null ? 'DefiLlama gives it no listing date' : age >= 730 ? `it has run ${Math.floor(age / 365)} years with no token on record` : age >= 365 ? 'it has run over a year with no token on record' : `it has been tracked for ${age} days with no token on record`;
  return [
    {
      text: pick([
        `Start with a fresh wallet that holds only the funds this farm needs, and fund it on ${chain}, the first chain ${p.name}'s record names. Keep its seed phrase offline and never reuse the wallet for unrelated holdings.`,
        `Use one dedicated wallet for ${p.name} so its activity is easy to prove later, fund it on ${chain}, and keep the seed phrase written down offline. Do not mix the farm with a wallet that holds other assets.`,
        `Set up a separate wallet for this farm, put the working funds on ${chain}, the first chain in ${p.name}'s record, and store the recovery phrase offline before you deposit anything.`,
      ], p, 0),
      cost: fees.fund,
      time: '10 minutes',
    },
    {
      text: `${acts.primary}. ${p.name} records ${tvlText(p.tvl_usd)} of TVL, so a $${capital} position is a genuine user position, not dust the protocol would filter out.`,
      cost: `$${capital} of capital and ${fees.action}`,
      time: '15 minutes to set up',
    },
    {
      text: `${acts.secondary}.`,
      cost: fees.weekly,
      time: '20 minutes, once',
    },
    second !== null
      ? {
          text: `${p.name} also runs on ${second} (its record names ${p.chains.length} chains). Repeat the core position there at half size, $${Math.max(25, Math.round(capital / 2))}, so the farm is not riding on a single chain's snapshot if the protocol counts activity per chain.`,
          cost: `$${Math.max(25, Math.round(capital / 2))} of capital and ${feeProfile(second).action}`,
          time: '15 minutes',
        }
      : {
          text: `${p.name}'s record names only ${chain}, so depth beats breadth here: after the first week, add a second deposit of $${Math.max(25, Math.round(capital / 2))} to the same position, timed apart from the first so the wallet's history spans more than one snapshot.`,
          cost: `$${Math.max(25, Math.round(capital / 2))} of capital and ${fees.action}`,
          time: '10 minutes, in week two',
        },
    {
      text: pick([
        `Keep a weekly rhythm for the whole hold: ${acts.cadence}. Wallets that appear once and vanish are the first pattern points systems learn to ignore.`,
        `Once a week, without fail, ${acts.cadence}. A steady cadence across the hold is worth more than a single large deposit on day one.`,
        `Give the position a pulse: every week ${acts.cadence}. Spread the actions out; do not compress them into one afternoon.`,
      ], p, 3),
      cost: fees.weekly,
      time: '10 minutes a week',
    },
    {
      text: `Hold everything for at least ${hold} days: ${ageNote}, and a launch snapshot, if one is ever taken, rewards wallets that were present across it. ${momentumNote(p)} Before withdrawing anything, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`,
      cost: `the $${capital} stays in the position; never pay a third party to claim`,
      time: `${hold} days`,
    },
    {
      text: pick([
        `Keep a farm log as you go: wallet address, every date, amount and transaction hash for ${p.name}. If ${p.name}'s TVL falls for two straight weeks or its team announces a token with a snapshot already taken, stop adding, withdraw in one step, and let the log be your proof of work either way.`,
        `Write down the wallet, the dates and every transaction hash for ${p.name} in a farm log. Re-check its TVL trend weekly: two falling weeks in a row, or a token announcement naming a past snapshot date, is your cue to unwind in one step rather than average down.`,
        `Log the wallet, dates, amounts and hashes for ${p.name} from day one. Exit rule, decided now: if its TVL halves from here or a token is announced with eligibility already closed, withdraw everything in one step and keep the log as the record of the attempt.`,
      ], p, 5),
      cost: 'nothing but the log; one withdrawal fee at the end',
      time: '5 minutes a week',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's form for data.js: the same figures and the same farm plan board.json carries. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    peer_count: row.model.peer_count,
    category_median_ratio: row.model.category_median_ratio,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const peers = peerModel(snapshot, model);
  const early = board.filter((r) => !r.watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_median_ratio: round4(peers.global_median_ratio),
    multiples: multiplesTable(snapshot, peers, board),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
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
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters once trimmed`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
