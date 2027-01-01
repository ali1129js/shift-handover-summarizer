import { useId } from "react";
import {
  computeShiftFacts,
  DEFAULT_TARGET_PERCENT,
  MAX_TARGET_PERCENT,
  MIN_TARGET_PERCENT,
  parseTarget,
} from "../lib/facts";
import type { ShiftCsv } from "../lib/schema";

const pct = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %";
const min = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " min";

export function ShiftFacts({
  data,
  targetText,
  onTargetChange,
  locked = false,
}: {
  data: ShiftCsv;
  targetText: string;
  onTargetChange: (value: string) => void;
  locked?: boolean;
}) {
  const uid = useId();
  const parsed = parseTarget(targetText);
  const facts = computeShiftFacts(data, parsed ?? DEFAULT_TARGET_PERCENT);

  return (
    <section className="card" aria-labelledby={uid + "title"}>
      <h2 id={uid + "title"}>Schichtkennzahlen</h2>
      <div className="field target-field">
        <label htmlFor={uid + "target"}>
          OEE-Ziel für diese Schicht ({MIN_TARGET_PERCENT} bis {MAX_TARGET_PERCENT} %)
        </label>
        <input
          id={uid + "target"}
          inputMode="decimal"
          value={targetText}
          readOnly={locked}
          aria-invalid={parsed === null ? true : undefined}
          aria-describedby={parsed === null ? uid + "target-error" : undefined}
          onChange={(e) => onTargetChange(e.target.value)}
        />
        {locked ? (
          <p className="muted">Das Ziel der freigegebenen Übergabe ist festgelegt.</p>
        ) : null}
        {parsed === null ? (
          <p className="error-text" id={uid + "target-error"} role="alert">
            Bitte ein Ziel von {MIN_TARGET_PERCENT} bis {MAX_TARGET_PERCENT} eingeben. Bis dahin
            gilt {DEFAULT_TARGET_PERCENT} %.
          </p>
        ) : null}
      </div>

      <div className="table-wrap">
        <table className="facts">
          <caption>
            Kennzahlen {facts.schicht}schicht, {facts.datum}
          </caption>
          <tbody>
            <tr>
              <th scope="row">
                OEE der Schicht (letzter Intervallwert, kumuliert seit Schichtbeginn)
              </th>
              <td>
                {facts.shiftOee === null
                  ? "Noch keine OEE verfügbar: Die Datei wurde vor dem ersten abgeschlossenen Intervall exportiert."
                  : pct(facts.shiftOee)}
              </td>
            </tr>
            <tr>
              <th scope="row">Ziel</th>
              <td>{pct(facts.targetPercent)}</td>
            </tr>
            <tr>
              <th scope="row">Abstand zum Ziel</th>
              <td>
                {facts.targetDiff === null
                  ? "Nicht verfügbar"
                  : (facts.targetDiff > 0 ? "+" : "") +
                    pct(facts.targetDiff) +
                    (facts.meetsTarget ? " (Ziel erreicht)" : " (unter dem Ziel)")}
              </td>
            </tr>
            <tr>
              <th scope="row">Niedrigster Intervallwert</th>
              <td>
                {facts.lowestInterval
                  ? pct(facts.lowestInterval.oeeProzent) + " um " + facts.lowestInterval.uhrzeit
                  : "Nicht verfügbar"}
              </td>
            </tr>
            <tr>
              <th scope="row">Stillstände</th>
              <td>{facts.stopCount}</td>
            </tr>
            <tr>
              <th scope="row">Stillstandsminuten (Summe über alle Stationen)</th>
              <td>
                {min(facts.stopMinutesSum)}
                <span className="muted block">
                  Summe über die Stationen: Gleichzeitige Stillstände verschiedener Stationen zählen
                  einzeln und sind nicht dasselbe wie der Stillstand der Linie.
                </span>
              </td>
            </tr>
            <tr>
              <th scope="row">Stationen mit Status Steht oder Warnung</th>
              <td>
                {facts.flaggedStations.length === 0
                  ? "Keine"
                  : facts.flaggedStations
                      .map((s) => s.station + ": " + s.status + " (" + pct(s.oeeProzent) + ")")
                      .join(", ")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="table-wrap">
        <table>
          <caption>Stillstände nach Grund</caption>
          <thead>
            <tr>
              <th scope="col">Grund</th>
              <th scope="col">Anzahl</th>
              <th scope="col">Minuten (Summe über Stationen)</th>
            </tr>
          </thead>
          <tbody>
            {facts.reasons.length === 0 ? (
              <tr>
                <td colSpan={3}>Keine Stillstände</td>
              </tr>
            ) : (
              facts.reasons.map((r) => (
                <tr key={r.grund}>
                  <th scope="row">{r.grund}</th>
                  <td>{r.count}</td>
                  <td>{min(r.totalMin)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-wrap">
        <table>
          <caption>Längste Stillstände</caption>
          <thead>
            <tr>
              <th scope="col">Station</th>
              <th scope="col">Grund</th>
              <th scope="col">Start</th>
              <th scope="col">Dauer</th>
            </tr>
          </thead>
          <tbody>
            {facts.longestStops.length === 0 ? (
              <tr>
                <td colSpan={4}>Keine Stillstände</td>
              </tr>
            ) : (
              facts.longestStops.map((s) => (
                <tr key={s.line}>
                  <td>{s.station}</td>
                  <td>{s.grund}</td>
                  <td>{s.startUhrzeit}</td>
                  <td>{min(s.dauerMin)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
