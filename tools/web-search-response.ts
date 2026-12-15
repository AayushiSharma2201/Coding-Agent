export type WebSearchAnswer = {
  answer: string;
  citations: string[];
};

export function parseWebSearchResponse(body: unknown): WebSearchAnswer | undefined {
  if (body === null || typeof body !== "object") return undefined;
  const root = body as Record<string, unknown>;
  const texts: string[] = [];
  const citations: string[] = [];

  if (Array.isArray(root.citations)) {
    for (const citation of root.citations) {
      if (typeof citation === "string") citations.push(citation);
    }
  }

  if (!Array.isArray(root.output)) {
    return texts.length === 0 ? undefined : { answer: texts.join("\n"), citations: unique(citations) };
  }

  for (const item of root.output) {
    if (item === null || typeof item !== "object") continue;
    const message = item as Record<string, unknown>;
    if (message.type !== "message" || !Array.isArray(message.content)) continue;
    for (const part of message.content) {
      if (part === null || typeof part !== "object") continue;
      const block = part as Record<string, unknown>;
      if (block.type === "output_text" && typeof block.text === "string") texts.push(block.text);
      if (!Array.isArray(block.annotations)) continue;
      for (const annotation of block.annotations) {
        if (annotation === null || typeof annotation !== "object") continue;
        const url = (annotation as Record<string, unknown>).url;
        if (typeof url === "string") citations.push(url);
      }
    }
  }

  const answer = texts.join("\n").trim();
  if (answer.length === 0) return undefined;
  return { answer, citations: unique(citations) };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
