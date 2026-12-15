import * as z from "zod/v4";

export const handoffKinds = ["product-spec", "backend-plan"] as const;

export const handoffKindSchema = z.enum(handoffKinds);

export type HandoffKind = z.infer<typeof handoffKindSchema>;

export type HandoffRecord = {
  kind: HandoffKind;
  title: string;
  body: string;
  updatedAt: string;
};

const MAX_TITLE = 200;
const MAX_BODY = 20_000;

export function handoffKey(sessionId: string, kind: HandoffKind): string {
  return `session:${sessionId}:handoff:${kind}`;
}

export function titleError(title: string): string | undefined {
  if (title.trim().length === 0) return "title is empty";
  if (title.length > MAX_TITLE) return `title exceeds ${MAX_TITLE} characters`;
  return undefined;
}

export function bodyError(body: string): string | undefined {
  if (body.trim().length === 0) return "body is empty";
  if (body.length > MAX_BODY) return `body exceeds ${MAX_BODY} characters`;
  return undefined;
}

export function parseHandoff(value: unknown, kind: HandoffKind): HandoffRecord | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (record.kind !== kind) return undefined;
  if (typeof record.title !== "string" || typeof record.body !== "string") return undefined;
  if (typeof record.updatedAt !== "string") return undefined;
  return {
    kind,
    title: record.title,
    body: record.body,
    updatedAt: record.updatedAt,
  };
}
