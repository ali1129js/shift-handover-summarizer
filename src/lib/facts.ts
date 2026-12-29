import defaults from "../data/defaults.json";
import type { ShiftCsv, StationStatus, StopRow } from "./schema";

export const DEFAULT_TARGET_PERCENT: number = defaults.oeeTargetPercent;
export const MIN_TARGET_PERCENT: number = defaults.minTargetPercent;
export const MAX_TARGET_PERCENT: number = defaults.maxTargetPercent;
const LONGEST_STOPS: number = defaults.longestStops;

export interface ReasonGroup {
  grund: string;
  count: number;
  totalMin: number;
}

export interface FlaggedStation {
  station: string;
  status: StationStatus;
  oeeProzent: number;
}

export interface ShiftFacts {
  datum: string;
  schicht: string;
  /** OEE of the last interval row, cumulative since the start of the shift. null before the first interval. */
  shiftOee: number | null;
  targetPercent: number;
  /** shiftOee minus target, null when no OEE is available. */
  targetDiff: number | null;
  meetsTarget: boolean | null;
  lowestInterval: { oeeProzent: number; uhrzeit: string } | null;
  stopCount: number;
  /** Sum of stop minutes across stations. Overlapping stops at different stations are counted separately. */
  stopMinutesSum: number;
  reasons: ReasonGroup[];
  longestStops: StopRow[];
  flaggedStations: FlaggedStation[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function isValidTarget(value: number): boolean {
  return Number.isFinite(value) && value >= MIN_TARGET_PERCENT && value <= MAX_TARGET_PERCENT;
}

/** Reads a target typed with a decimal point or comma. Returns null when it is not between 1 and 100. */
export function parseTarget(input: string): number | null {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return isValidTarget(value) ? value : null;
}

export function groupReasons(stops: readonly StopRow[]): ReasonGroup[] {
  const groups = new Map<string, ReasonGroup>();
  for (const stop of stops) {
    const group = groups.get(stop.grund) ?? { grund: stop.grund, count: 0, totalMin: 0 };
    group.count += 1;
    group.totalMin += stop.dauerMin;
    groups.set(stop.grund, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, totalMin: round1(g.totalMin) }))
    .sort((a, b) => b.totalMin - a.totalMin || b.count - a.count || a.grund.localeCompare(b.grund));
}

/** Pure: the facts of one loaded shift. These facts are the only input for later handover drafts. */
export function computeShiftFacts(
  data: ShiftCsv,
  targetPercent = DEFAULT_TARGET_PERCENT,
): ShiftFacts {
  const target = isValidTarget(targetPercent) ? targetPercent : DEFAULT_TARGET_PERCENT;
  const last = data.intervals.at(-1);
  const shiftOee = last ? last.oeeProzent : null;
  let lowest: { oeeProzent: number; uhrzeit: string } | null = null;
  for (const row of data.intervals) {
    if (lowest === null || row.oeeProzent < lowest.oeeProzent) {
      lowest = { oeeProzent: row.oeeProzent, uhrzeit: row.uhrzeit };
    }
  }
  const diff = shiftOee === null ? null : round1(shiftOee - target);
  return {
    datum: data.datum,
    schicht: data.schicht,
    shiftOee,
    targetPercent: target,
    targetDiff: diff,
    meetsTarget: shiftOee === null ? null : shiftOee >= target,
    lowestInterval: lowest,
    stopCount: data.stops.length,
    stopMinutesSum: round1(data.stops.reduce((sum, s) => sum + s.dauerMin, 0)),
    reasons: groupReasons(data.stops),
    longestStops: [...data.stops]
      .sort((a, b) => b.dauerMin - a.dauerMin || a.line - b.line)
      .slice(0, LONGEST_STOPS),
    flaggedStations: data.stations
      .filter((s) => s.status === "Steht" || s.status === "Warnung")
      .map((s) => ({ station: s.station, status: s.status, oeeProzent: s.oeeProzent })),
  };
}
