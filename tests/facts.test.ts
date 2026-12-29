import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseShiftCsv } from "../src/lib/csv";
import {
  computeShiftFacts,
  DEFAULT_TARGET_PERCENT,
  groupReasons,
  parseTarget,
} from "../src/lib/facts";
import { CSV_HEADER, type ShiftCsv } from "../src/lib/schema";

function load(text: string): ShiftCsv {
  const result = parseShiftCsv(text);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.data;
}

const sample = (name: string) =>
  load(readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8"));

const interval = (minute: number, time: string, oee: string) =>
  "intervall,19.11.2026,Früh," + minute + "," + time + "," + oee + ",,,,,";
const stop = (station: string, reason: string, start: string, duration: string) =>
  "stillstand,19.11.2026,Früh,,,," + station + ",," + reason + "," + start + "," + duration;
const status = (station: string, oee: string, state: string) =>
  "anlagenstatus,19.11.2026,Früh,,," + oee + "," + station + "," + state + ",,,";

describe("shift facts (HND-02)", () => {
  it("uses the last interval row as the cumulative shift OEE, not the average", () => {
    const data = sample("normal-shift.csv");
    const facts = computeShiftFacts(data);
    const last = data.intervals.at(-1);
    const average =
      data.intervals.reduce((sum, row) => sum + row.oeeProzent, 0) / data.intervals.length;
    expect(facts.shiftOee).toBe(last?.oeeProzent ?? -1);
    expect(facts.shiftOee ?? -1).not.toBeCloseTo(average, 1);
    expect(DEFAULT_TARGET_PERCENT).toBe(80);
    expect(facts.targetPercent).toBe(80);
    expect(facts.meetsTarget).toBe(false);
    expect(facts.targetDiff).toBeCloseTo((last?.oeeProzent ?? 0) - 80, 5);
    const lowest = Math.min(...data.intervals.map((row) => row.oeeProzent));
    expect(facts.lowestInterval?.oeeProzent).toBe(lowest);
  });

  it("compares with a changed target between 1 and 100", () => {
    const data = load(
      [CSV_HEADER, interval(375, "06:15", "70"), interval(390, "06:30", "85")].join("\n"),
    );
    expect(computeShiftFacts(data, 85)).toMatchObject({ meetsTarget: true, targetDiff: 0 });
    expect(computeShiftFacts(data, 90)).toMatchObject({ meetsTarget: false, targetDiff: -5 });
    expect(computeShiftFacts(data, 50)).toMatchObject({ meetsTarget: true, targetDiff: 35 });
    expect(parseTarget("75,5")).toBe(75.5);
    expect(parseTarget("1")).toBe(1);
    expect(parseTarget("100")).toBe(100);
    for (const bad of ["0", "101", "", "abc", "-5"]) expect(parseTarget(bad)).toBeNull();
    // An invalid target falls back to the default.
    expect(computeShiftFacts(data, 0).targetPercent).toBe(80);
  });

  it("groups stops by reason with count and total minutes", () => {
    const data = sample("many-stops-shift.csv");
    const groups = computeShiftFacts(data).reasons;
    expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(data.stops.length);
    const total = Math.round(data.stops.reduce((sum, s) => sum + s.dauerMin, 0) * 10) / 10;
    expect(Math.round(groups.reduce((sum, g) => sum + g.totalMin, 0) * 10) / 10).toBe(total);
    for (let i = 1; i < groups.length; i += 1) {
      expect(groups[i - 1]?.totalMin).toBeGreaterThanOrEqual(groups[i]?.totalMin ?? 0);
    }
    const manual = groupReasons(
      load(
        [
          CSV_HEADER,
          stop("Kartonierer", "Materialmangel", "07:00", "10"),
          stop("Kartonierer", "Materialmangel", "09:00", "5.5"),
          stop("Blistermaschine", "Reinigung", "08:00", "20"),
        ].join("\n"),
      ).stops,
    );
    expect(manual).toEqual([
      { grund: "Reinigung", count: 1, totalMin: 20 },
      { grund: "Materialmangel", count: 2, totalMin: 15.5 },
    ]);
  });

  it("sums overlapping stops across stations and lists the longest stops", () => {
    const data = load(
      [
        CSV_HEADER,
        interval(375, "06:15", "80"),
        stop("Kartonierer", "Materialmangel", "07:00", "30"),
        stop("Blistermaschine", "Reinigung", "07:10", "25"),
        stop("Serialisierung", "Formatwechsel", "07:20", "5"),
        stop("Kartonierer", "Reinigung", "10:00", "12"),
      ].join("\n"),
    );
    const facts = computeShiftFacts(data);
    expect(facts.stopCount).toBe(4);
    expect(facts.stopMinutesSum).toBe(72);
    expect(facts.longestStops.map((s) => s.dauerMin)).toEqual([30, 25, 12]);
  });

  it("lists stations with status Steht or Warnung", () => {
    const data = load(
      [
        CSV_HEADER,
        interval(375, "06:15", "80"),
        status("Blistermaschine", "89", "Läuft"),
        status("Kartonierer", "70", "Warnung"),
        status("Serialisierung", "60", "Steht"),
      ].join("\n"),
    );
    expect(computeShiftFacts(data).flaggedStations).toEqual([
      { station: "Kartonierer", status: "Warnung", oeeProzent: 70 },
      { station: "Serialisierung", status: "Steht", oeeProzent: 60 },
    ]);
    expect(
      computeShiftFacts(sample("night-shift.csv")).flaggedStations.map((s) => s.status),
    ).toContain("Steht");
  });

  it("reports that no OEE is available when the file has no interval rows", () => {
    const data = load(
      [
        CSV_HEADER,
        stop("Kartonierer", "Reinigung", "06:05", "4"),
        status("Kartonierer", "0", "Steht"),
      ].join("\n"),
    );
    const facts = computeShiftFacts(data);
    expect(facts.shiftOee).toBeNull();
    expect(facts.meetsTarget).toBeNull();
    expect(facts.targetDiff).toBeNull();
    expect(facts.lowestInterval).toBeNull();
    expect(facts.stopCount).toBe(1);
  });
});
