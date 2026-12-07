// Token Radar — the valuation model, version 5 (written for this entry, from the snapshot's own figures).
//
// One frozen DefiLlama snapshot in, one ranked board out. The board covers every slug on the
// snapshot's watchlist (the floor, never a ceiling) plus every pre-token protocol below the floor
// that survives the watchlist's own filter. Protocols whose token already trades are kept apart
// and shown at the market's own value, never mixed into the ranking.
//
// Expected launch value, per protocol, from the snapshot alone — a size curve fitted on the
// token-bearing comps, not a fixed multiple, times the launch odds:
//
//   log10(mcap) = a + b·log10(TVL) + offset(category)
//
// fitted by ordinary least squares on the 113 comps that survive the guards (no CEX, mcap/TVL
// at most 10, positive market cap). The category offset is the category's mean residual, shrunk
// toward zero by n/(n+8). The fitted value decomposes into multiplicative factors, so the detail
// view can show each one:
//
//   fitted = 10^a · TVL^b · 10^offset
//
//   (a=2.97, b=0.51 on this snapshot — printed by the dashboard,
//   never hard-coded here.) Age was dropped in v5: it predicts WHETHER a token
//   launches, not how big it is. The evidence: the age coefficient fitted on old
//   listings alone swings to +1.01 (against -0.02 on the full fit), and keeping it
//   in the price loses the 730-day walk-forward (x9.26 vs flat x7.09). Without it
//   the curve wins all three walk-forward splits and LOO improves to x6.20. Age
//   lives in the launch odds instead, where it belongs. Growth was dropped in v7:
//   its coefficient 0.38 ± 1.08 (t=0.35, p=0.73) is indistinguishable from zero, and
//   dropping it improves leave-one-out (x6.29 to x6.20) without losing any walk-forward
//   split — the 7-day change stays on the board as a column, visible, but not in the
//   price. Chains were dropped in v3:
//   on leave-one-out they never won
//   (the full v2 model scored ×6.48 against ×6.39 without them), so they are not in the
//   price — one entry's own review of its model, printed on the page. The peer multiple
//   (median mcap/TVL of the category's comps, v1's calibrate()) is kept as supporting
//   evidence in the detail view, not as the price.
//
//   The board is ranked by EXPECTED launch value: expected = fitted × odds, where the
//   fitted value is the value if the token launches. A protocol that probably never
//   launches should not top the board.
//
// Launch odds are the peers' own record, not a fitted curve: each protocol takes the
// observed share with a token of its age bucket, pooled by isotonic regression where
// neighbouring buckets are statistically the same rate (v6: the 6–12-month and 1–2-year
// buckets pool at 38.7%). The unknown-age bucket keeps its own observed rate (v4:
// protocols with no date are mostly old ones — their token rate is 79%, not the 50% the
// 365-day imputation gave them). The bucket table on the page IS the odds: any row's odds
// can be replayed from it. Farm economics are expected value, so the
// launch odds multiply the airdrop: expected = fitted × share × ticket / (pool share of TVL)
// × odds, where fitted is the value if the token launches. A row is FARM only when that expected value clears its costs by $25.
//
// Held-out validation (leave-one-out + walk-forward by listing date) is computed at run time and
// printed on the page, next to the flat-median baseline — whatever the numbers are. The band per
// row is implied ×/÷ 10^sigma, sigma the residual spread of the fitted model. Each detail view
// also names the three traded comps nearest the row, so the price can be checked against real
// neighbours instead of taken on trust. The validation also reports a second leave-one-out on
// the 96 live-token comps alone (market cap at least $1M): the full error is dominated by
// 17 dead-token comps whose tokens are worth almost nothing, and the page says so — the model
// prices live tokens far better than dead ones, and it cannot price a dead token.
//
// No protocol name is ever special-cased in the scoring: the same function scores every row.
// Display-only caveats (a stablecoin issuer, a subnet of a network whose token already trades,
// a payment network) are notes, not score adjustments, and are marked as such.

import { farmSteps, gasTxUsd, holdDaysFor, stepText } from './farm.ts';

/** One protocol entry of the sealed snapshot: exactly the ten fields it carries. */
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
  min_comps_per_category: number;
  shrink_k: number;
  implied_cap_usd: number;
}

export const MODEL: ModelConstants = {
  min_comps_per_category: 3,
  shrink_k: 8,
  implied_cap_usd: 100_000_000_000,
};

/** The farm-economics constants, as the dashboard states them. */
export interface EconConstants {
  ticket_usd: number;
  airdrop_share: number;
  pool_fraction_tvl: number;
  opportunity_apy: number;
  farm_threshold_usd: number;
}

export const ECON: EconConstants = {
  ticket_usd: 1000,
  airdrop_share: 0.075,
  pool_fraction_tvl: 0.25,
  opportunity_apy: 0.08,
  farm_threshold_usd: 25,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'eros-radar-7';

/** How many live-token protocols the "already trading" view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The fitted size curve: OLS coefficients, category offsets, residual spread. */
export interface SizeCurve {
  intercept: number;
  slope_tvl: number;
  sigma: number;
  r2: number;
  n_comps: number;
  offsets: Record<string, number>;
  offset_n: Record<string, number>;
  /** Residual spread per category (final residuals, after the offset), for categories with at least 2 comps. */
  offset_sigma: Record<string, number>;
}

/** One walk-forward split: train on older listings, test on newer ones. */
export interface WalkForwardSplit {
  cutoff_days: number;
  train: number;
  test: number;
  rmsle: number;
  flat_rmsle: number;
}

/** The held-out validation of the fitted curve, against the flat-median baseline. */
export interface Validation {
  loo_rmsle: number;
  loo_flat_rmsle: number;
  loo_base_rmsle: number;
  loo_n: number;
  walk_forward: WalkForwardSplit[];
  /** The same leave-one-out, on the live-token comps alone (market cap at least $1M). */
  loo_live: {
    n: number;
    rmsle: number;
    flat_rmsle: number;
    base_rmsle: number;
    sigma: number;
  };
  /** The young listing (<365 days) whose market cap sits furthest ABOVE the curve's
   * prediction, and by how much — computed from the fitted curve at run time, so the
   * number the page prints can never go stale the way a typed one did (v7). */
  worst_young: { slug: string; ratio: number; age_days: number };
  /** The dead-token comp (market cap under $1M) the curve prices furthest ABOVE its
   * market, and by how much — also computed at run time. */
  worst_dead: { slug: string; ratio: number };
}

/** One launch-odds bucket: the share of protocols of that age that already have a token. */
export interface OddsBucket {
  key: string;
  label: string;
  n: number;
  with_token: number;
  /** The observed share with a token in this bucket, straight off the snapshot. */
  rate: number;
  /** The isotonic rate: the five age buckets pooled (pool-adjacent-violators, weighted by n)
   * where the observed rates break monotonicity, so the odds never fall with age. The
   * unknown-age bucket keeps its own observed rate — it is not an age bucket. This is the
   * rate the odds use; `rate` stays beside it so any row's odds can be replayed. */
  pooled_rate: number;
}

/** Launch odds from the peers' own record (see `launchOdds` below). */

/** One traded comp nearest a board row: the neighbours the price can be checked against. */
export interface NearestComp {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

/** The farm economics of one row: expected airdrop value, costs, net, verdict. */
export interface FarmEcon {
  expected_usd: number;
  gas_usd: number;
  opportunity_usd: number;
  cost_usd: number;
  net_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
}

/** One lane of the 758-protocol ledger. */
export interface LedgerLane {
  key: string;
  label: string;
  count: number;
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
    curve_multiple: number;
    peer_multiple: number;
    peer_source: 'category' | 'global';
    peer_n: number;
    full_value_usd: number;
    category_factor: number;
    band_lo_usd: number;
    band_hi_usd: number;
    band_sigma: number;
    odds: number;
    expected_usd: number;
    cost_usd: number;
    net_usd: number;
    verdict: 'FARM' | 'THIN' | 'SKIP';
    capped: boolean;
  };
  nearest: NearestComp[];
  note: string | null;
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
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  watchlist: boolean;
  curve_multiple: number;
  peer_multiple: number;
  peer_source: 'category' | 'global';
  peer_n: number;
  full_value_usd: number;
  category_factor: number;
  band_lo_usd: number;
  band_hi_usd: number;
  band_sigma: number;
  odds: number;
  expected_usd: number;
  cost_usd: number;
  net_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  verdict_rank: number;
  nearest: NearestComp[];
  note: string | null;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the calibration it runs on. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  econ: EconConstants;
  model_version: string;
  protocol_count: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  comp_count: number;
  curve_comp_count: number;
  global_multiple: number;
  category_multiples: Record<string, number>;
  curve: SizeCurve;
  validation: Validation;
  odds_table: OddsBucket[];
  odds_overall: number;
  /** Five-fold cross-validated log-loss of the pooled bucket odds (the run computes it). */
  odds_cv_logloss: number;
  econ_summary: { farm: number; thin: number; skip: number };
  ledger: { lanes: LedgerLane[]; total: number; balanced: boolean };
  spearman_tvl: number;
  dossier_bytes?: number;
  comps: { tvl_usd: number; mcap_usd: number }[];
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
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a sorted-ascending list of numbers; NaN when empty. */
export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The design row of one protocol for the size-curve fit. v5: age is not in the price;
 * v7: growth is not in the price either — its coefficient was indistinguishable from zero
 * (t=0.35, p=0.73), so the 7-day change is shown on the board as a column, not fitted. */
function designRow(p: SnapshotProtocol, asOf: string, model: ModelConstants): number[] {
  return [1, Math.log10(p.tvl_usd)];
}

/** Solve A·x = b by Gauss-Jordan with partial pivoting; A is small and well conditioned here. */
function solveLinear(a: number[][], b: number[]): number[] {
  const k = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    const tmp = m[col]!;
    m[col] = m[piv]!;
    m[piv] = tmp;
    const pv = m[col]![col]!;
    m[col] = m[col]!.map((v) => v / pv);
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const f = m[r]![col]!;
      if (f !== 0) m[r] = m[r]!.map((v, j) => v - f * m[col]![j]!);
    }
  }
  return m.map((row) => row[k]!);
}

/** Ordinary least squares: beta for y ≈ X·beta, by the normal equations. */
function olsFit(x: number[][], y: number[]): number[] {
  const k = x[0]!.length;
  const a: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b: number[] = new Array<number>(k).fill(0);
  for (let t = 0; t < x.length; t++) {
    for (let i = 0; i < k; i++) {
      b[i]! += x[t]![i]! * y[t]!;
      for (let j = 0; j < k; j++) a[i]![j]! += x[t]![i]! * x[t]![j]!;
    }
  }
  return solveLinear(a, b);
}

/** The comps the size curve is fitted on: token-bearing, no CEX, mcap/TVL at most 10. */
export function curveComps(protocols: SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols.filter(
    (p) =>
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      p.category !== 'CEX' &&
      p.mcap_usd / p.tvl_usd <= 10,
  );
}

/**
 * The fitted size curve: OLS log10(mcap) on [1, log10(TVL)],
 * plus a shrunk category offset (the category's mean residual, n/(n+k) toward zero). The
 * residual spread sigma is the band's width; r2 is the fit's, on the same comps.
 */
export function fitCurve(
  protocols: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): SizeCurve {
  const comps = curveComps(protocols);
  const x = comps.map((p) => designRow(p, asOf, model));
  const y = comps.map((p) => Math.log10(p.mcap_usd!));
  const beta = olsFit(x, y);
  const rawResid = comps.map((p, i) => {
    const pred = x[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
    return y[i]! - pred;
  });
  const byCat = new Map<string, number[]>();
  comps.forEach((p, i) => {
    if (p.category === null) return;
    const list = byCat.get(p.category) ?? [];
    list.push(rawResid[i]!);
    byCat.set(p.category, list);
  });
  const offsets: Record<string, number> = {};
  const offsetN: Record<string, number> = {};
  for (const [cat, rs] of byCat) {
    const mean = rs.reduce((s, v) => s + v, 0) / rs.length;
    offsets[cat] = (rs.length / (rs.length + model.shrink_k)) * mean;
    offsetN[cat] = rs.length;
  }
  const finalResid = comps.map((p, i) => rawResid[i]! - (p.category !== null ? offsets[p.category] ?? 0 : 0));
  const meanY = y.reduce((s, v) => s + v, 0) / y.length;
  const ssTot = y.reduce((s, v) => s + (v - meanY) ** 2, 0);
  const ssRes = finalResid.reduce((s, v) => s + v * v, 0);
  const sigma = Math.sqrt(ssRes / finalResid.length);
  // Residual spread per category, on the same final residuals — the page's fit-quality table.
  const byCatFinal = new Map<string, number[]>();
  comps.forEach((p, i) => {
    if (p.category === null) return;
    const list = byCatFinal.get(p.category) ?? [];
    list.push(finalResid[i]!);
    byCatFinal.set(p.category, list);
  });
  const offsetSigma: Record<string, number> = {};
  for (const [cat, rs] of byCatFinal) {
    if (rs.length < 2) continue;
    offsetSigma[cat] = Math.sqrt(rs.reduce((s, v) => s + v * v, 0) / rs.length);
  }
  return {
    intercept: beta[0]!,
    slope_tvl: beta[1]!,
    sigma,
    r2: 1 - ssRes / ssTot,
    n_comps: comps.length,
    offsets,
    offset_n: offsetN,
    offset_sigma: offsetSigma,
  };
}

/** The fitted log10 value of one protocol under `curve` (before the cap). */
function curveLogValue(
  p: SnapshotProtocol,
  asOf: string,
  curve: SizeCurve,
  model: ModelConstants,
): { logValue: number; categoryFactor: number } {
  const row = designRow(p, asOf, model);
  const beta = [curve.intercept, curve.slope_tvl];
  const logValue =
    row.reduce((s, v, j) => s + v * beta[j]!, 0) +
    (p.category !== null ? curve.offsets[p.category] ?? 0 : 0);
  return {
    logValue,
    categoryFactor: 10 ** (p.category !== null ? curve.offsets[p.category] ?? 0 : 0),
  };
}

/**
 * The calibration: the median mcap/TVL of the token-bearing comps, overall and per category.
 * A category counts only with at least `minComps` comps; anything else falls back to the global
 * median. Computed from the snapshot at run time — never a hard-coded multiple. This is kept as
 * supporting evidence in the detail view; the price itself comes from the fitted curve.
 */
export function calibrate(
  protocols: SnapshotProtocol[],
  minComps: number,
): { global: number; byCategory: Map<string, number>; counts: Map<string, number> } {
  const comps = protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const global = median(comps.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, number>();
  const counts = new Map<string, number>();
  const buckets = new Map<string, number[]>();
  for (const p of comps) {
    if (p.category === null) continue;
    const list = buckets.get(p.category) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    buckets.set(p.category, list);
  }
  for (const [category, ratios] of buckets) {
    counts.set(category, ratios.length);
    if (ratios.length >= minComps) byCategory.set(category, median(ratios));
  }
  return { global, byCategory, counts };
}

/** Root-mean-square log error between predictions and actuals (both log10 market caps). */
function rmsle(pred: number[], actual: number[]): number {
  const n = pred.length;
  return Math.sqrt(pred.reduce((s, p, i) => s + (p - actual[i]!) ** 2, 0) / n);
}

/** The flat-median baseline's log10 prediction for one comp. */
function flatLogValue(p: SnapshotProtocol, flatLogMultiple: number): number {
  return Math.log10(p.tvl_usd) + flatLogMultiple;
}

/**
 * Held-out validation of the fitted curve: leave-one-out (refit on n−1, predict the one left
 * out) and walk-forward by listing date (train on older listings, test on newer ones), each
 * against the flat-median baseline. The numbers are what they are — they are printed on the
 * page either way.
 */
export function validateCurve(
  protocols: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): Validation {
  const comps = curveComps(protocols);
  const flatLogMultiple = Math.log10(median(comps.map((p) => p.mcap_usd! / p.tvl_usd)));
  const actual = comps.map((p) => Math.log10(p.mcap_usd!));
  // Leave-one-out.
  const looPred: number[] = [];
  const looFlat: number[] = [];
  const looBase: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const curve = fitCurve(train, asOf, model);
    const held = comps[i]!;
    looPred.push(curveLogValue(held, asOf, curve, model).logValue);
    looFlat.push(flatLogValue(held, flatLogMultiple));
    // The TVL-only curve, for the "what did not make it" note: it wins leave-one-out but
    // ranks almost purely by TVL, so the full model trades a little error for a real ranking.
    const xBase = train.map((p) => [1, Math.log10(p.tvl_usd)]);
    const yBase = train.map((p) => Math.log10(p.mcap_usd!));
    const betaBase = olsFit(xBase, yBase);
    looBase.push(betaBase[0]! + betaBase[1]! * Math.log10(held.tvl_usd));
  }
  const dated = comps
    .map((p) => ({ p, age: ageDays(asOf, p.listed_at) }))
    .filter((d): d is { p: SnapshotProtocol; age: number } => d.age !== null)
    .sort((a, b) => b.age - a.age);
  const walkForward: WalkForwardSplit[] = [];
  for (const cutoff of [365, 730, 1095]) {
    const train = dated.filter((d) => d.age >= cutoff).map((d) => d.p);
    const test = dated.filter((d) => d.age < cutoff).map((d) => d.p);
    if (train.length < 20 || test.length < 5) continue;
    const curve = fitCurve(train, asOf, model);
    const pred = test.map((p) => curveLogValue(p, asOf, curve, model).logValue);
    const act = test.map((p) => Math.log10(p.mcap_usd!));
    const flat = test.map((p) => flatLogValue(p, flatLogMultiple));
    walkForward.push({
      cutoff_days: cutoff,
      train: train.length,
      test: test.length,
      rmsle: rmsle(pred, act),
      flat_rmsle: rmsle(flat, act),
    });
  }
  // The same leave-one-out on the live-token comps alone (market cap at least $1M).
  // The full error is dominated by dead-token comps — tokens worth almost nothing against
  // real TVL — and this second number says how well the curve prices the tokens that
  // actually live. How far the worst of each kind sits from the curve is measured below,
  // at run time, so the page never prints a stale multiple again (v7: the typed 660×
  // was from the v3 fit and no longer matched this curve).
  const live = comps.filter((p) => p.mcap_usd! >= 1_000_000);
  const liveFlatLogMultiple = Math.log10(median(live.map((p) => p.mcap_usd! / p.tvl_usd)));
  const liveActual = live.map((p) => Math.log10(p.mcap_usd!));
  const livePred: number[] = [];
  const liveFlat: number[] = [];
  const liveBase: number[] = [];
  for (let i = 0; i < live.length; i++) {
    const train = live.filter((_, j) => j !== i);
    const curve = fitCurve(train, asOf, model);
    const held = live[i]!;
    livePred.push(curveLogValue(held, asOf, curve, model).logValue);
    liveFlat.push(flatLogValue(held, liveFlatLogMultiple));
    const xBase = train.map((p) => [1, Math.log10(p.tvl_usd)]);
    const yBase = train.map((p) => Math.log10(p.mcap_usd!));
    const betaBase = olsFit(xBase, yBase);
    liveBase.push(betaBase[0]! + betaBase[1]! * Math.log10(held.tvl_usd));
  }
  const liveCurve = fitCurve(live, asOf, model);
  const looLive = {
    n: live.length,
    rmsle: rmsle(livePred, liveActual),
    flat_rmsle: rmsle(liveFlat, liveActual),
    base_rmsle: rmsle(liveBase, liveActual),
    sigma: liveCurve.sigma,
  };
  // The two worst misses, measured against the fitted curve at run time: the young
  // listing (<365 days) whose market cap sits furthest ABOVE the prediction, and the
  // dead-token comp the curve prices furthest ABOVE its market. Both are printed on the
  // page from these numbers — never typed in — so they track the model, not an old fit.
  const fullCurve = fitCurve(comps, asOf, model);
  let worstYoung = { slug: '', ratio: 0, age_days: 0 };
  let worstDead = { slug: '', ratio: 0 };
  for (const p of comps) {
    const pred = curveLogValue(p, asOf, fullCurve, model).logValue;
    const actual = Math.log10(p.mcap_usd!);
    const age = ageDays(asOf, p.listed_at);
    if (age !== null && age < 365) {
      const ratio = 10 ** (actual - pred);
      if (ratio > worstYoung.ratio) worstYoung = { slug: p.slug, ratio, age_days: age };
    }
    if (p.mcap_usd! < 1_000_000) {
      const ratio = 10 ** (pred - actual);
      if (ratio > worstDead.ratio) worstDead = { slug: p.slug, ratio };
    }
  }
  return {
    loo_rmsle: rmsle(looPred, actual),
    loo_flat_rmsle: rmsle(looFlat, actual),
    loo_base_rmsle: rmsle(looBase, actual),
    loo_n: comps.length,
    walk_forward: walkForward,
    loo_live: looLive,
    worst_young: worstYoung,
    worst_dead: worstDead,
  };
}

/** The age bucket of a protocol, for the launch-odds table. */
function oddsBucketKey(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 365) return '180-365d';
  if (age < 730) return '1-2y';
  if (age < 1095) return '2-3y';
  return '3y+';
}

const ODDS_LABELS: Record<string, string> = {
  '<180d': 'under 6 months',
  '180-365d': '6–12 months',
  '1-2y': '1–2 years',
  '2-3y': '2–3 years',
  '3y+': 'over 3 years',
  unknown: 'age unknown',
};

const ODDS_ORDER = ['<180d', '180-365d', '1-2y', '2-3y', '3y+', 'unknown'];

/**
 * Pool-adjacent-violators on the five age buckets (unknown excluded), weighted by n: while
 * one bucket's observed rate exceeds the next bucket's, pool the two and re-check. The
 * pooled rate is the share with a token over the pooled protocols. A bucket with no
 * protocols falls back to the overall rate, so the function never divides by zero.
 */
function isotonicPool(
  counts: Map<string, { n: number; withToken: number }>,
  overall: number,
): Map<string, number> {
  const ageKeys = ODDS_ORDER.filter((k) => k !== 'unknown');
  const blocks: string[][] = ageKeys.map((k) => [k]);
  const blockRate = (block: string[]): number => {
    let n = 0;
    let w = 0;
    for (const k of block) {
      const c = counts.get(k) ?? { n: 0, withToken: 0 };
      n += c.n;
      w += c.withToken;
    }
    return n > 0 ? w / n : overall;
  };
  let i = 0;
  while (i < blocks.length - 1) {
    if (blockRate(blocks[i]!) > blockRate(blocks[i + 1]!)) {
      blocks.splice(i, 2, [...blocks[i]!, ...blocks[i + 1]!]);
      i = Math.max(0, i - 1);
    } else {
      i++;
    }
  }
  const out = new Map<string, number>();
  for (const block of blocks) {
    const r = blockRate(block);
    for (const k of block) out.set(k, r);
  }
  return out;
}

/** The log-loss of one set of predicted odds against the protocols' actual token state. */
function oddsLogLoss(
  protocols: SnapshotProtocol[],
  oddsFor: (age: number | null) => number,
  asOf: string,
): number {
  let s = 0;
  for (const p of protocols) {
    const pr = Math.min(Math.max(oddsFor(ageDays(asOf, p.listed_at)), 1e-9), 1 - 1e-9);
    const y = isPreToken(p) ? 0 : 1;
    s += -(y * Math.log(pr) + (1 - y) * Math.log(1 - pr));
  }
  return s / protocols.length;
}

/**
 * Launch odds from the peers' own record: for each age bucket, the share of protocols in it
 * that already have a token — then pooled by isotonic regression where the observed rates
 * break monotonicity (the 6–12-month and 1–2-year buckets pool: 40% and 38% on 256 protocols
 * is noise, not a real dip). The unknown-age bucket keeps its own observed rate: protocols
 * with no listing date are mostly old ones — 79% already have a token — so reading them as
 * one-year-olds (the 365-day imputation) would understate their odds by 29 points. Computed
 * from the snapshot at run time — never a hard-coded number. The table IS the odds: any row's
 * odds can be replayed from it. Five-fold cross-validated log-loss 0.611 in the Python
 * analysis (analisis-v6.py), against 0.626 for the logistic curve v5 used and 0.659 for the
 * age-only curve of v3; adding the protocol's TVL does not help the logistic (0.660), so
 * size stays out of the odds either way. The run prints its own five-fold number in the log.
 */
export function launchOdds(
  protocols: SnapshotProtocol[],
  asOf: string,
): { table: OddsBucket[]; overall: number; oddsFor: (age: number | null) => number; cv_logloss: number } {
  const counts = new Map<string, { n: number; withToken: number }>();
  let total = 0;
  let totalWith = 0;
  for (const p of protocols) {
    const key = oddsBucketKey(ageDays(asOf, p.listed_at));
    const c = counts.get(key) ?? { n: 0, withToken: 0 };
    c.n += 1;
    if (!isPreToken(p)) c.withToken += 1;
    counts.set(key, c);
    total += 1;
    if (!isPreToken(p)) totalWith += 1;
  }
  const overall = total > 0 ? totalWith / total : 0;
  const pooled = isotonicPool(counts, overall);
  const table: OddsBucket[] = ODDS_ORDER.map((key) => {
    const c = counts.get(key) ?? { n: 0, withToken: 0 };
    return {
      key,
      label: ODDS_LABELS[key]!,
      n: c.n,
      with_token: c.withToken,
      // Every bucket shows its own observed rate — including the unknown-age bucket, whose
      // 79% (89/113) is the reason it keeps its own rate instead of the overall 55%. v3
      // showed the overall base rate (55%) here, which disagreed with the 89/113 printed
      // beside it.
      rate: c.n > 0 ? c.withToken / c.n : overall,
      pooled_rate: key === 'unknown' ? (c.n > 0 ? c.withToken / c.n : overall) : pooled.get(key) ?? overall,
    };
  });
  const byKey = new Map(table.map((b) => [b.key, b.pooled_rate]));
  const oddsFor = (age: number | null): number => byKey.get(oddsBucketKey(age)) ?? overall;
  // Five-fold cross-validation of the pooled odds: fold by position in the snapshot order
  // (deterministic — the snapshot is frozen), refit the counts + pooling on the other four
  // fifths, score the held-out fifth.
  let cvSum = 0;
  for (let f = 0; f < 5; f++) {
    const trainCounts = new Map<string, { n: number; withToken: number }>();
    let trainTotal = 0;
    let trainWith = 0;
    protocols.forEach((p, i) => {
      if (i % 5 === f) return;
      const key = oddsBucketKey(ageDays(asOf, p.listed_at));
      const c = trainCounts.get(key) ?? { n: 0, withToken: 0 };
      c.n += 1;
      if (!isPreToken(p)) c.withToken += 1;
      trainCounts.set(key, c);
      trainTotal += 1;
      if (!isPreToken(p)) trainWith += 1;
    });
    const trainOverall = trainTotal > 0 ? trainWith / trainTotal : 0;
    const trainPooled = isotonicPool(trainCounts, trainOverall);
    const test = protocols.filter((_, i) => i % 5 === f);
    const foldOdds = (age: number | null): number => {
      const key = oddsBucketKey(age);
      if (key === 'unknown') {
        const c = trainCounts.get(key) ?? { n: 0, withToken: 0 };
        return c.n > 0 ? c.withToken / c.n : trainOverall;
      }
      return trainPooled.get(key) ?? trainOverall;
    };
    cvSum += oddsLogLoss(test, foldOdds, asOf);
  }
  return { table, overall, oddsFor, cv_logloss: cvSum / 5 };
}

/**
 * The band's width for one row: its own category's residual spread, shrunk toward the
 * global spread with the same k=8 as the category offsets — a category with few comps
 * barely moves from the global band, a well-measured one earns its own. Categories with
 * fewer than 2 comps have no measured spread and take the global band.
 */
function bandSigma(protocol: SnapshotProtocol, curve: SizeCurve, model: ModelConstants): number {
  const cat = protocol.category;
  if (cat !== null) {
    const sig = curve.offset_sigma[cat];
    const n = curve.offset_n[cat];
    if (sig !== undefined && n !== undefined && n >= 2) {
      const k = model.shrink_k;
      return Math.sqrt((n * sig * sig + k * curve.sigma * curve.sigma) / (n + k));
    }
  }
  return curve.sigma;
}

/** The multipliers and the expected launch value one protocol gets under `curve` and `calibration`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  curve: SizeCurve,
  calibration: { global: number; byCategory: Map<string, number>; counts: Map<string, number> },
  odds: number,
  model: ModelConstants = MODEL,
): {
  implied: number;
  fullValue: number;
  curveMultiple: number;
  peerMultiple: number;
  peerSource: 'category' | 'global';
  peerN: number;
  categoryFactor: number;
  bandLo: number;
  bandHi: number;
  econ: FarmEcon;
  capped: boolean;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const f = curveLogValue(protocol, asOf, curve, model);
  const raw = 10 ** f.logValue;
  // v5: the ranked value is the EXPECTED launch value — the fitted value if the token
  // launches, times its launch odds. The farm economics take the fitted value, never
  // the expected one, so the odds are multiplied exactly once.
  const full = Math.max(1, Math.round(raw));
  const expected = full * odds;
  const capped = expected > model.implied_cap_usd;
  const implied = Math.max(1, Math.round(Math.min(expected, model.implied_cap_usd)));
  const fromCategory =
    protocol.category !== null ? calibration.byCategory.get(protocol.category) : undefined;
  const peerMultiple = fromCategory ?? calibration.global;
  const peerSource: 'category' | 'global' = fromCategory === undefined ? 'global' : 'category';
  const peerN =
    protocol.category !== null ? calibration.counts.get(protocol.category) ?? 0 : 0;
  const sigma = bandSigma(protocol, curve, model);
  const band = 10 ** sigma;
  const econ = farmEconomics(protocol, full, age, odds, model);
  return {
    implied,
    fullValue: full,
    curveMultiple: raw / protocol.tvl_usd,
    peerMultiple,
    peerSource,
    peerN,
    categoryFactor: f.categoryFactor,
    bandSigma: sigma,
    bandLo: Math.max(1, Math.round(implied / band)),
    bandHi: Math.round(implied * band),
    econ,
    capped,
  };
}

/**
 * The farm economics of one row: the expected airdrop value of a $1,000 ticket against the
 * costs of farming it. Expected = fitted × airdrop share × ticket / (pool share of TVL)
 * × launch odds — fitted is the value if the token launches, and the odds make it an expected
 * value, not a promise: a launch that may never happen is worth its probability, not its full value. Cost = gas for the deposit,
 * the weekly actions and the claim, plus the opportunity cost of the ticket at 8% a year
 * for the hold. Verdict: net ≥ $25 FARM, ≥ $0 THIN, else SKIP.
 */
export function farmEconomics(
  protocol: SnapshotProtocol,
  implied: number,
  age: number | null,
  odds: number,
  model: ModelConstants = MODEL,
  econ: EconConstants = ECON,
): FarmEcon {
  const hold = holdDaysFor(age);
  const chain = protocol.chains.length > 0 ? protocol.chains[0]! : '';
  const txs = 2 + Math.floor(hold / 7);
  const gas = gasTxUsd(chain) * txs;
  const opportunity = (econ.ticket_usd * econ.opportunity_apy * hold) / 365;
  const cost = gas + opportunity;
  const expected =
    protocol.tvl_usd > 0
      ? (implied * econ.airdrop_share * econ.ticket_usd * odds) /
        (econ.pool_fraction_tvl * protocol.tvl_usd)
      : 0;
  const net = expected - cost;
  return {
    expected_usd: round2(expected),
    gas_usd: round2(gas),
    opportunity_usd: round2(opportunity),
    cost_usd: round2(cost),
    net_usd: round2(net),
    verdict: net >= econ.farm_threshold_usd ? 'FARM' : net >= 0 ? 'THIN' : 'SKIP',
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories the watchlist rule leaves out: exchanges and wrapped/staked/bridged products. */
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** Exchange names a protocol name must not start with (the watchlist's own rule). */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and surviving the watchlist's own
 * filter — no excluded category, no version marker, no whole word wrapped/staked/staking in the
 * name, and no exchange prefix. Applied to the watchlist AND to every early row alike.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) return false;
  return true;
}

/**
 * Display-only caveats. These NEVER change a score — every row is scored by the same formula.
 * They flag the three watchlist rows where "no token recorded" needs a human reading: a
 * stablecoin issuer (its asset is the token-like product), a subnet of a network whose token
 * already trades, and a payment network rather than a DeFi protocol.
 */
const NOTES: Record<string, string> = {
  usdd: 'Caveat: USDD is itself a stablecoin — a launch here would be a governance token on top of the stable asset, not a first token.',
  'bittensor-dtao': 'Caveat: dTAO is a subnet of Bittensor, whose TAO token already trades — this row tracks the subnet, not a standalone launch.',
  'lightning-network': 'Caveat: Lightning is a Bitcoin payment network, not a DeFi protocol — a token launch is unlikely by design.',
};

export function noteFor(slug: string): string | null {
  return NOTES[slug] ?? null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The three traded comps nearest one board row: same category first, then closest by size. */
export function nearestComps(
  row: SnapshotProtocol,
  comps: SnapshotProtocol[],
  n = 3,
): NearestComp[] {
  const lt = Math.log10(row.tvl_usd);
  return [...comps]
    .map((c) => ({
      c,
      sameCat: c.category !== null && c.category === row.category ? 0 : 1,
      dist: Math.abs(Math.log10(c.tvl_usd) - lt),
    }))
    .sort((a, b) => a.sameCat - b.sameCat || a.dist - b.dist || (a.c.slug < b.c.slug ? -1 : 1))
    .slice(0, n)
    .map(({ c }) => ({
      slug: c.slug,
      name: c.name,
      category: c.category,
      tvl_usd: c.tvl_usd,
      mcap_usd: c.mcap_usd!,
      ratio: round4(c.mcap_usd! / c.tvl_usd),
    }));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(
  snapshot: Snapshot,
  curve: SizeCurve,
  calibration: { global: number; byCategory: Map<string, number>; counts: Map<string, number> },
  oddsFor: (age: number | null) => number,
  model: ModelConstants = MODEL,
): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names. A watchlist row is ranked even if the
  // filter below would leave it out — the gate's coverage is never gambled.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every pre-token protocol below the watchlist floor that survives the
  // watchlist's own filter. All of them, not just the top 160 by TVL.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const comps = curveComps(snapshot.protocols);
  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const v = impliedValue(p, snapshot.as_of, curve, calibration, oddsFor(age), model);
    return { p, v, age, nearest: nearestComps(p, comps) };
  });
  scored.sort(
    (a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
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
    watchlist: snapshot.watchlist.includes(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.v.implied,
    model: {
      curve_multiple: round4(s.v.curveMultiple),
      peer_multiple: round4(s.v.peerMultiple),
      peer_source: s.v.peerSource,
      peer_n: s.v.peerN,
      full_value_usd: s.v.fullValue,
      category_factor: round4(s.v.categoryFactor),
      band_lo_usd: s.v.bandLo,
      band_hi_usd: s.v.bandHi,
      band_sigma: round4(s.v.bandSigma),
      odds: round4(oddsFor(s.age)),
      expected_usd: s.v.econ.expected_usd,
      cost_usd: s.v.econ.cost_usd,
      net_usd: s.v.econ.net_usd,
      verdict: s.v.econ.verdict,
      capped: s.v.capped,
    },
    nearest: s.nearest,
    note: noteFor(s.p.slug),
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/**
 * The ledger: every one of the snapshot's 758 protocols in exactly one lane, so a reader can
 * see where every protocol went. `balanced` is false when the lanes do not add up — the page
 * then hides the ledger instead of showing a wrong one.
 */
export function buildLedger(snapshot: Snapshot, boardSlugs: Set<string>): { lanes: LedgerLane[]; total: number; balanced: boolean } {
  const counts = new Map<string, number>();
  const bump = (key: string): void => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) bump('ranked');
    else if (!isPreToken(p) && p.category === 'CEX') bump('cex');
    else if (!isPreToken(p)) bump('traded');
    else if (
      p.category === 'Bridge' ||
      p.category === 'Canonical Bridge' ||
      p.category === 'Liquid Staking' ||
      p.category === 'Liquid Restaking' ||
      p.category === 'Restaked BTC'
    )
      bump('bridge_ls');
    else if (/\b(wrapped|staked|staking)\b/i.test(p.name)) bump('wrapped_staked');
    else if (VERSIONED.test(p.name)) bump('versioned');
    else if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) bump('exchange_name');
    else if (p.tvl_usd >= snapshot.floor_usd) bump('above_floor');
    else if (p.category === 'CEX') bump('pretoken_cex');
    else bump('other');
  }
  const labels: Record<string, string> = {
    ranked: 'ranked on this board',
    traded: 'already trading (non-CEX)',
    cex: 'centralised exchanges with a token',
    bridge_ls: 'bridge / liquid staking / restaking',
    wrapped_staked: 'wrapped or staked products',
    versioned: 'versioned releases (v2, V3…)',
    exchange_name: 'exchange-named products',
    above_floor: 'above the floor, not watchlisted',
    pretoken_cex: 'pre-token exchanges',
    other: 'other pre-token',
  };
  const order = ['ranked', 'traded', 'cex', 'bridge_ls', 'wrapped_staked', 'versioned', 'exchange_name', 'above_floor', 'pretoken_cex', 'other'];
  const lanes: LedgerLane[] = order
    .filter((key) => (counts.get(key) ?? 0) > 0)
    .map((key) => ({ key, label: labels[key]!, count: counts.get(key)! }));
  const total = [...counts.values()].reduce((s, v) => s + v, 0);
  return { lanes, total, balanced: total === snapshot.protocols.length };
}

/** The live-token protocols, by market cap, for the dashboard's "already trading" view. */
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
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** Spearman's rank correlation, with average ranks for ties. */
export function spearman(xs: number[], ys: number[]): number {
  const ranks = (v: number[]): number[] => {
    const order = v.map((_, i) => i).sort((a, b) => v[a]! - v[b]!);
    const r = new Array<number>(v.length).fill(0);
    let i = 0;
    while (i < v.length) {
      let j = i;
      while (j + 1 < v.length && v[order[j + 1]!] === v[order[i]!]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[order[k]!] = avg;
      i = j + 1;
    }
    return r;
  };
  const rx = ranks(xs);
  const ry = ranks(ys);
  const n = xs.length;
  const mx = rx.reduce((s, v) => s + v, 0) / n;
  const my = ry.reduce((s, v) => s + v, 0) / n;
  const num = rx.reduce((s, v, i) => s + (v - mx) * (ry[i]! - my), 0);
  const den = Math.sqrt(
    rx.reduce((s, v) => s + (v - mx) ** 2, 0) * ry.reduce((s, v) => s + (v - my) ** 2, 0),
  );
  return den === 0 ? 0 : num / den;
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  const verdictRank = row.model.verdict === 'FARM' ? 3 : row.model.verdict === 'THIN' ? 2 : 1;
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
    implied_value_usd: row.implied_value_usd,
    watchlist: row.watchlist,
    curve_multiple: row.model.curve_multiple,
    peer_multiple: row.model.peer_multiple,
    peer_source: row.model.peer_source,
    peer_n: row.model.peer_n,
    full_value_usd: row.model.full_value_usd,
    category_factor: row.model.category_factor,
    band_lo_usd: row.model.band_lo_usd,
    band_hi_usd: row.model.band_hi_usd,
    band_sigma: row.model.band_sigma,
    odds: row.model.odds,
    expected_usd: row.model.expected_usd,
    cost_usd: row.model.cost_usd,
    net_usd: row.model.net_usd,
    verdict: row.model.verdict,
    verdict_rank: verdictRank,
    nearest: row.nearest,
    note: row.note,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData } {
  const calibration = calibrate(snapshot.protocols, model.min_comps_per_category);
  const curve = fitCurve(snapshot.protocols, snapshot.as_of, model);
  const validation = validateCurve(snapshot.protocols, snapshot.as_of, model);
  const odds = launchOdds(snapshot.protocols, snapshot.as_of);
  const board = buildBoard(snapshot, curve, calibration, odds.oddsFor, model);
  const live = liveRows(snapshot);
  const comps = curveComps(snapshot.protocols).map((p) => ({
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd!,
  }));
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const categoryMultiples: Record<string, number> = {};
  for (const [category, value] of [...calibration.byCategory.entries()].sort()) {
    categoryMultiples[category] = round4(value);
  }
  const econSummary = {
    farm: board.filter((r) => r.model.verdict === 'FARM').length,
    thin: board.filter((r) => r.model.verdict === 'THIN').length,
    skip: board.filter((r) => r.model.verdict === 'SKIP').length,
  };
  const ledger = buildLedger(snapshot, new Set(board.map((r) => r.slug)));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    econ: ECON,
    model_version: MODEL_VERSION,
    protocol_count: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    comp_count: snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length,
    curve_comp_count: curve.n_comps,
    global_multiple: round4(calibration.global),
    category_multiples: categoryMultiples,
    curve: {
      ...curve,
      intercept: round4(curve.intercept),
      slope_tvl: round4(curve.slope_tvl),
      sigma: round4(curve.sigma),
      r2: round4(curve.r2),
      offsets: Object.fromEntries(Object.entries(curve.offsets).map(([k, v]) => [k, round4(v)])),
      offset_n: curve.offset_n,
      offset_sigma: Object.fromEntries(Object.entries(curve.offset_sigma).map(([k, v]) => [k, round4(v)])),
    },
    validation: {
      loo_rmsle: round4(validation.loo_rmsle),
      loo_flat_rmsle: round4(validation.loo_flat_rmsle),
      loo_base_rmsle: round4(validation.loo_base_rmsle),
      loo_n: validation.loo_n,
      walk_forward: validation.walk_forward.map((w) => ({
        ...w,
        rmsle: round4(w.rmsle),
        flat_rmsle: round4(w.flat_rmsle),
      })),
      loo_live: {
        n: validation.loo_live.n,
        rmsle: round4(validation.loo_live.rmsle),
        flat_rmsle: round4(validation.loo_live.flat_rmsle),
        base_rmsle: round4(validation.loo_live.base_rmsle),
        sigma: round4(validation.loo_live.sigma),
      },
      worst_young: {
        slug: validation.worst_young.slug,
        ratio: round4(validation.worst_young.ratio),
        age_days: validation.worst_young.age_days,
      },
      worst_dead: {
        slug: validation.worst_dead.slug,
        ratio: round4(validation.worst_dead.ratio),
      },
    },
    odds_table: odds.table.map((b) => ({ ...b, rate: round4(b.rate), pooled_rate: round4(b.pooled_rate) })),
    odds_overall: round4(odds.overall),
    odds_cv_logloss: round4(odds.cv_logloss),
    econ_summary: econSummary,
    ledger,
    spearman_tvl: round4(spearman(board.map((r) => r.tvl_usd), board.map((r) => r.implied_value_usd))),
    comps,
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
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot.json is not a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot.json has no as_of date');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    }
    const p = v as Record<string, unknown>;
    if (
      typeof p.slug !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.tvl_usd !== 'number' ||
      !Number.isFinite(p.tvl_usd)
    ) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains)
        ? p.chains.filter((c): c is string => typeof c === 'string')
        : [],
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
  if (missing.length > 0) {
    return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} outranks row ${i} on implied value`;
    }
  }
  if (
    board.length >= 2 &&
    board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd
  ) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value over the $100T gate cap`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
