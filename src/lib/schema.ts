import { z } from "zod";

/** Exactly the header written by the OEE dashboard CSV export. */
export const CSV_HEADER =
  "typ,datum,schicht,minute,uhrzeit,oee_prozent,station,status,grund,start_uhrzeit,dauer_min";
export const CSV_COLUMNS = CSV_HEADER.split(",");

export const ROW_TYPES = ["intervall", "stillstand", "anlagenstatus"] as const;
export type RowType = (typeof ROW_TYPES)[number];

export const SHIFT_NAMES = ["Früh", "Spät", "Nacht"] as const;
export const STATION_STATUSES = ["Läuft", "Warnung", "Steht"] as const;
export type StationStatus = (typeof STATION_STATUSES)[number];

/** Uploads larger than this are rejected before reading. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

export interface IntervalRow {
  typ: "intervall";
  line: number;
  minute: number;
  uhrzeit: string;
  oeeProzent: number;
}

export interface StopRow {
  typ: "stillstand";
  line: number;
  station: string;
  grund: string;
  startUhrzeit: string;
  dauerMin: number;
}

export interface StationRow {
  typ: "anlagenstatus";
  line: number;
  station: string;
  status: StationStatus;
  oeeProzent: number;
}

export interface ShiftCsv {
  datum: string;
  schicht: string;
  intervals: IntervalRow[];
  stops: StopRow[];
  stations: StationRow[];
  rowCount: number;
}

export interface CsvProblem {
  /** 1-based line in the file, or null when the problem is the file as a whole. */
  line: number | null;
  message: string;
}

export type ParseResult = { ok: true; data: ShiftCsv } | { ok: false; problems: CsvProblem[] };

const numberText = /^-?\d+(?:\.\d+)?$/;

export const PercentSchema = z
  .string()
  .regex(numberText)
  .transform(Number)
  .refine((n) => n >= 0 && n <= 100);
