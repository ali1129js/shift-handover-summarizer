import labels from "../data/export-labels.json";
import type { AuditEntry } from "./auditLog";
import type { DraftLanguage } from "./draftSchema";
import { computeShiftFacts, DEFAULT_TARGET_PERCENT } from "./facts";
import type { ReviewState } from "./review";
import type { ShiftCsv } from "./schema";

export interface ExportDocument {
  language: DraftLanguage;
  title: string;
  fictional: string;
  filename: string;
  metadata: { label: string; value: string; approvalTime?: string }[];
  summaryTitle: string;
  summary: string;
  eventsTitle: string;
  events: string[];
  emptyEvents: string;
  tasksTitle: string;
  tasks: string[];
  emptyTasks: string;
}

export function formatBerlinTime(iso: string, language: DraftLanguage): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const day =
    language === "de"
      ? get("day") + "." + get("month") + "." + get("year")
      : get("year") + "-" + get("month") + "-" + get("day");
  return day + " " + get("hour") + ":" + get("minute") + ":" + get("second") + " (Europe/Berlin)";
}

/** One shared document for Markdown and print. Unapproved handovers have no export. */
export function buildExportDocument(
  review: ReviewState | null,
  data: ShiftCsv | null,
  audit: readonly AuditEntry[],
): ExportDocument | null {
  if (!review || !data || review.status !== "approved") return null;
  const draft = review.draft;
  const language = draft.language;
  const t = labels[language];
  const facts = computeShiftFacts(data, review.approvedTarget ?? DEFAULT_TARGET_PERCENT);
  const locale = language === "de" ? "de-DE" : "en-GB";
  const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  let oee = t.noOee + " · " + t.target + ": " + num(facts.targetPercent) + " %";
  if (facts.shiftOee !== null && facts.targetDiff !== null) {
    oee =
      num(facts.shiftOee) +
      " % · " +
      t.target +
      ": " +
      num(facts.targetPercent) +
      " % (" +
      (facts.targetDiff > 0 ? "+" : "") +
      num(facts.targetDiff) +
      " " +
      t.points +
      ", " +
      (facts.meetsTarget ? t.met : t.below) +
      ")";
  }
  const approvedAt =
    review.approvedAt ?? [...audit].reverse().find((entry) => entry.event === "approved")?.at;
  const formatted = approvedAt ? formatBerlinTime(approvedAt, language) : null;
  const safeName = (facts.datum + "-" + facts.schicht)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9.-]+/g, "-");
  return {
    language,
    title: t.title,
    fictional: t.fictional,
    filename: "handover-" + safeName + ".md",
    metadata: [
      { label: t.date, value: facts.datum },
      { label: t.shift, value: facts.schicht },
      { label: t.oee, value: oee },
      {
        label: t.approved,
        value: formatted ?? t.notRecorded,
        ...(formatted && approvedAt ? { approvalTime: approvedAt } : {}),
      },
      { label: t.source, value: t.sources[review.original.source] },
    ],
    summaryTitle: t.summary,
    summary: draft.summary,
    eventsTitle: t.events,
    events: draft.keyEvents.map((event) => event.text),
    emptyEvents: t.noEvents,
    tasksTitle: t.tasks,
    tasks: draft.openTasks.map(
      (task) =>
        (task.station ? task.station + ": " : "") +
        task.description +
        " (" +
        t.priority +
        ": " +
        t.priorities[task.priority] +
        ")",
    ),
    emptyTasks: t.noTasks,
  };
}

/** Escapes Markdown syntax so that user text is shown literally by Markdown readers. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~&=:@]/g, "\\$&");
}

function markdownBlock(text: string, continuation = ""): string {
  return text
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .reduce<string[]>((lines, line) => {
      const escaped = escapeMarkdown(line);
      const previous = lines.length - 1;
      if (escaped && previous >= 0 && lines[previous]) {
        lines[previous] += "\\";
      }
      lines.push(escaped);
      return lines;
    }, [])
    .map((line, index) => (index > 0 && line ? continuation + line : line))
    .join("\n");
}

function markdownList(items: readonly string[], empty: string): string {
  if (items.length === 0) return escapeMarkdown(empty);
  return items.map((item) => "- " + markdownBlock(item, "  ")).join("\n");
}

export function toMarkdown(doc: ExportDocument): string {
  return (
    [
      "# " + escapeMarkdown(doc.title),
      escapeMarkdown(doc.fictional),
      doc.metadata
        .map(
          (item) => "- **" + escapeMarkdown(item.label) + ":** " + markdownBlock(item.value, "  "),
        )
        .join("\n"),
      "## " + escapeMarkdown(doc.summaryTitle),
      markdownBlock(doc.summary),
      "## " + escapeMarkdown(doc.eventsTitle),
      markdownList(doc.events, doc.emptyEvents),
      "## " + escapeMarkdown(doc.tasksTitle),
      markdownList(doc.tasks, doc.emptyTasks),
    ].join("\n\n") + "\n"
  );
}

export function downloadText(text: string, filename: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking later lets the browser start reading the file first.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
