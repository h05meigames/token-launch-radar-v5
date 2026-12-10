// Token Launch Radar v5 — the comparables model.
//
// A launch is priced the way a market prices a peer: take the token-bearing
// protocols in the same category, look at what the market pays for each
// dollar of their TVL (market cap / TVL), and apply that category's median
// multiple to the pre-token protocol's TVL. Then adjust for what the
// snapshot actually says about this protocol right now:
//
//   implied = TVL x categoryMultiple x growth x inflow x timing x breadth
//
//   categoryMultiple  median MCap/TVL of live-token protocols in the same
//                     category (>= 3 comps, else the global median 0.169)
//   growth            7-day TVL change, clamped to [-50%, +100%], weight 0.6
//                     (v4 compounded the week into a month and let a +4448%
//                     outlier through; v5 caps the week first, then weights it)
//   inflow            the week's dollar inflow (TVL x clamped change) against
//                     the category's median positive weekly inflow, log-scaled
//                     so a $400M inflow and a $1M inflow no longer score the
//                     same; money moving in now counts, money leaving counts
//                     against
//   timing            launch-timing curve over tokenless age, peaking near
//                     two years (730 days): very new protocols have not earned
//                     a launch yet, very overdue ones have had their window
//   breadth           chain count, mild: 0.97 for one chain up to 1.05 for 5+
//
// Sanity clamp: the finished implied value is held to 2%..200% of TVL, so no
// protocol is wildly over- or under-valued against its comparables. The
// clamp is recorded on the row (multiple_clamped) instead of hidden.
//
// The board ranks the 40-protocol watchlist plus the largest launch
// candidates below the $50M floor that pass the house's own exclusion rule:
// records no token, and not a CEX, bridge, liquid-staking/restaking or
// wrapped/staked/versioned product. Live-token protocols are never ranked;
// they are the comparables, shown at their market values.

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
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  inflow_weight: number;
  inflow_floor: number;
  inflow_cap: number;
  timing_peak_days: number;
  timing_spread_days: number;
  timing_floor: number;
  timing_range: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_max_chains: number;
  multiple_floor: number;
  multiple_cap: number;
  min_category_comps: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.6,
  growth_floor: -50,
  growth_cap: 100,
  inflow_weight: 0.3,
  inflow_floor: 0.7,
  inflow_cap: 1.5,
  timing_peak_days: 730,
  timing_spread_days: 600,
  timing_floor: 0.65,
  timing_range: 0.35,
  unknown_age_days: 365,
  breadth_step: 0.02,
  breadth_max_chains: 5,
  multiple_floor: 0.02,
  multiple_cap: 2.0,
  min_category_comps: 3,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-5';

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
  age_days: number | null;
  implied_value_usd: number;
  launch_window: string;
  model: {
    category_multiple: number;
    category_comps: number;
    growth_pct: number;
    growth_multiplier: number;
    inflow_usd: number;
    inflow_multiplier: number;
    timing_multiplier: number;
    breadth_multiplier: number;
    multiple_clamped: boolean;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  launch_window: string;
  category_multiple: number;
  category_comps: number;
  growth_multiplier: number;
  inflow_multiplier: number;
  inflow_usd: number;
  timing_multiplier: number;
  breadth_multiplier: number;
  multiple_clamped: boolean;
  farm_steps: string[];
  watchlist: boolean;
}

/** One live-token comparable: the market's own value, never a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** One category's comparables: how the market prices this kind of protocol. */
export interface CategoryMultiple {
  category: string;
  comps: number;
  median_multiple: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  multiples: CategoryMultiple[];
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

/** The median of a non-empty list; the list is copied, never sorted in place. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped, staked or staking anywhere in the name. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;
/** A name that begins with an exchange's name. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
/** Categories that are a product of a token that already trades, never a launch. */
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token and not an excluded product. */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_OR_STAKED.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The comparables table: per-category median MCap/TVL over live-token protocols. */
export function categoryMultiples(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { byCategory: Map<string, { comps: number; multiple: number }>; global: number } {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const global = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, { comps: number; multiple: number }>();
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorized';
    const list = groups.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    groups.set(key, list);
  }
  for (const [key, ratios] of groups) {
    byCategory.set(key, {
      comps: ratios.length,
      multiple: ratios.length >= model.min_category_comps ? median(ratios) : global,
    });
  }
  return { byCategory, global };
}

/** The median positive weekly dollar inflow of pre-token protocols in a category. */
function medianPositiveInflow(
  snapshot: Snapshot,
  category: string | null,
  model: ModelConstants,
): number {
  const inflowOf = (p: SnapshotProtocol): number => {
    const pct = clamp(finite(p.change_7d, 0), model.growth_floor, model.growth_cap);
    return (p.tvl_usd * pct) / 100;
  };
  const inCategory = snapshot.protocols
    .filter((p) => isPreToken(p) && (p.category ?? null) === (category ?? null))
    .map(inflowOf)
    .filter((v) => v > 0);
  if (inCategory.length >= model.min_category_comps) return median(inCategory);
  const global = snapshot.protocols
    .filter((p) => isPreToken(p))
    .map(inflowOf)
    .filter((v) => v > 0);
  return global.length > 0 ? median(global) : 1;
}

/** The five factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: { byCategory: Map<string, { comps: number; multiple: number }>; global: number },
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): {
  implied: number;
  categoryMultiple: number;
  categoryComps: number;
  growthPct: number;
  growthMult: number;
  inflowUsd: number;
  inflowMult: number;
  timingMult: number;
  breadthMult: number;
  clamped: boolean;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const key = protocol.category ?? 'Uncategorized';
  const entry = multiples.byCategory.get(key);
  const categoryMultiple = entry !== undefined ? entry.multiple : multiples.global;
  const categoryComps = entry !== undefined ? entry.comps : 0;

  // Growth: the week's change, clamped first so one wild week cannot dominate,
  // then weighted. +100% week -> 1.6x, -50% week -> 0.7x, flat -> 1.0x.
  const growthPct = clamp(finite(protocol.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;

  // Inflow momentum: this week's dollar flow against the category's median
  // positive weekly flow, log-scaled so scale differences stay readable.
  const inflowUsd = Math.round((protocol.tvl_usd * growthPct) / 100);
  const medianInflow = medianPositiveInflow(snapshot, protocol.category, model);
  const ratio = inflowUsd / medianInflow;
  const inflowMult = clamp(
    1 + model.inflow_weight * Math.sign(ratio) * Math.log10(1 + Math.abs(ratio)),
    model.inflow_floor,
    model.inflow_cap,
  );

  // Launch timing: a bell over tokenless age, peaking near two years.
  const ageForModel = age ?? model.unknown_age_days;
  const z = (ageForModel - model.timing_peak_days) / model.timing_spread_days;
  const timingMult = model.timing_floor + model.timing_range * Math.exp(-(z * z));

  // Breadth: a little credit for being live on more than one chain.
  const breadthMult = 0.95 + model.breadth_step * Math.min(protocol.chains.length, model.breadth_max_chains);

  const rawMultiple = categoryMultiple * growthMult * inflowMult * timingMult * breadthMult;
  const clampedMultiple = clamp(rawMultiple, model.multiple_floor, model.multiple_cap);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * clampedMultiple));
  return {
    implied,
    categoryMultiple,
    categoryComps,
    growthPct,
    growthMult,
    inflowUsd,
    inflowMult,
    timingMult,
    breadthMult,
    clamped: clampedMultiple !== rawMultiple,
    age,
  };
}

/** The estimated launch window from tokenless age and inflow direction. */
export function launchWindow(age: number | null, inflowUsd: number): string {
  if (age === null) return '6–12 months';
  if (age >= 365 && age <= 1095 && inflowUsd > 0) return 'Next 3 months';
  if (age > 1095 && age <= 1460) return '3–6 months';
  if (age < 365) return '6–12 months';
  return '12+ months';
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const multiples = categoryMultiples(snapshot, model);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names, even one the snapshot no
  // longer carries (it cannot, but coverage is the gate's row and is never
  // gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: launch candidates below the watchlist floor, by TVL.
  // Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isLaunchCandidate(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, multiples, snapshot, model);
    return { p, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    launch_window: launchWindow(s.v.age, s.v.inflowUsd),
    model: {
      category_multiple: round4(s.v.categoryMultiple),
      category_comps: s.v.categoryComps,
      growth_pct: round4(s.v.growthPct),
      growth_multiplier: round4(s.v.growthMult),
      inflow_usd: s.v.inflowUsd,
      inflow_multiplier: round4(s.v.inflowMult),
      timing_multiplier: round4(s.v.timingMult),
      breadth_multiplier: round4(s.v.breadthMult),
      multiple_clamped: s.v.clamped,
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age, launchWindow(s.v.age, s.v.inflowUsd)).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** How often to act, from the estimated launch window: sooner means front-load. */
function cadenceFor(window: string): string {
  if (window === 'Next 3 months') return 'twice a week';
  if (window === '3–6 months') return 'once a week';
  if (window === '6–12 months') return 'every two weeks';
  return 'once a month';
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('cdp manager'))
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: five steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age, launch window), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, window: string): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const cadence = cadenceFor(window);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action ${cadence}, such as a deposit, a borrow, a swap or a vote, while the launch window is ${window}.`,
      cost: 'about $2 of gas each time',
      time: '10 minutes each time',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
  ];
}

/** How many live-token protocols the comparables view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The live-token protocols, by market cap, for the dashboard's comparables view. */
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
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    launch_window: row.launch_window,
    category_multiple: row.model.category_multiple,
    category_comps: row.model.category_comps,
    growth_multiplier: row.model.growth_multiplier,
    inflow_multiplier: row.model.inflow_multiplier,
    inflow_usd: row.model.inflow_usd,
    timing_multiplier: row.model.timing_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    multiple_clamped: row.model.multiple_clamped,
    farm_steps: row.farm_steps,
    watchlist: false, // buildRadar marks the watchlist rows below
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const multiples = categoryMultiples(snapshot, model);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radarRows = board.map(radarRow);
  const wl = new Set(snapshot.watchlist);
  for (const r of radarRows) r.watchlist = wl.has(r.slug);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: round4(multiples.global),
    multiples: [...multiples.byCategory.entries()]
      .map(([category, v]) => ({ category, comps: v.comps, median_multiple: round4(v.multiple) }))
      .sort((a, b) => b.comps - a.comps || (a.category < b.category ? -1 : 1)),
    rows: radarRows,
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
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
