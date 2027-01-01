import { z } from "zod";
import { EditableDraftSchema, REVIEW_STATUSES, type ReviewState } from "./review";
import { AuditLogSchema, type AuditEntry } from "./auditLog";
import { MAX_TARGET_PERCENT, MIN_TARGET_PERCENT } from "./facts";

export const STORAGE_KEY = "shift-handover.current";
export const STORAGE_VERSION = 2;

export interface SavedHandover {
  fileName: string;
  csvText: string;
  review: ReviewState;
  audit: AuditEntry[];
}

const ReviewSchema = z.strictObject({
  status: z.enum(REVIEW_STATUSES),
  draft: EditableDraftSchema,
  original: EditableDraftSchema,
  rejectReason: z.string().max(500),
  approvedAt: z.string().min(1).max(100).optional(),
  approvedTarget: z.number().min(MIN_TARGET_PERCENT).max(MAX_TARGET_PERCENT).optional(),
});

const SavedSchema = z.strictObject({
  version: z.literal(STORAGE_VERSION),
  fileName: z.string().max(300),
  csvText: z.string().max(2_500_000),
  review: ReviewSchema,
  audit: AuditLogSchema.default([]),
});

const Version1Schema = z.strictObject({
  version: z.literal(1),
  fileName: z.string().max(300),
  csvText: z.string().max(2_500_000),
  review: ReviewSchema,
});

/** Older saved shape (version 0): the review fields at the top level, without a version. */
const LegacySchema = z.object({
  fileName: z.string().max(300),
  csvText: z.string().max(2_500_000),
  status: z.enum(REVIEW_STATUSES),
  draft: EditableDraftSchema,
  original: EditableDraftSchema,
  rejectReason: z.string().max(500).optional(),
});

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Parses saved text, migrating older versions. Returns null when nothing usable is saved. */
export function parseSaved(raw: string | null): SavedHandover | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const current = SavedSchema.safeParse(data);
  if (current.success) {
    const { fileName, csvText, review, audit } = current.data;
    return { fileName, csvText, review, audit };
  }
  const previous = Version1Schema.safeParse(data);
  if (previous.success) {
    const { fileName, csvText, review } = previous.data;
    return { fileName, csvText, review, audit: [] };
  }
  if (
    typeof data === "object" &&
    data !== null &&
    !("version" in data && (data as { version: unknown }).version !== 0)
  ) {
    const legacy = LegacySchema.safeParse(data);
    if (legacy.success) {
      const l = legacy.data;
      return {
        fileName: l.fileName,
        csvText: l.csvText,
        review: {
          status: l.status,
          draft: l.draft,
          original: l.original,
          rejectReason: l.rejectReason ?? "",
        },
        audit: [],
      };
    }
  }
  return null;
}

export function loadSaved(): SavedHandover | null {
  const store = storage();
  if (!store) return null;
  try {
    return parseSaved(store.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Saves the current handover. Returns false when saving fails; the caller keeps its state. */
export function saveHandover(saved: SavedHandover): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        fileName: saved.fileName,
        csvText: saved.csvText,
        review: saved.review,
        audit: saved.audit,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
