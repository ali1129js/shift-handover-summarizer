import { parseShiftCsv } from "./csv";
import { MAX_FILE_BYTES, type CsvProblem, type ShiftCsv } from "./schema";

export interface LoadedShift {
  name: string;
  data: ShiftCsv;
  /** HND-05: the checked CSV text, saved so a reload can restore the shift facts. */
  text?: string;
}

export type LoadOutcome = { ok: true; loaded: LoadedShift } | { ok: false; problems: CsvProblem[] };

export function parseNamed(name: string, text: string): LoadOutcome {
  const result = parseShiftCsv(text);
  return result.ok ? { ok: true, loaded: { name, data: result.data, text } } : result;
}

export async function readUploadedFile(file: File): Promise<LoadOutcome> {
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      problems: [
        {
          line: null,
          message:
            "Die Datei ist größer als 2 MB (" + (file.size / 1024 / 1024).toFixed(1) + " MB).",
        },
      ],
    };
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return {
      ok: false,
      problems: [{ line: null, message: "Die Datei konnte nicht gelesen werden." }],
    };
  }
  return parseNamed(file.name, text);
}

export const SAMPLES = [
  { file: "normal-shift.csv", label: "Normale Schicht (Früh)" },
  { file: "many-stops-shift.csv", label: "Schicht mit vielen Stillständen (Spät)" },
  { file: "night-shift.csv", label: "Nachtschicht" },
] as const;

export async function readSample(file: string): Promise<LoadOutcome> {
  try {
    const response = await fetch(import.meta.env.BASE_URL + "samples/" + file);
    if (!response.ok) throw new Error(String(response.status));
    return parseNamed(file, await response.text());
  } catch {
    return {
      ok: false,
      problems: [{ line: null, message: "Das Beispiel konnte nicht geladen werden." }],
    };
  }
}
