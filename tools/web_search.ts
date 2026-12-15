import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { parseWebSearchResponse } from "./web-search-response.js";

/** Grok 4.7 is the model that browses the live web through the web_search tool. */
export const WEB_SEARCH_MODEL = "grok-4.7";

export const webSearchDescription =
  "Search the live web with Grok 4.7, which can browse pages. Use this when a PRD needs current facts that are not in the workspace, such as competitors, API behavior, pricing, or regulations. Returns the answer and the source URLs.";

const MAX_DOMAINS = 5;

const inputSchema = z.object({
  query: z.string().describe("The question to answer from current web pages."),
  allowedDomains: z
    .array(z.string())
    .max(MAX_DOMAINS)
    .optional()
    .describe("Only search these domains. Do not combine with excludedDomains."),
  excludedDomains: z
    .array(z.string())
    .max(MAX_DOMAINS)
    .optional()
    .describe("Skip these domains. Do not combine with allowedDomains."),
});

export type WebSearchResult =
  | { ok: true; model: typeof WEB_SEARCH_MODEL; query: string; answer: string; citations: string[] }
  | { ok: false; query: string; error: string };

type WebSearchToolBody = {
  type: "web_search";
  filters?: { allowed_domains: string[] } | { excluded_domains: string[] };
};

export default defineTool({
  description: webSearchDescription,
  inputSchema,
  effect: "read",
  async execute({ query, allowedDomains, excludedDomains }): Promise<WebSearchResult> {
    const asked = query.trim();
    if (asked.length === 0) return { ok: false, query: asked, error: "query is empty" };

    const filters = domainFilters(allowedDomains, excludedDomains);
    if (typeof filters === "string") return { ok: false, query: asked, error: filters };

    const apiKey = process.env.XAI_API_KEY;
    if (apiKey === undefined || apiKey.length === 0) {
      return { ok: false, query: asked, error: "Set XAI_API_KEY to use web_search." };
    }

    const tool: WebSearchToolBody = { type: "web_search" };
    if (filters !== undefined) tool.filters = filters;

    let response: Response;
    try {
      response = await fetch("https://api.x.ai/v1/responses", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: WEB_SEARCH_MODEL,
          input: [
            {
              role: "user",
              content: `Search the web and answer the question. Use only what the pages say. Include the facts, the dates, and the source URLs. Do not write a product requirements document.\n\nQuestion:\n${asked}`,
            },
          ],
          tools: [tool],
        }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "web search request failed";
      return { ok: false, query: asked, error: message };
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      return { ok: false, query: asked, error: apiError(response.status, payload) };
    }

    const parsed = parseWebSearchResponse(payload);
    if (parsed === undefined) return { ok: false, query: asked, error: "web search returned no answer" };
    return {
      ok: true,
      model: WEB_SEARCH_MODEL,
      query: asked,
      answer: parsed.answer,
      citations: parsed.citations,
    };
  },
});

function domainFilters(
  allowed: string[] | undefined,
  excluded: string[] | undefined,
): { allowed_domains: string[] } | { excluded_domains: string[] } | undefined | string {
  const allowedDomains = cleanDomains(allowed);
  const excludedDomains = cleanDomains(excluded);
  if (typeof allowedDomains === "string") return allowedDomains;
  if (typeof excludedDomains === "string") return excludedDomains;
  if (allowedDomains !== undefined && excludedDomains !== undefined) {
    return "Set allowedDomains or excludedDomains, not both.";
  }
  if (allowedDomains !== undefined) return { allowed_domains: allowedDomains };
  if (excludedDomains !== undefined) return { excluded_domains: excludedDomains };
  return undefined;
}

function cleanDomains(domains: string[] | undefined): string[] | undefined | string {
  if (domains === undefined || domains.length === 0) return undefined;
  if (domains.length > MAX_DOMAINS) return `At most ${MAX_DOMAINS} domains.`;
  const cleaned = [];
  for (const domain of domains) {
    const value = domain.trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(value)) return `Invalid domain: ${domain}`;
    cleaned.push(value);
  }
  return cleaned;
}

function apiError(status: number, payload: unknown): string {
  if (payload !== null && typeof payload === "object") {
    const error = (payload as Record<string, unknown>).error;
    if (error !== null && typeof error === "object") {
      const message = (error as Record<string, unknown>).message;
      if (typeof message === "string" && message.length > 0) return message;
    }
  }
  return `web search failed with status ${status}`;
}
