import type { ExportDocument } from "../lib/export";

export function PrintView({ doc }: { doc: ExportDocument }) {
  return (
    <article className="handover-document" lang={doc.language} aria-label={doc.title}>
      <h1>{doc.title}</h1>
      <p className="handover-fictional">{doc.fictional}</p>
      <dl className="handover-metadata">
        {doc.metadata.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>
              {item.approvalTime ? (
                <time dateTime={item.approvalTime}>{item.value}</time>
              ) : (
                item.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      <section>
        <h2>{doc.summaryTitle}</h2>
        <p>{doc.summary}</p>
      </section>
      <section>
        <h2>{doc.eventsTitle}</h2>
        {doc.events.length > 0 ? (
          <ul>
            {doc.events.map((event, index) => (
              <li key={index}>{event}</li>
            ))}
          </ul>
        ) : (
          <p>{doc.emptyEvents}</p>
        )}
      </section>
      <section>
        <h2>{doc.tasksTitle}</h2>
        {doc.tasks.length > 0 ? (
          <ul>
            {doc.tasks.map((task, index) => (
              <li key={index}>{task}</li>
            ))}
          </ul>
        ) : (
          <p>{doc.emptyTasks}</p>
        )}
      </section>
    </article>
  );
}
