import { auditDownload, type AuditEntry } from "../lib/auditLog";

const LABELS: Record<AuditEntry["event"], string> = {
  "file-loaded": "Datei geladen",
  "draft-created": "Entwurf erstellt",
  edit: "Bearbeitung",
  approved: "Freigegeben",
  rejected: "Abgelehnt",
  reopened: "Wieder geöffnet",
  export: "Export",
};

export function AuditLog({ entries }: { entries: readonly AuditEntry[] }) {
  function download() {
    const blob = new Blob([auditDownload(entries)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "handover-audit.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card" aria-labelledby="audit-title">
      <h2 id="audit-title">Protokoll</h2>
      {entries.length === 0 ? <p className="muted">Noch keine Einträge.</p> : null}
      <ol>
        {entries.map((entry) => (
          <li key={entry.seq}>
            <strong>
              {entry.seq}. {LABELS[entry.event]}
            </strong>{" "}
            <time dateTime={entry.at}>{entry.at}</time>
            <div>{entry.detail}</div>
            {entry.before !== undefined ? (
              <div>
                Vorher: {entry.before}
                <br />
                Nachher: {entry.after}
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <button type="button" className="btn" onClick={download} disabled={entries.length === 0}>
        Protokoll als JSON herunterladen
      </button>
    </section>
  );
}
