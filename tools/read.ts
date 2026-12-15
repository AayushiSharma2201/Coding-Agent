import { open, stat } from "node:fs/promises";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { WorkspacePathError, resolveWorkspacePath } from "./workspace-path.js";

export const readDescription =
  "Read a UTF-8 text file in the workspace. Use this before drafting or revising a PRD when the user points at notes, an existing PRD, or other source material.";

const MAX_BYTES = 200_000;

const inputSchema = z.object({
  path: z.string().describe("Workspace-relative path, such as notes/interview.md."),
});

export type ReadResult =
  | { found: true; path: string; content: string; truncated: boolean }
  | { found: false; path: string; error: string };

export default defineTool({
  description: readDescription,
  inputSchema,
  effect: "read",
  async execute({ path: requested }, ctx): Promise<ReadResult> {
    const displayPath = requested.trim();
    let absolute: string;
    try {
      absolute = await resolveWorkspacePath(ctx.workspaceDir, requested);
    } catch (error) {
      if (error instanceof WorkspacePathError) return { found: false, path: displayPath, error: error.message };
      throw error;
    }

    let info;
    try {
      info = await stat(absolute);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return { found: false, path: displayPath, error: "file not found" };
      throw error;
    }
    if (!info.isFile()) return { found: false, path: displayPath, error: "path is not a file" };

    const file = await open(absolute, "r");
    try {
      const buf = Buffer.alloc(Math.min(info.size, MAX_BYTES));
      const { bytesRead } = await file.read(buf, 0, buf.length, 0);
      const bytes = buf.subarray(0, bytesRead);
      if (bytes.includes(0)) return { found: false, path: displayPath, error: "file is not UTF-8 text" };
      return {
        found: true,
        path: displayPath,
        content: bytes.toString("utf8"),
        truncated: info.size > bytesRead,
      };
    } finally {
      await file.close();
    }
  },
});
