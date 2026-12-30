import { useId } from "react";
import { TASK_PRIORITIES, type TaskPriority } from "../lib/draftSchema";
import {
  addTask,
  approvalProblems,
  deleteTask,
  editKeyEvent,
  editSummary,
  editTask,
  isReadOnly,
  moveTask,
  type ReviewState,
} from "../lib/review";

const PRIORITY: Record<TaskPriority, string> = { high: "hoch", medium: "mittel", low: "niedrig" };
const STATUS = { draft: "Entwurf", approved: "Freigegeben", rejected: "Abgelehnt" } as const;

interface Props {
  review: ReviewState;
  onChange: (next: ReviewState) => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onReopen: () => void;
  reason: string;
  onReasonChange: (reason: string) => void;
  saveFailed: boolean;
}

/** HND-05: lets the supervisor edit, approve, reject or reopen the handover draft. */
export function ReviewPanel(props: Props) {
  const { review, onChange } = props;
  const uid = useId();
  const readOnly = isReadOnly(review);
  const problems = approvalProblems(review.draft);
  const { draft } = review;

  return (
    <section className="card review" aria-labelledby={uid + "title"}>
      <div className="draft-head">
        <h2 id={uid + "title"}>Übergabe prüfen</h2>
        <span className="badge" data-status={review.status}>
          Status: {STATUS[review.status]}
        </span>
      </div>

      {props.saveFailed ? (
        <p className="error" role="alert">
          Die Übergabe konnte nicht gespeichert werden. Der aktuelle Stand bleibt auf dieser Seite
          erhalten.
        </p>
      ) : null}

      {review.status === "rejected" && review.rejectReason ? (
        <p>Grund der Ablehnung: {review.rejectReason}</p>
      ) : null}
      {readOnly ? (
        <p className="muted">
          Diese Übergabe ist schreibgeschützt. Zum Ändern öffnen Sie sie erneut; danach ist eine
          neue Freigabe nötig.
        </p>
      ) : null}

      <div className="field">
        <label htmlFor={uid + "summary"}>Zusammenfassung</label>
        <textarea
          id={uid + "summary"}
          rows={5}
          maxLength={2000}
          value={draft.summary}
          readOnly={readOnly}
          onChange={(e) => onChange(editSummary(review, e.target.value))}
        />
      </div>

      <h3>Wichtige Ereignisse</h3>
      {draft.keyEvents.length === 0 ? <p className="muted">Keine besonderen Ereignisse.</p> : null}
      {draft.keyEvents.map((event, index) => (
        <div className="field" key={index}>
          <label htmlFor={uid + "event" + index}>Ereignis {index + 1}</label>
          <input
            id={uid + "event" + index}
            maxLength={500}
            value={event.text}
            readOnly={readOnly}
            onChange={(e) => onChange(editKeyEvent(review, index, e.target.value))}
          />
        </div>
      ))}

      <h3>Offene Aufgaben</h3>
      {draft.openTasks.length === 0 ? <p className="muted">Keine offenen Aufgaben.</p> : null}
      <ol className="review-tasks">
        {draft.openTasks.map((task, index) => (
          <li key={index} className="review-task">
            <div className="field">
              <label htmlFor={uid + "station" + index}>Station Aufgabe {index + 1}</label>
              <input
                id={uid + "station" + index}
                maxLength={200}
                value={task.station}
                readOnly={readOnly}
                onChange={(e) => onChange(editTask(review, index, { station: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor={uid + "desc" + index}>Beschreibung Aufgabe {index + 1}</label>
              <input
                id={uid + "desc" + index}
                maxLength={500}
                value={task.description}
                readOnly={readOnly}
                onChange={(e) => onChange(editTask(review, index, { description: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor={uid + "prio" + index}>Priorität Aufgabe {index + 1}</label>
              <select
                id={uid + "prio" + index}
                value={task.priority}
                disabled={readOnly}
                onChange={(e) =>
                  onChange(editTask(review, index, { priority: e.target.value as TaskPriority }))
                }
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY[p]}
                  </option>
                ))}
              </select>
            </div>
            {readOnly ? null : (
              <div
                className="samples"
                role="group"
                aria-label={"Aufgabe " + (index + 1) + " verschieben oder löschen"}
              >
                <button
                  type="button"
                  className="btn"
                  disabled={index === 0}
                  onClick={() => onChange(moveTask(review, index, -1))}
                >
                  Aufgabe {index + 1} nach oben
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={index === draft.openTasks.length - 1}
                  onClick={() => onChange(moveTask(review, index, 1))}
                >
                  Aufgabe {index + 1} nach unten
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onChange(deleteTask(review, index))}
                >
                  Aufgabe {index + 1} löschen
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {readOnly ? null : (
        <button type="button" className="btn" onClick={() => onChange(addTask(review))}>
          Aufgabe hinzufügen
        </button>
      )}

      {!readOnly && problems.length > 0 ? (
        <ul className="muted" id={uid + "problems"}>
          {problems.includes("summary-empty") ? (
            <li>Die Zusammenfassung darf nicht leer sein.</li>
          ) : null}
          {problems.includes("task-empty") ? (
            <li>Jede Aufgabe braucht eine Beschreibung.</li>
          ) : null}
        </ul>
      ) : null}

      {readOnly ? (
        <button type="button" className="btn" onClick={props.onReopen}>
          Erneut öffnen
        </button>
      ) : (
        <div className="review-actions">
          <button
            type="button"
            className="btn"
            disabled={problems.length > 0}
            aria-describedby={problems.length > 0 ? uid + "problems" : undefined}
            onClick={props.onApprove}
          >
            Freigeben
          </button>
          <div className="field">
            <label htmlFor={uid + "reason"}>Grund der Ablehnung (optional)</label>
            <input
              id={uid + "reason"}
              maxLength={500}
              value={props.reason}
              onChange={(e) => props.onReasonChange(e.target.value)}
            />
          </div>
          <button type="button" className="btn" onClick={() => props.onReject(props.reason)}>
            Ablehnen
          </button>
        </div>
      )}
    </section>
  );
}
