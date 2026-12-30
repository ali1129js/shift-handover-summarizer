import { z } from "zod";

/** HND-03: the one schema for handover drafts, shared by the rule-based generator and a later model. */
export const DRAFT_LANGUAGES = ["de", "en"] as const;
export type DraftLanguage = (typeof DRAFT_LANGUAGES)[number];

export const DRAFT_SOURCES = ["rule-based", "model", "fallback"] as const;
export type DraftSource = (typeof DRAFT_SOURCES)[number];

export const TASK_PRIORITIES = ["high", "medium", "low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Points at the shift fact an item came from, for example "oee", "stop:12" or "station:Abfüllung". */
export const FactRefSchema = z
  .string()
  .regex(/^(shift|oee|stops|lowest|reason:.+|stop:\d+|station:.+)$/);

export const KeyEventSchema = z.strictObject({
  text: z.string().trim().min(1).max(500),
  factRef: FactRefSchema,
});

export const OpenTaskSchema = z.strictObject({
  station: z.string().trim().max(200),
  description: z.string().trim().min(1).max(500),
  priority: z.enum(TASK_PRIORITIES),
  factRef: FactRefSchema,
});

export const HandoverDraftSchema = z.strictObject({
  language: z.enum(DRAFT_LANGUAGES),
  source: z.enum(DRAFT_SOURCES),
  summary: z.string().trim().min(1).max(2000),
  keyEvents: z.array(KeyEventSchema).max(50),
  openTasks: z.array(OpenTaskSchema).max(50),
});

export type KeyEvent = z.infer<typeof KeyEventSchema>;
export type OpenTask = z.infer<typeof OpenTaskSchema>;
export type HandoverDraft = z.infer<typeof HandoverDraftSchema>;
