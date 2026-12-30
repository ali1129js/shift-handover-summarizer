// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { parseShiftCsv } from "../src/lib/csv";
import { computeShiftFacts } from "../src/lib/facts";
import { createRuleDraft } from "../src/lib/ruleDraft";
import { FactRefSchema, HandoverDraftSchema } from "../src/lib/draftSchema";
import { DraftView } from "../src/components/DraftView";
import { CSV_HEADER, type ShiftCsv } from "../src/lib/schema";

function load(text: string): ShiftCsv {
  const result = parseShiftCsv(text);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.data;
}
const sample = (name: string) =>
  load(readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8"));

const interval = (minute: number, time: string, oee: string) =>
  "intervall,19.11.2026,Früh," + minute + "," + time + "," + oee + ",,,,,";
const status = (station: string, oee: string, state: string) =>
  "anlagenstatus,19.11.2026,Früh,,," + oee + "," + station + "," + state + ",,,";

const noStops = load(
  [
    CSV_HEADER,
    interval(0, "06:00", "80"),
    interval(60, "07:00", "82.5"),
    status("Abfüllung", "82.5", "Läuft"),
  ].join("\n"),
);

describe("rule-based handover draft (HND-03)", () => {
  it("gives identical output for identical input", () => {
    const facts = computeShiftFacts(sample("many-stops-shift.csv"));
    expect(createRuleDraft(facts)).toEqual(createRuleDraft(facts));
    expect(JSON.stringify(createRuleDraft(facts, "en"))).toBe(
      JSON.stringify(createRuleDraft(facts, "en")),
    );
  });

  it("drafts a normal shift in German by default and labels it rule-based", () => {
    const draft = createRuleDraft(computeShiftFacts(sample("normal-shift.csv")));
    expect(draft.language).toBe("de");
    expect(draft.source).toBe("rule-based");
    expect(draft.summary).toContain("Schichtübergabe");
    expect(draft.summary).toMatch(/OEE von/);
    expect(draft.keyEvents.length).toBeGreaterThan(0);
  });

  it("drafts a shift with many stops, including open tasks that point at their facts", () => {
    const facts = computeShiftFacts(sample("many-stops-shift.csv"));
    const draft = createRuleDraft(facts);
    expect(draft.keyEvents.some((e) => e.factRef.startsWith("stop:"))).toBe(true);
    for (const task of draft.openTasks)
      expect(FactRefSchema.safeParse(task.factRef).success).toBe(true);
    const refs = new Set([
      "lowest",
      ...facts.longestStops.map((s) => "stop:" + s.line),
      ...facts.reasons.map((r) => "reason:" + r.grund),
      ...facts.flaggedStations.map((s) => "station:" + s.station),
    ]);
    for (const item of [...draft.keyEvents, ...draft.openTasks])
      expect(refs.has(item.factRef)).toBe(true);
  });

  it("handles a shift without stops", () => {
    const draft = createRuleDraft(computeShiftFacts(noStops));
    expect(draft.summary).toContain("Es gab keine Stillstände.");
    expect(draft.keyEvents.some((e) => e.factRef.startsWith("stop:"))).toBe(false);
    expect(draft.openTasks).toEqual([]);
  });

  it("writes the draft in English when asked", () => {
    const draft = createRuleDraft(computeShiftFacts(noStops), "en");
    expect(draft.language).toBe("en");
    expect(draft.summary).toContain("Shift handover");
    expect(draft.summary).toContain("There were no stops.");
  });

  it("always passes the shared draft schema", () => {
    for (const name of ["normal-shift.csv", "many-stops-shift.csv", "night-shift.csv"]) {
      for (const language of ["de", "en"] as const) {
        const draft = createRuleDraft(computeShiftFacts(sample(name)), language);
        expect(HandoverDraftSchema.safeParse(draft).success).toBe(true);
      }
    }
    expect(HandoverDraftSchema.safeParse(createRuleDraft(computeShiftFacts(noStops))).success).toBe(
      true,
    );
  });

  it("shows the draft, switches language and makes no network request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<DraftView data={sample("night-shift.csv")} />);
    expect(screen.getByText("Regelbasiert erstellt · Demo-Modus")).toBeInTheDocument();
    expect(screen.getAllByText(/Schichtübergabe/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(screen.getByText(/Shift handover/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
