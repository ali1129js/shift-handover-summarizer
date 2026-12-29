import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseShiftCsv, splitCsv } from "../src/lib/csv";
import { readUploadedFile } from "../src/lib/load";
import { CSV_HEADER, MAX_FILE_BYTES } from "../src/lib/schema";

const sample = (name: string) =>
  readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8");

const HEADER = CSV_HEADER;
const interval = (minute: number, time: string, oee: string, shift = "Früh", date = "19.11.2026") =>
  ["intervall", date, shift, String(minute), time, oee, "", "", "", "", ""].join(",");
const stop = (station: string, reason: string, start: string, duration: string) =>
  ["stillstand", "19.11.2026", "Früh", "", "", "", station, "", reason, start, duration].join(",");
const status = (station: string, oee: string, state: string) =>
  ["anlagenstatus", "19.11.2026", "Früh", "", "", oee, station, state, "", "", ""].join(",");

const valid =
  [
    HEADER,
    interval(375, "06:15", "80.1"),
    stop("Kartonierer", "Materialmangel", "07:16", "10.5"),
    status("Kartonierer", "76.1", "Läuft"),
  ].join("\n") + "\n";

function problemsOf(text: string) {
  const result = parseShiftCsv(text);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.problems;
}

describe("samples", () => {
  it.each([
    ["normal-shift.csv", "Früh"],
    ["many-stops-shift.csv", "Spät"],
    ["night-shift.csv", "Nacht"],
  ])("%s matches the exporter format and parses", (name, shift) => {
    const text = sample(name);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.replace(/^\uFEFF/, "").split("\n")[0]).toBe(HEADER);
    const result = parseShiftCsv(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.schicht).toBe(shift);
    expect(result.data.datum).toBe("19.11.2026");
    expect(result.data.intervals.length).toBeGreaterThan(0);
    expect(result.data.stops).toHaveLength(9);
    expect(result.data.stations).toHaveLength(3);
  });

  it("reads the night shift minutes past midnight", () => {
    const result = parseShiftCsv(sample("night-shift.csv"));
    if (!result.ok) throw new Error("night sample rejected");
    const midnight = result.data.intervals.find((row) => row.uhrzeit === "00:00");
    expect(midnight?.minute).toBe(1440);
    expect(result.data.intervals.at(-1)?.minute).toBe(1785);
  });
});

describe("parser", () => {
  it("accepts a file with or without a BOM and with CRLF line endings", () => {
    expect(parseShiftCsv(valid).ok).toBe(true);
    expect(parseShiftCsv("\uFEFF" + valid).ok).toBe(true);
    expect(parseShiftCsv(valid.replaceAll("\n", "\r\n")).ok).toBe(true);
  });

  it("reads quoted fields, including commas and doubled quotes", () => {
    const text = [
      HEADER,
      interval(375, "06:15", "80"),
      stop('"Kartonierer, Linie 3"', '"Störung ""kurz"""', "07:16", "10.5"),
    ].join("\n");
    const result = parseShiftCsv(text);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.stops[0]).toMatchObject({
        station: "Kartonierer, Linie 3",
        grund: 'Störung "kurz"',
      });
    }
    expect(splitCsv('a,"b\nc",d').records[0]?.fields).toEqual(["a", "b\nc", "d"]);
  });

  it("rejects an empty file and a file with only the header", () => {
    expect(problemsOf("")).toEqual([{ line: null, message: "Die Datei ist leer." }]);
    expect(problemsOf("\uFEFF\n\n")[0]?.message).toBe("Die Datei ist leer.");
    expect(problemsOf(HEADER + "\n")[0]?.message).toContain("nur die Kopfzeile");
  });

  it("rejects a wrong header and names its line", () => {
    expect(problemsOf("typ,datum\n" + interval(375, "06:15", "80"))).toEqual([
      { line: 1, message: "Die Kopfzeile passt nicht. Erwartet wird: " + HEADER },
    ]);
    expect(
      problemsOf(HEADER.replace("dauer_min", "dauer") + "\n" + interval(375, "06:15", "80"))[0]
        ?.line,
    ).toBe(1);
  });

  it("rejects unknown row types", () => {
    const text = valid + "pause,19.11.2026,Früh,,,,,,,,\n";
    expect(problemsOf(text)).toEqual([
      {
        line: 5,
        message:
          'Unbekannter Zeilentyp "pause". Erlaubt sind intervall, stillstand und anlagenstatus.',
      },
    ]);
  });

  it("rejects invalid numbers", () => {
    expect(problemsOf([HEADER, interval(375, "06:15", "achtzig")].join("\n"))[0]).toMatchObject({
      line: 2,
    });
    expect(problemsOf([HEADER, interval(375, "06:15", "120")].join("\n"))[0]?.message).toContain(
      "oee_prozent",
    );
    expect(
      problemsOf(
        [
          HEADER,
          interval(375, "06:15", "80"),
          stop("Kartonierer", "Reinigung", "07:16", "-3"),
        ].join("\n"),
      )[0],
    ).toMatchObject({ line: 3 });
    expect(
      problemsOf([HEADER, "intervall,19.11.2026,Früh,x,06:15,80,,,,,"].join("\n"))[0]?.message,
    ).toContain("minute");
  });

  it("rejects mixed dates and mixed shifts", () => {
    const dates = [
      HEADER,
      interval(375, "06:15", "80"),
      interval(390, "06:30", "81", "Früh", "20.11.2026"),
    ].join("\n");
    expect(problemsOf(dates)[0]).toEqual({
      line: 3,
      message: 'Gemischte Daten: "20.11.2026" statt "19.11.2026".',
    });
    const shifts = [
      HEADER,
      interval(375, "06:15", "80"),
      interval(390, "06:30", "81", "Spät"),
    ].join("\n");
    expect(problemsOf(shifts)[0]).toEqual({
      line: 3,
      message: 'Gemischte Schichten: "Spät" statt "Früh".',
    });
  });

  it("rejects rows with the wrong number of columns and unclosed quotes", () => {
    expect(problemsOf(HEADER + "\nintervall,19.11.2026,Früh")[0]?.message).toContain("Spalten");
    expect(
      problemsOf(HEADER + "\n" + stop('"Kartonierer', "Reinigung", "07:16", "3"))[0]?.message,
    ).toContain("Anführungszeichen");
  });

  it("rejects uploads over 2 MB before reading them", async () => {
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "big.csv", { type: "text/csv" });
    const outcome = await readUploadedFile(big);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.problems[0]?.message).toContain("größer als 2 MB");
    const ok = await readUploadedFile(new File([valid], "ok.csv", { type: "text/csv" }));
    expect(ok.ok).toBe(true);
  });
});
