import { useId, useState } from "react";
import { computeShiftFacts, DEFAULT_TARGET_PERCENT } from "../lib/facts";
import { createRuleDraft } from "../lib/ruleDraft";
import { DRAFT_LANGUAGES, type DraftLanguage, type TaskPriority } from "../lib/draftSchema";
import type { ShiftCsv } from "../lib/schema";

const PRIORITY: Record<DraftLanguage, Record<TaskPriority, string>> = {
  de: { high: "hoch", medium: "mittel", low: "niedrig" },
  en: { high: "high", medium: "medium", low: "low" },
};

const LABEL: Record<DraftLanguage, string> = { de: "Deutsch", en: "English" };

/** HND-03: shows the rule-based handover draft. Demo mode only, no network request. */
export function DraftView({
  data,
  targetPercent = DEFAULT_TARGET_PERCENT,
}: {
  data: ShiftCsv;
  targetPercent?: number;
}) {
  const uid = useId();
  const [language, setLanguage] = useState<DraftLanguage>("de");
  const draft = createRuleDraft(computeShiftFacts(data, targetPercent), language);

  return (
    <section className="card draft" aria-labelledby={uid + "title"} lang={language}>
      <div className="draft-head">
        <h2 id={uid + "title"}>Entwurf der Schichtübergabe</h2>
        <span className="badge">Regelbasiert erstellt · Demo-Modus</span>
      </div>
      <p className="muted">
        Der Entwurf entsteht aus festen Regeln aus den Schichtkennzahlen, ohne KI und ohne
        Netzwerkanfrage. Bitte vor der Übergabe prüfen.
      </p>
      <fieldset className="draft-language">
        <legend>Sprache des Entwurfs</legend>
        {DRAFT_LANGUAGES.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name={uid + "language"}
              value={option}
              checked={language === option}
              onChange={() => setLanguage(option)}
            />{" "}
            {LABEL[option]}
          </label>
        ))}
      </fieldset>

      <h3>Zusammenfassung</h3>
      <p>{draft.summary}</p>

      <h3>Wichtige Ereignisse</h3>
      {draft.keyEvents.length === 0 ? (
        <p className="muted">Keine besonderen Ereignisse.</p>
      ) : (
        <ul className="draft-events">
          {draft.keyEvents.map((event, index) => (
            <li key={index}>
              {event.text} <small className="muted">(Fakt: {event.factRef})</small>
            </li>
          ))}
        </ul>
      )}

      <h3>Offene Aufgaben</h3>
      {draft.openTasks.length === 0 ? (
        <p className="muted">Keine offenen Aufgaben.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <caption>Offene Aufgaben</caption>
            <thead>
              <tr>
                <th scope="col">Station</th>
                <th scope="col">Aufgabe</th>
                <th scope="col">Priorität</th>
                <th scope="col">Fakt</th>
              </tr>
            </thead>
            <tbody>
              {draft.openTasks.map((task, index) => (
                <tr key={index}>
                  <td>{task.station || "-"}</td>
                  <td>{task.description}</td>
                  <td>{PRIORITY[language][task.priority]}</td>
                  <td>{task.factRef}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
