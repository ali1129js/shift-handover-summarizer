import { z } from "zod";
import {
  DRAFT_LANGUAGES,
  DRAFT_SOURCES,
  TASK_PRIORITIES,
  FactRefSchema,
  type HandoverDraft,
} from "./draftSchema";

export const REVIEW_STATUSES = ["draft", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * HND-05: the editable copy of a draft. Unlike the generated draft, fields may be empty
 * while the supervisor edits; approval checks them with approvalProblems.
 */
export const EditableDraftSchema = z.strictObject({
  language: z.enum(DRAFT_LANGUAGES),
  source: z.enum(DRAFT_SOURCES),
  summary: z.string().max(2000),
  keyEvents: z.array(z.strictObject({ text: z.string().max(500), factRef: FactRefSchema })).max(50),
  openTasks: z
    .array(
      z.strictObject({
        station: z.string().max(200),
        description: z.string().max(500),
        priority: z.enum(TASK_PRIORITIES),
        factRef: FactRefSchema,
      }),
    )
    .max(50),
});
export type EditableDraft = z.infer<typeof EditableDraftSchema>;

export interface ReviewState {
  status: ReviewStatus;
  draft: EditableDraft;
  /** The generated draft, used to detect edits. */
  original: EditableDraft;
  rejectReason: string;
  /** HND-07: time and OEE target recorded when the supervisor approved. */
  approvedAt?: string;
  approvedTarget?: number;
}

export function startReview(generated: HandoverDraft): ReviewState {
  const copy = structuredClone(generated) as EditableDraft;
  return { status: "draft", draft: copy, original: structuredClone(copy), rejectReason: "" };
}

export function isReadOnly(state: ReviewState): boolean {
  return state.status !== "draft";
}

export function hasEdits(state: ReviewState): boolean {
  return JSON.stringify(state.draft) !== JSON.stringify(state.original);
}

export type ApprovalProblem = "summary-empty" | "task-empty";

export function approvalProblems(draft: EditableDraft): ApprovalProblem[] {
  const problems: ApprovalProblem[] = [];
  if (draft.summary.trim() === "") problems.push("summary-empty");
  if (draft.openTasks.some((task) => task.description.trim() === "")) problems.push("task-empty");
  return problems;
}

function editable(state: ReviewState): boolean {
  return state.status === "draft";
}

export function editSummary(state: ReviewState, summary: string): ReviewState {
  if (!editable(state)) return state;
  return { ...state, draft: { ...state.draft, summary } };
}

export function editKeyEvent(state: ReviewState, index: number, text: string): ReviewState {
  if (!editable(state)) return state;
  const keyEvents = state.draft.keyEvents.map((event, i) =>
    i === index ? { ...event, text } : event,
  );
  return { ...state, draft: { ...state.draft, keyEvents } };
}

export function editTask(
  state: ReviewState,
  index: number,
  patch: Partial<Pick<EditableDraft["openTasks"][number], "station" | "description" | "priority">>,
): ReviewState {
  if (!editable(state)) return state;
  const openTasks = state.draft.openTasks.map((task, i) =>
    i === index ? { ...task, ...patch } : task,
  );
  return { ...state, draft: { ...state.draft, openTasks } };
}

export function addTask(state: ReviewState): ReviewState {
  if (!editable(state) || state.draft.openTasks.length >= 50) return state;
  const task = { station: "", description: "", priority: "medium" as const, factRef: "shift" };
  return { ...state, draft: { ...state.draft, openTasks: [...state.draft.openTasks, task] } };
}

export function deleteTask(state: ReviewState, index: number): ReviewState {
  if (!editable(state)) return state;
  return {
    ...state,
    draft: { ...state.draft, openTasks: state.draft.openTasks.filter((_, i) => i !== index) },
  };
}

export function moveTask(state: ReviewState, index: number, direction: -1 | 1): ReviewState {
  const target = index + direction;
  if (!editable(state) || index < 0 || target < 0 || target >= state.draft.openTasks.length)
    return state;
  const openTasks = [...state.draft.openTasks];
  const a = openTasks[index];
  const b = openTasks[target];
  if (!a || !b) return state;
  openTasks[index] = b;
  openTasks[target] = a;
  return { ...state, draft: { ...state.draft, openTasks } };
}

export function approve(
  state: ReviewState,
  approval?: { at: Date; targetPercent: number },
): ReviewState {
  if (!editable(state) || approvalProblems(state.draft).length > 0) return state;
  return {
    ...state,
    status: "approved",
    rejectReason: "",
    ...(approval
      ? { approvedAt: approval.at.toISOString(), approvedTarget: approval.targetPercent }
      : {}),
  };
}

export function reject(state: ReviewState, reason: string): ReviewState {
  if (!editable(state)) return state;
  return { ...state, status: "rejected", rejectReason: reason.trim().slice(0, 500) };
}

/** Returns an approved or rejected handover to draft status; it needs a new approval. */
export function reopen(state: ReviewState): ReviewState {
  if (state.status === "draft") return state;
  const next: ReviewState = { ...state, status: "draft", rejectReason: "" };
  delete next.approvedAt;
  delete next.approvedTarget;
  return next;
}
