import { z } from "zod";

export const AUDIT_EVENTS = [
  "file-loaded",
  "draft-created",
  "edit",
  "approved",
  "rejected",
  "reopened",
  "export",
] as const;
export type AuditEvent = (typeof AUDIT_EVENTS)[number];

export const AuditEntrySchema = z.strictObject({
  seq: z.number().int().positive(),
  at: z.string().min(1),
  event: z.enum(AUDIT_EVENTS),
  detail: z.string().max(500),
  before: z.string().max(2000).optional(),
  after: z.string().max(2000).optional(),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const AuditLogSchema = z.array(AuditEntrySchema).max(2000);

/** Appends one entry. The previous entries are copied and never changed. */
export function appendAudit(
  log: readonly AuditEntry[],
  event: AuditEvent,
  detail: string,
  change?: { before: string; after: string },
  now: Date = new Date(),
): AuditEntry[] {
  const entry: AuditEntry = {
    seq: log.length + 1,
    at: now.toISOString(),
    event,
    detail: detail.slice(0, 500),
    ...(change ? { before: change.before.slice(0, 2000), after: change.after.slice(0, 2000) } : {}),
  };
  return [...log.map((item) => ({ ...item })), entry];
}

export function auditDownload(log: readonly AuditEntry[]): string {
  return JSON.stringify({ entries: log }, null, 2);
}
