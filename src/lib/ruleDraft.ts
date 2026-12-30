import templates from "../data/draft-templates.json";
import type { ShiftFacts } from "./facts";
import {
  HandoverDraftSchema,
  type DraftLanguage,
  type HandoverDraft,
  type KeyEvent,
  type OpenTask,
} from "./draftSchema";

type Templates = Record<keyof (typeof templates)["de"], string>;

const TOP_REASONS = 3;

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in vars ? String(vars[key]) : whole,
  );
}

function num(value: number, language: DraftLanguage): string {
  return value.toLocaleString(language === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 1 });
}

function signed(value: number, language: DraftLanguage): string {
  const text = num(Math.abs(value), language);
  return value > 0 ? "+" + text : value < 0 ? "-" + text : text;
}

/**
 * HND-03: deterministic rule-based handover draft from the shift facts. Same facts and language
 * always give the same draft. It makes no network request.
 */
export function createRuleDraft(facts: ShiftFacts, language: DraftLanguage = "de"): HandoverDraft {
  const t: Templates = templates[language];
  const summaryParts: string[] = [
    fill(t.title, { datum: facts.datum, schicht: facts.schicht }) + ".",
  ];
  if (facts.shiftOee === null || facts.targetDiff === null) {
    summaryParts.push(t.oeeNoData);
  } else {
    summaryParts.push(
      fill(t.oee, {
        oee: num(facts.shiftOee, language),
        target: num(facts.targetPercent, language),
        diff: signed(facts.targetDiff, language),
      }),
      facts.meetsTarget ? t.above : t.below,
    );
  }
  summaryParts.push(
    facts.stopCount === 0
      ? t.noStops
      : fill(t.stops, { count: facts.stopCount, minutes: num(facts.stopMinutesSum, language) }),
  );

  const keyEvents: KeyEvent[] = [];
  if (facts.lowestInterval) {
    keyEvents.push({
      text: fill(t.lowest, {
        oee: num(facts.lowestInterval.oeeProzent, language),
        time: facts.lowestInterval.uhrzeit,
      }),
      factRef: "lowest",
    });
  }
  for (const stop of facts.longestStops) {
    keyEvents.push({
      text: fill(t.longest, {
        station: stop.station,
        reason: stop.grund,
        time: stop.startUhrzeit,
        minutes: num(stop.dauerMin, language),
      }),
      factRef: "stop:" + stop.line,
    });
  }
  for (const reason of facts.reasons.slice(0, TOP_REASONS)) {
    keyEvents.push({
      text: fill(t.reason, {
        reason: reason.grund,
        count: reason.count,
        minutes: num(reason.totalMin, language),
      }),
      factRef: "reason:" + reason.grund,
    });
  }
  for (const station of facts.flaggedStations) {
    keyEvents.push({
      text: fill(t.station, {
        station: station.station,
        status: station.status === "Steht" ? t.statusSteht : t.statusWarnung,
        oee: num(station.oeeProzent, language),
      }),
      factRef: "station:" + station.station,
    });
  }

  const openTasks: OpenTask[] = [];
  for (const station of facts.flaggedStations) {
    openTasks.push({
      station: station.station,
      description: fill(station.status === "Steht" ? t.taskStationDown : t.taskStationWarn, {
        station: station.station,
      }),
      priority: station.status === "Steht" ? "high" : "medium",
      factRef: "station:" + station.station,
    });
  }
  for (const reason of facts.reasons.filter((r) => r.count >= 2).slice(0, TOP_REASONS)) {
    openTasks.push({
      station: "",
      description: fill(t.taskReason, { reason: reason.grund, count: reason.count }),
      priority: "low",
      factRef: "reason:" + reason.grund,
    });
  }

  return HandoverDraftSchema.parse({
    language,
    source: "rule-based",
    summary: summaryParts.join(" "),
    keyEvents: keyEvents.slice(0, 50),
    openTasks: openTasks.slice(0, 50),
  });
}
