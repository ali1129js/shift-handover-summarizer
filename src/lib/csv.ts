import {
  CSV_COLUMNS,
  CSV_HEADER,
  ROW_TYPES,
  SHIFT_NAMES,
  STATION_STATUSES,
  type CsvProblem,
  type IntervalRow,
  type ParseResult,
  type StationRow,
  type StationStatus,
  type StopRow,
} from "./schema";

interface Record_ {
  line: number;
  fields: string[];
}

/** Splits CSV text into records. Handles quoted fields, doubled quotes, CRLF and a leading BOM. */
export function splitCsv(input: string): { records: Record_[]; unterminated: number | null } {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records: Record_[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  let quotedStart = 1;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i] ?? "";
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === "\n") line += 1;
        field += c;
      }
      continue;
    }
    if (c === '"' && field === "") {
      inQuotes = true;
      quotedStart = line;
    } else if (c === ",") {
      fields.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      fields.push(field);
      records.push({ line: recordLine, fields });
      fields = [];
      field = "";
      line += 1;
      recordLine = line;
    } else {
      field += c;
    }
  }
  if (inQuotes) return { records, unterminated: quotedStart };
  if (field !== "" || fields.length > 0) {
    fields.push(field);
    records.push({ line: recordLine, fields });
  }
  return { records, unterminated: null };
}

const isBlank = (r: Record_) => r.fields.every((f) => f.trim() === "");
const NUMBER = /^\d+(?:\.\d+)?$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^(\d{2})\.(\d{2})\.(\d{4})$/;

function validDate(value: string): boolean {
  const m = DATE.exec(value);
  if (!m) return false;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Parses and checks an OEE dashboard shift CSV. Every problem names its line. */
export function parseShiftCsv(input: string): ParseResult {
  const problems: CsvProblem[] = [];
  const { records, unterminated } = splitCsv(input);
  if (unterminated !== null) {
    return {
      ok: false,
      problems: [
        { line: unterminated, message: "Ein Feld in Anführungszeichen wird nicht geschlossen." },
      ],
    };
  }
  const rows = records.filter((r) => !isBlank(r));
  const header = rows[0];
  if (!header) {
    return { ok: false, problems: [{ line: null, message: "Die Datei ist leer." }] };
  }
  const headerText = header.fields.map((f) => f.trim()).join(",");
  if (headerText !== CSV_HEADER) {
    return {
      ok: false,
      problems: [
        {
          line: header.line,
          message: "Die Kopfzeile passt nicht. Erwartet wird: " + CSV_HEADER,
        },
      ],
    };
  }
  const data = rows.slice(1);
  if (data.length === 0) {
    return {
      ok: false,
      problems: [{ line: null, message: "Die Datei enthält nur die Kopfzeile und keine Daten." }],
    };
  }

  const intervals: IntervalRow[] = [];
  const stops: StopRow[] = [];
  const stations: StationRow[] = [];
  let datum: string | null = null;
  let schicht: string | null = null;

  for (const row of data) {
    const line = row.line;
    const fail = (message: string) => problems.push({ line, message });
    if (row.fields.length !== CSV_COLUMNS.length) {
      fail("Die Zeile hat " + row.fields.length + " Spalten statt " + CSV_COLUMNS.length + ".");
      continue;
    }
    const [typ, date, shift, minute, uhrzeit, oee, station, status, grund, start, dauer] =
      row.fields.map((f) => f.trim()) as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
    if (!(ROW_TYPES as readonly string[]).includes(typ)) {
      fail(
        'Unbekannter Zeilentyp "' +
          typ +
          '". Erlaubt sind intervall, stillstand und anlagenstatus.',
      );
      continue;
    }
    if (!validDate(date)) {
      fail('Ungültiges Datum "' + date + '". Erwartet wird TT.MM.JJJJ.');
    } else if (datum === null) {
      datum = date;
    } else if (datum !== date) {
      fail('Gemischte Daten: "' + date + '" statt "' + datum + '".');
    }
    if (!(SHIFT_NAMES as readonly string[]).includes(shift)) {
      fail('Unbekannte Schicht "' + shift + '". Erlaubt sind Früh, Spät und Nacht.');
    } else if (schicht === null) {
      schicht = shift;
    } else if (schicht !== shift) {
      fail('Gemischte Schichten: "' + shift + '" statt "' + schicht + '".');
    }

    const percent = (value: string, name: string): number | null => {
      if (!NUMBER.test(value) || Number(value) > 100) {
        fail(
          "Ungültige Zahl in " + name + ': "' + value + '". Erwartet wird ein Wert von 0 bis 100.',
        );
        return null;
      }
      return Number(value);
    };

    if (typ === "intervall") {
      let ok = true;
      if (!/^\d+$/.test(minute)) {
        fail('Ungültige Zahl in minute: "' + minute + '".');
        ok = false;
      }
      if (!TIME.test(uhrzeit)) {
        fail('Ungültige Uhrzeit "' + uhrzeit + '". Erwartet wird HH:MM.');
        ok = false;
      }
      const value = percent(oee, "oee_prozent");
      if (ok && value !== null) {
        intervals.push({ typ, line, minute: Number(minute), uhrzeit, oeeProzent: value });
      }
    } else if (typ === "stillstand") {
      let ok = true;
      if (station === "") {
        fail("Bei einem Stillstand fehlt die Station.");
        ok = false;
      }
      if (grund === "") {
        fail("Bei einem Stillstand fehlt der Grund.");
        ok = false;
      }
      if (!TIME.test(start)) {
        fail('Ungültige Startzeit "' + start + '". Erwartet wird HH:MM.');
        ok = false;
      }
      if (!NUMBER.test(dauer)) {
        fail('Ungültige Zahl in dauer_min: "' + dauer + '".');
        ok = false;
      }
      if (ok) {
        stops.push({ typ, line, station, grund, startUhrzeit: start, dauerMin: Number(dauer) });
      }
    } else {
      let ok = true;
      if (station === "") {
        fail("Beim Anlagenstatus fehlt die Station.");
        ok = false;
      }
      if (!(STATION_STATUSES as readonly string[]).includes(status)) {
        fail('Unbekannter Status "' + status + '". Erlaubt sind Läuft, Warnung und Steht.');
        ok = false;
      }
      const value = percent(oee, "oee_prozent");
      if (ok && value !== null) {
        stations.push({
          typ: "anlagenstatus",
          line,
          station,
          status: status as StationStatus,
          oeeProzent: value,
        });
      }
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    data: {
      datum: datum ?? "",
      schicht: schicht ?? "",
      intervals,
      stops,
      stations,
      rowCount: data.length,
    },
  };
}
