// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import {
  buildExportDocument,
  escapeMarkdown,
  formatBerlinTime,
  toMarkdown,
} from "../src/lib/export";
import { parseShiftCsv } from "../src/lib/csv";
import type { ShiftCsv } from "../src/lib/schema";
import { computeShiftFacts } from "../src/lib/facts";
import { approve, reject, reopen, startReview, type ReviewState } from "../src/lib/review";
import { createRuleDraft } from "../src/lib/ruleDraft";
import { parseSaved, STORAGE_KEY, STORAGE_VERSION } from "../src/lib/storage";

const sample = (name: string) =>
  readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8");
const night = sample("night-shift.csv");

function data(): ShiftCsv {
  const parsed = parseShiftCsv(night);
  if (!parsed.ok) throw new Error("Invalid sample");
  return parsed.data;
}

function review(): ReviewState {
  return startReview(createRuleDraft(computeShiftFacts(data())));
}

let blobs: Blob[];
let downloads: string[];

beforeEach(() => {
  localStorage.clear();
  blobs = [];
  downloads = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => new Response(sample(String(url).split("/").pop() ?? ""))),
  );
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:handover";
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
  vi.stubGlobal(
    "print",
    vi.fn(() => window.dispatchEvent(new Event("beforeprint"))),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const panel = () => screen.getByRole("region", { name: "Übergabe an die nächste Schicht" });
const button = (name: string) => within(panel()).getByRole("button", { name });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const saved = () => {
  const value = parseSaved(localStorage.getItem(STORAGE_KEY));
  if (!value) throw new Error("Nothing saved");
  return value;
};

async function loadSample() {
  render(<App />);
  click("Nachtschicht");
  await screen.findByRole("heading", { name: /^Geladen:/ });
}

function expectDisabled() {
  for (const name of ["Markdown herunterladen", "Druckansicht anzeigen", "Übergabe exportieren"]) {
    const control = button(name);
    expect(control).toBeDisabled();
    const help = document.getElementById(control.getAttribute("aria-describedby") ?? "");
    expect(help).toBeInTheDocument();
    expect(help?.textContent).toMatch(/freigegeben|geben Sie sie frei/);
    fireEvent.click(control);
  }
  expect(document.querySelector(".handover-print-root")).toBeNull();
  expect(document.querySelector(".export-preview")).toBeNull();
}

async function downloaded(): Promise<string> {
  fireEvent.click(button("Markdown herunterladen"));
  const blob = blobs.at(-1);
  if (!blob) throw new Error("No download");
  return blob.text();
}

describe("exporting an approved handover (HND-07)", () => {
  it("disables exports before approval and explains why", async () => {
    await loadSample();
    expectDisabled();
    window.dispatchEvent(new Event("beforeprint"));
    expect(blobs).toHaveLength(0);
    expect(saved().audit.some((entry) => entry.event === "export")).toBe(false);
    expect(buildExportDocument(review(), data(), [])).toBeNull();
  });

  it("keeps exports disabled after rejection", async () => {
    await loadSample();
    click("Ablehnen");
    expectDisabled();
    expect(panel()).toHaveTextContent("Die Übergabe wurde abgelehnt.");
    expect(buildExportDocument(reject(review(), "Nein"), data(), [])).toBeNull();
  });

  it("downloads the approved edited handover as Markdown and records the export", async () => {
    await loadSample();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T23:30:15Z"));
    fireEvent.change(screen.getByLabelText(/^OEE-Ziel/), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Zusammenfassung"), {
      target: { value: "Geprüfte Zusammenfassung" },
    });
    fireEvent.change(screen.getByLabelText("Ereignis 1"), {
      target: { value: "Geprüftes Ereignis" },
    });
    fireEvent.change(screen.getByLabelText("Beschreibung Aufgabe 1"), {
      target: { value: "Geprüfte Aufgabe" },
    });
    click("Freigeben");
    expect(button("Markdown herunterladen")).toBeEnabled();
    const text = await downloaded();

    expect(downloads).toEqual(["handover-19.11.2026-Nacht.md"]);
    expect(blobs.at(-1)?.type).toBe("text/markdown;charset=utf-8");
    expect(text).toContain("fiktiven Daten der Northwind Pharma Demo");
    expect(text).toContain(escapeMarkdown("19.11.2026"));
    expect(text).toContain("Nacht");
    expect(text).toContain(
      escapeMarkdown("65,6 % · Ziel: 90 % (-24,4 Prozentpunkte, unter dem Ziel)"),
    );
    expect(text).toContain("Geprüfte Zusammenfassung");
    expect(text).toContain("Geprüftes Ereignis");
    expect(text).toContain("Geprüfte Aufgabe");
    expect(text).toContain(escapeMarkdown("01.01.2027 00:30:15 (Europe/Berlin)"));
    expect(text).toContain("Regelbasiert erstellt");

    const last = saved().audit.at(-1);
    expect(last?.event).toBe("export");
    expect(last?.detail).toBe("Übergabe als Markdown exportiert");
    expect(last?.seq).toBe(saved().audit.length);
    expect(
      within(screen.getByRole("region", { name: "Protokoll" })).getByText(
        "Übergabe als Markdown exportiert",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the approved target and approval time after a reload", async () => {
    await loadSample();
    fireEvent.change(screen.getByLabelText(/^OEE-Ziel/), { target: { value: "70" } });
    click("Freigeben");
    const before = await downloaded();
    cleanup();
    render(<App />);
    await screen.findByRole("heading", { name: /^Geladen:/ });
    expect(screen.getByLabelText(/^OEE-Ziel/)).toHaveValue("70");
    expect(await downloaded()).toBe(before);
  });

  it("shows the same approved content in print and records one print event", async () => {
    await loadSample();
    click("Freigeben");
    fireEvent.click(button("Druckansicht anzeigen"));
    const preview = document.querySelector<HTMLElement>(".export-preview");
    if (!preview) throw new Error("No preview");
    const article = within(preview).getByRole("article");
    const current = saved().review.draft;
    expect(article).toHaveTextContent("Diese Übergabe beruht auf fiktiven Daten der Northwind");
    expect(article).toHaveTextContent("19.11.2026");
    expect(article).toHaveTextContent("Nacht");
    expect(article).toHaveTextContent("Ziel: 80 %");
    expect(article).toHaveTextContent(current.summary);
    for (const event of current.keyEvents) expect(article).toHaveTextContent(event.text);
    for (const task of current.openTasks) expect(article).toHaveTextContent(task.description);
    expect(article).toHaveTextContent("Europe/Berlin");
    expect(article).toHaveTextContent("Regelbasiert erstellt");

    fireEvent.click(within(preview).getByRole("button", { name: "Jetzt drucken" }));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(saved().audit.filter((entry) => entry.event === "export")).toHaveLength(1);
    expect(saved().audit.at(-1)?.detail).toBe("Übergabe zum Drucken geöffnet");

    const root = document.querySelector(".handover-print-root");
    expect(root?.parentElement).toBe(document.body);
    expect(root?.textContent).toBe(article.textContent);

    window.dispatchEvent(new Event("beforeprint"));
    await waitFor(() =>
      expect(saved().audit.filter((entry) => entry.event === "export")).toHaveLength(2),
    );
  });

  it("disables exports and removes the print view when the handover is reopened", async () => {
    await loadSample();
    click("Freigeben");
    fireEvent.click(button("Druckansicht anzeigen"));
    click("Erneut öffnen");
    expectDisabled();
    expect(saved().review.approvedAt).toBeUndefined();
    expect(buildExportDocument(reopen(approve(review())), data(), [])).toBeNull();

    click("Freigeben");
    expect(button("Markdown herunterladen")).toBeEnabled();
    expect(document.querySelector(".export-preview")).toBeNull();
  });

  it("escapes Markdown syntax in every user-editable field", () => {
    const input =
      "# Heading\n- item\n1. first\n> quote\n<script>alert(1)</script>\n![image](https://example.com) **bold** _x_ `code` | table &lt; \\";
    const state = approve(review(), { at: new Date("2026-07-01T10:00:00Z"), targetPercent: 80 });
    state.draft.summary = input;
    state.draft.keyEvents = [
      { text: "**event** [link](https://example.com)\n# injected", factRef: "shift" },
    ];
    state.draft.openTasks = [
      {
        station: "<b>Station</b>",
        description: "[task](javascript:alert(1))",
        priority: "high",
        factRef: "shift",
      },
    ];
    const doc = buildExportDocument(state, data(), []);
    if (!doc) throw new Error("No document");
    const md = toMarkdown(doc);
    expect(md).toContain("\\# Heading");
    expect(md).toContain("\\- item");
    expect(md).toContain("1\\. first");
    expect(md).toContain("\\> quote");
    expect(md).toContain("\\&lt;");
    expect(md).toContain("\\*\\*event\\*\\*");
    expect(md).toContain("\\<b\\>Station\\</b\\>");
    expect(md).toContain("\\[task\\]");
    expect(md).not.toMatch(/[^\\]<script/);
    expect(md.match(/^# .*$/gm)).toEqual(["# Freigegebene Schichtübergabe"]);
    expect(md.match(/^## .*$/gm)).toEqual([
      "## Zusammenfassung",
      "## Wichtige Ereignisse",
      "## Offene Aufgaben",
    ]);

    // Every syntax character supplied by the user must be preceded by an escape.
    const body = md.slice(md.indexOf("## Zusammenfassung"));
    const userLines = body
      .split("\n")
      .filter((line) => !line.startsWith("## ") && line !== "")
      .map((line) => line.replace(/^ {2}|^- /, ""));
    const decodedLines: string[] = [];
    for (const line of userLines) {
      let decoded = "";
      for (let i = 0; i < line.length; i++) {
        const char = line.charAt(i);
        if (char === "\\") {
          decoded += line.charAt(i + 1);
          i++;
        } else {
          expect(/[<>[\]*_#&!]/.test(char), "unescaped " + char + " in " + line).toBe(false);
          decoded += char;
        }
      }
      decodedLines.push(decoded);
    }
    expect(decodedLines.slice(0, input.split("\n").length)).toEqual(input.split("\n"));
    expect(decodedLines).toContain("# injected");
  });

  it("renders user text literally in the print view", async () => {
    await loadSample();
    const input = '<img src="x" onerror="alert(1)"> **bold** [link](https://example.com)';
    fireEvent.change(screen.getByLabelText("Zusammenfassung"), { target: { value: input } });
    fireEvent.change(screen.getByLabelText("Ereignis 1"), {
      target: { value: "<script>x</script>" },
    });
    fireEvent.change(screen.getByLabelText("Station Aufgabe 1"), { target: { value: "<b>S</b>" } });
    click("Freigeben");
    fireEvent.click(button("Druckansicht anzeigen"));
    const documents = document.querySelectorAll(".handover-document");
    expect(documents).toHaveLength(2);
    for (const doc of documents) {
      expect(doc).toHaveTextContent(input);
      expect(doc).toHaveTextContent("<script>x</script>");
      expect(doc).toHaveTextContent("<b>S</b>");
      expect(doc.querySelector("img, script, a, b, strong, button")).toBeNull();
    }
  });

  it("names the original model source and uses English for English drafts", () => {
    const generated = createRuleDraft(computeShiftFacts(data()), "en");
    const state = approve(startReview({ ...generated, source: "model" }), {
      at: new Date("2026-07-01T10:00:00Z"),
      targetPercent: 80,
    });
    const doc = buildExportDocument(state, data(), []);
    if (!doc) throw new Error("No document");
    expect(doc.language).toBe("en");
    expect(toMarkdown(doc)).toContain("Created by an AI model");
    expect(doc.fictional).toContain("fictional Northwind");
    expect(formatBerlinTime("2026-07-01T10:00:00Z", "en")).toBe(
      "2026-07-01 12:00:00 (Europe/Berlin)",
    );
  });

  it("exports older saved approved handovers without inventing an approval time", () => {
    const legacy = parseSaved(
      JSON.stringify({
        version: STORAGE_VERSION,
        fileName: "night-shift.csv",
        csvText: night,
        review: approve(review()),
        audit: [],
      }),
    );
    expect(legacy).not.toBeNull();
    const doc = buildExportDocument(legacy?.review ?? null, data(), legacy?.audit ?? []);
    expect(doc?.metadata.find((item) => item.label === "Freigegeben am")?.value).toBe(
      "Nicht aufgezeichnet",
    );

    const approved = approve(review(), {
      at: new Date("2026-12-31T12:00:00Z"),
      targetPercent: 85,
    });
    const { approvedAt: _at, ...auditOnly } = approved;
    void _at;
    delete auditOnly.approvedTarget;
    const fromAudit = buildExportDocument(auditOnly, data(), [
      { seq: 1, at: "2026-12-30T08:00:00Z", event: "approved", detail: "approved" },
      { seq: 2, at: "2026-12-31T12:00:00Z", event: "approved", detail: "approved" },
    ]);
    expect(fromAudit?.metadata.find((item) => item.label === "Freigegeben am")?.value).toBe(
      "31.12.2026 13:00:00 (Europe/Berlin)",
    );
  });

  it("prints only the handover document on A4", () => {
    const css = readFileSync(resolve(__dirname, "../src/index.css"), "utf8");
    const print = css.slice(css.indexOf("@media print"));
    expect(print).toContain("size: A4");
    expect(print).toMatch(/body\s*>\s*\*\s*\{\s*display:\s*none\s*!important/);
    expect(print).toMatch(
      /body\s*>\s*\.handover-print-root,\s*body\s*>\s*\.print-unavailable\s*\{\s*display:\s*block\s*!important/,
    );
    expect(css).toMatch(/\.handover-print-root,\s*\.print-unavailable\s*\{\s*display:\s*none/);
    expect(css).toMatch(/\.handover-document dd\s*\{[^}]*white-space:\s*pre-wrap/);
    expect(print).toContain("break-inside: avoid");
  });
});
