export type GraphAction = "extract" | "update" | "query";

const SOURCE_EXTENSIONS = new Set([
  ".py",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".go",
  ".rs",
  ".java",
  ".c",
  ".cpp",
  ".rb",
  ".cs",
  ".kt",
  ".scala",
  ".php",
]);

export const SKIP_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "graphify-out",
  "dist",
  "build",
  ".agent-serve",
]);

export function isSourceFile(filePath: string): boolean {
  const dot = filePath.lastIndexOf(".");
  if (dot < 0) return false;
  return SOURCE_EXTENSIONS.has(filePath.slice(dot).toLowerCase());
}

export function planGraphAction(input: {
  graphExists: boolean;
  graphMtimeMs: number;
  newestSourceMtimeMs: number;
}): GraphAction {
  if (!input.graphExists) return "extract";
  if (input.newestSourceMtimeMs > input.graphMtimeMs) return "update";
  return "query";
}
