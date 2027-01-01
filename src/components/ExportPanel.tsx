import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { downloadText, toMarkdown, type ExportDocument } from "../lib/export";
import type { ReviewStatus } from "../lib/review";
import { PrintView } from "./PrintView";

interface Props {
  doc: ExportDocument | null;
  status: ReviewStatus | null;
  onExport: (format: "markdown" | "print" | "json") => void;
  onJson: () => void;
}

export function ExportPanel({ doc, status, onExport, onJson }: Props) {
  const uid = useId();
  const [preview, setPreview] = useState(false);
  // Closing the preview when approval ends prevents it from reappearing unexpectedly.
  if (!doc && preview) setPreview(false);

  const explanation =
    status === "rejected"
      ? "Die Übergabe wurde abgelehnt. Öffnen Sie sie erneut und geben Sie sie frei, um sie zu exportieren oder zu drucken."
      : "Export und Druck sind erst möglich, wenn die Übergabe freigegeben wurde.";

  function markdown() {
    if (!doc) return;
    downloadText(toMarkdown(doc), doc.filename, "text/markdown;charset=utf-8");
    onExport("markdown");
  }

  function print() {
    if (!doc) return;
    onExport("print");
  }

  return (
    <section className="card export-panel" aria-labelledby={uid + "title"}>
      <h2 id={uid + "title"}>Übergabe an die nächste Schicht</h2>
      {!doc ? (
        <p id={uid + "help"} className="muted">
          {explanation}
        </p>
      ) : (
        <p id={uid + "help"} className="muted">
          Die freigegebene Übergabe kann als Markdown heruntergeladen oder gedruckt werden.
        </p>
      )}
      <div className="export-actions">
        <button
          type="button"
          className="btn"
          disabled={!doc}
          aria-describedby={uid + "help"}
          onClick={markdown}
        >
          Markdown herunterladen
        </button>
        <button
          type="button"
          className="btn"
          disabled={!doc}
          aria-describedby={uid + "help"}
          aria-expanded={Boolean(doc && preview)}
          onClick={() => setPreview((open) => !open)}
        >
          {doc && preview ? "Druckansicht schließen" : "Druckansicht anzeigen"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!doc}
          aria-describedby={uid + "help"}
          onClick={onJson}
        >
          Übergabe exportieren
        </button>
      </div>
      {doc && preview ? (
        <div className="export-preview">
          <button type="button" className="btn" onClick={print}>
            Jetzt drucken
          </button>
          <PrintView doc={doc} />
        </div>
      ) : null}
      {createPortal(
        doc ? (
          <div className="handover-print-root">
            <PrintView doc={doc} />
          </div>
        ) : (
          <div className="print-unavailable">
            <p>Nur eine freigegebene Übergabe kann gedruckt werden.</p>
          </div>
        ),
        document.body,
      )}
    </section>
  );
}
