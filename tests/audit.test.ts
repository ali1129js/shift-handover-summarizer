import { describe, expect, it } from "vitest";
import { appendAudit, auditDownload, type AuditEntry } from "../src/lib/auditLog";
import { parseSaved, STORAGE_VERSION } from "../src/lib/storage";
import { startReview } from "../src/lib/review";

const draft = {
  language: "de" as const,
  source: "rule-based" as const,
  summary: "Schicht ruhig",
  keyEvents: [],
  openTasks: [],
};

describe("HND-06 audit log", () => {
  it("records every event type in order with sequence numbers", () => {
    let log: AuditEntry[] = [];
    const events = [
      "file-loaded",
      "draft-created",
      "edit",
      "approved",
      "rejected",
      "reopened",
      "export",
    ] as const;
    for (const event of events)
      log = appendAudit(log, event, event, undefined, new Date("2026-12-31T10:00:00Z"));
    expect(log.map((entry) => entry.event)).toEqual([...events]);
    expect(log.map((entry) => entry.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("stores before and after values for an edit", () => {
    const log = appendAudit([], "edit", "summary", { before: "alt", after: "neu" });
    expect(log[0]?.before).toBe("alt");
    expect(log[0]?.after).toBe("neu");
  });

  it("does not mutate earlier entries through the public functions", () => {
    const first = appendAudit([], "file-loaded", "CSV, 3 Zeilen");
    const snapshot = JSON.stringify(first);
    const second = appendAudit(first, "approved", "approved");
    const copy = second[0];
    if (copy) copy.detail = "changed";
    expect(JSON.stringify(first)).toBe(snapshot);
    expect(first).toHaveLength(1);
  });

  it("downloads the log as JSON", () => {
    const log = appendAudit([], "export", "Übergabe exportiert");
    expect(JSON.parse(auditDownload(log)).entries[0].event).toBe("export");
  });

  it("migrates a version 1 handover and keeps its review", () => {
    const review = startReview(draft);
    const saved = parseSaved(
      JSON.stringify({ version: 1, fileName: "shift.csv", csvText: "a", review }),
    );
    expect(STORAGE_VERSION).toBe(2);
    expect(saved?.review.draft.summary).toBe("Schicht ruhig");
    expect(saved?.audit).toEqual([]);
  });

  it("reloads a saved audit log", () => {
    const review = startReview(draft);
    const audit = appendAudit([], "file-loaded", "CSV, 4 Zeilen");
    const saved = parseSaved(
      JSON.stringify({
        version: STORAGE_VERSION,
        fileName: "shift.csv",
        csvText: "a",
        review,
        audit,
      }),
    );
    expect(saved?.audit).toEqual(audit);
  });
});
