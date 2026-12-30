import { ShiftFacts } from "./components/ShiftFacts";
import { DraftView } from "./components/DraftView";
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
  const [loaded, setLoaded] = useState<LoadedShift | null>(null);
  const [problems, setProblems] = useState<CsvProblem[]>([]);
  const [rejectedName, setRejectedName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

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
      setLoaded(outcome.loaded);
      setProblems([]);
      setRejectedName("");
    } else {
      // A rejected file never replaces a previously loaded valid one.
      setProblems(outcome.problems);
      setRejectedName(name);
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
          <ShiftFacts key={loaded.name + String(loaded.data.rowCount)} data={loaded.data} />
        ) : null}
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
