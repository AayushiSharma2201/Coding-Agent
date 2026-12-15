export const PROMPT_LOG_PREFIX = "prompts/";

export const PROMPT_LOG_SCAN_CAP = 500;

export type PromptLogRecord = {
  at: string;
  sessionId: string;
  channelId: string;
  turnId?: string;
  prompt: string;
};

export function promptLogPath(sessionId: string, index: number): string {
  return `${PROMPT_LOG_PREFIX}${sessionId}/${String(index).padStart(8, "0")}.json`;
}

export function parsePromptLog(value: string): PromptLogRecord | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== "object") return undefined;
  const record = parsed as Record<string, unknown>;
  if (typeof record.at !== "string" || typeof record.prompt !== "string") return undefined;
  if (typeof record.sessionId !== "string" || typeof record.channelId !== "string") return undefined;
  if (record.turnId !== undefined && typeof record.turnId !== "string") return undefined;
  return {
    at: record.at,
    sessionId: record.sessionId,
    channelId: record.channelId,
    ...(typeof record.turnId === "string" ? { turnId: record.turnId } : {}),
    prompt: record.prompt,
  };
}
