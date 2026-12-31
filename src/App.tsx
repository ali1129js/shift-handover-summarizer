import { ShiftFacts } from "./components/ShiftFacts";
import { DraftView } from "./components/DraftView";
import { ReviewPanel } from "./components/ReviewPanel";
import { computeShiftFacts } from "./lib/facts";
import { createRuleDraft } from "./lib/ruleDraft";
import { parseNamed } from "./lib/load";
import { approve, hasEdits, reject, reopen, startReview, type ReviewState } from "./lib/review";
import { loadSaved, saveHandover } from "./lib/storage";
import { appendAudit, type AuditEntry } from "./lib/auditLog";
import { AuditLog } from "./components/AuditLog";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  readSample,
  readUploadedFile,
  SAMPLES,
  type LoadedShift,
  type LoadOutcome,
} from "./lib/load";
import type { CsvProblem } from "./lib/schema";

type Scheme = "light" | "dark";
const SCHEME_KEY = "shift-handover.scheme";

function initialScheme(): Scheme {
  return document.documentElement.dataset.scheme === "dark" ? "dark" : "light";
}

export function App() {
  const [scheme, setScheme] = useState<Scheme>(initialScheme);
  const [loadedState, setLoaded] = useState<LoadedShift | null>(null);
  const [problems, setProblems] = useState<CsvProblem[]>([]);
  const [rejectedName, setRejectedName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [restored] = useState(loadSaved);
  const [review, setReview] = useState<ReviewState | null>(restored?.review ?? null);
  const [csvText, setCsvText] = useState(restored?.csvText ?? "");
  const [saveFailed, setSaveFailed] = useState(false);
  const [reason, setReason] = useState("");
  const [audit, setAudit] = useState<AuditEntry[]>(restored?.audit ?? []);
  const [cleared, setCleared] = useState(false);
  const [restoredShift] = useState<LoadedShift | null>(() => {
    if (!restored) return null;
    const outcome = parseNamed(restored.fileName, restored.csvText);
    return outcome.ok ? outcome.loaded : null;
  });
  const loaded = loadedState ?? (cleared ? null : restoredShift);

  useEffect(() => {
    document.documentElement.dataset.scheme = scheme;
    document.documentElement.style.colorScheme = scheme;
    try {
      localStorage.setItem(SCHEME_KEY, scheme);
    } catch {
      // Storage can be unavailable; the choice then lasts for this visit only.
    }
  }, [scheme]);

  function apply(outcome: LoadOutcome, name: string) {
    if (outcome.ok) {
      // HND-05: replacing a file with edited, not yet decided draft asks first.
      if (
        loaded &&
        review &&
        review.status === "draft" &&
        hasEdits(review) &&
        !window.confirm(
          "Der Entwurf hat ungespeicherte Änderungen. Andere Datei laden und den Entwurf verwerfen?",
        )
      ) {
        return;
      }
      setCleared(false);
      const text = outcome.loaded.text ?? "";
      const next = startReview(createRuleDraft(computeShiftFacts(outcome.loaded.data)));
      const rows = outcome.loaded.data.rowCount;
      const logged = appendAudit(
        appendAudit([], "file-loaded", "CSV, " + String(rows) + " Zeilen"),
        "draft-created",
        "Quelle: " + next.draft.source,
      );
      setReview(next);
      setCsvText(text);
      setReason("");
      setAudit(logged);
      setSaveFailed(
        !saveHandover({
          fileName: outcome.loaded.name,
          csvText: text,
          review: next,
          audit: logged,
        }),
      );
      setLoaded(outcome.loaded);
      setProblems([]);
      setRejectedName("");
    } else {
      // A rejected file never replaces a previously loaded valid one.
      setProblems(outcome.problems);
      setRejectedName(name);
    }
  }

  function updateReview(next: ReviewState) {
    const previous = review;
    setReview(next);
    let logged = audit;
    if (previous && JSON.stringify(previous.draft) !== JSON.stringify(next.draft)) {
      logged = appendAudit(logged, "edit", "Entwurf geändert", {
        before: JSON.stringify(previous.draft),
        after: JSON.stringify(next.draft),
      });
    }
    if (previous && previous.status !== next.status) {
      const event =
        next.status === "approved"
          ? "approved"
          : next.status === "rejected"
            ? "rejected"
            : "reopened";
      logged = appendAudit(
        logged,
        event,
        next.status === "rejected" ? next.rejectReason : next.status,
      );
    }
    setAudit(logged);
    if (!loaded) return;
    setSaveFailed(
      !saveHandover({
        fileName: loaded.name,
        csvText: csvText || loaded.text || "",
        review: next,
        audit: logged,
      }),
    );
  }

  function exportHandover() {
    if (!review) return;
    const blob = new Blob([JSON.stringify(review.draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "handover.json";
    link.click();
    URL.revokeObjectURL(url);
    const logged = appendAudit(audit, "export", "Übergabe exportiert");
    setAudit(logged);
    if (!loaded) return;
    setSaveFailed(
      !saveHandover({
        fileName: loaded.name,
        csvText: csvText || loaded.text || "",
        review,
        audit: logged,
      }),
    );
  }

  function startNewHandover() {
    if (!window.confirm("Neue Übergabe beginnen und das Protokoll löschen?")) return;
    setAudit([]);
    setCleared(true);
    setReview(null);
    setLoaded(null);
    setCsvText("");
    try {
      localStorage.removeItem("shift-handover.current");
    } catch {
      // Storage can be unavailable.
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    apply(await readUploadedFile(file), file.name);
  }

  async function onSample(file: string) {
    apply(await readSample(file), file);
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="eyebrow">Northwind Pharma · Linie 3 Demo</p>
          <h1>Schichtübergabe</h1>
        </div>
        <button
          type="button"
          className="btn"
          aria-pressed={scheme === "dark"}
          onClick={() => setScheme(scheme === "dark" ? "light" : "dark")}
        >
          {scheme === "dark" ? "Helles Design" : "Dunkles Design"}
        </button>
      </header>

      <p className="notice" role="note">
        Nur fiktive Daten der Northwind Pharma Demo verwenden. Keine echten Betriebsdaten hochladen.
      </p>

      <main className="stack">
        <section className="card" aria-labelledby="load-title">
          <h2 id="load-title">CSV-Export laden</h2>
          <p>
            Laden Sie den Schicht-Export des OEE-Dashboards (bis 2 MB) oder wählen Sie ein Beispiel.
          </p>
          <div className="field">
            <label htmlFor="csv-file">CSV-Datei</label>
            <input
              id="csv-file"
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              onChange={onFile}
            />
          </div>
          <div className="samples" role="group" aria-label="Fiktive Beispiele">
            {SAMPLES.map((sample) => (
              <button
                key={sample.file}
                type="button"
                className="btn"
                onClick={() => void onSample(sample.file)}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </section>

        {problems.length > 0 ? (
          <section className="card error" role="alert" aria-labelledby="error-title">
            <h2 id="error-title">Datei abgelehnt: {rejectedName}</h2>
            <ul>
              {problems.map((problem, index) => (
                <li key={index}>
                  {problem.line !== null ? "Zeile " + problem.line + ": " : ""}
                  {problem.message}
                </li>
              ))}
            </ul>
            {loaded ? <p>Die zuvor geladene Datei {loaded.name} bleibt geladen.</p> : null}
          </section>
        ) : null}

        {loaded ? (
          <section className="card" aria-labelledby="loaded-title">
            <h2 id="loaded-title">Geladen: {loaded.name}</h2>
            <dl className="summary">
              <div>
                <dt>Datum</dt>
                <dd>{loaded.data.datum}</dd>
              </div>
              <div>
                <dt>Schicht</dt>
                <dd>{loaded.data.schicht}</dd>
              </div>
              <div>
                <dt>Intervalle</dt>
                <dd>{loaded.data.intervals.length}</dd>
              </div>
              <div>
                <dt>Stillstände</dt>
                <dd>{loaded.data.stops.length}</dd>
              </div>
              <div>
                <dt>Stationen</dt>
                <dd>{loaded.data.stations.length}</dd>
              </div>
            </dl>
            <div className="table-wrap">
              <table>
                <caption>Stillstände</caption>
                <thead>
                  <tr>
                    <th scope="col">Station</th>
                    <th scope="col">Grund</th>
                    <th scope="col">Start</th>
                    <th scope="col">Dauer (min)</th>
                  </tr>
                </thead>
                <tbody>
                  {loaded.data.stops.map((stop) => (
                    <tr key={stop.line}>
                      <td>{stop.station}</td>
                      <td>{stop.grund}</td>
                      <td>{stop.startUhrzeit}</td>
                      <td>{stop.dauerMin}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-wrap">
              <table>
                <caption>Anlagenstatus</caption>
                <thead>
                  <tr>
                    <th scope="col">Station</th>
                    <th scope="col">Status</th>
                    <th scope="col">OEE (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {loaded.data.stations.map((station) => (
                    <tr key={station.line}>
                      <td>{station.station}</td>
                      <td>{station.status}</td>
                      <td>{station.oeeProzent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <p className="muted">Noch keine Datei geladen.</p>
        )}
        {loaded ? (
          <div className="review-layout">
            <ShiftFacts key={loaded.name + String(loaded.data.rowCount)} data={loaded.data} />
            {loaded && review ? (
              <ReviewPanel
                review={review}
                saveFailed={saveFailed}
                reason={reason}
                onReasonChange={setReason}
                onChange={(next) => updateReview(next)}
                onApprove={() => updateReview(approve(review))}
                onReject={(why) => updateReview(reject(review, why))}
                onReopen={() => updateReview(reopen(review))}
              />
            ) : null}
          </div>
        ) : null}
        {loaded ? (
          <p>
            <button type="button" className="btn" onClick={exportHandover}>
              Übergabe exportieren
            </button>{" "}
            <button type="button" className="btn" onClick={startNewHandover}>
              Neue Übergabe
            </button>
          </p>
        ) : null}
        <AuditLog entries={audit} />
        {loaded ? (
          <DraftView
            key={"draft" + loaded.name + String(loaded.data.rowCount)}
            data={loaded.data}
          />
        ) : null}
      </main>
    </div>
  );
}
