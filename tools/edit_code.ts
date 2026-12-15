import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { defineTool } from "@grok/agent-sdk/tools";
import ts from "typescript";
import * as z from "zod/v4";
import { WorkspacePathError, resolveWorkspacePath } from "./workspace-path.js";

export const editCodeDescription =
  "Edit an existing TypeScript or JavaScript file through the AST. Use this to replace a function, insert a function, or add an import. Use write for a new file or for any file that is not TypeScript or JavaScript.";

const MAX_BYTES = 500_000;

const inputSchema = z.object({
  path: z.string().describe("Workspace-relative path of an existing source file."),
  kind: z.enum(["replace-function", "insert-function", "add-import"]),
  name: z.string().optional().describe("Function or method name for replace-function and insert-function."),
  code: z.string().optional().describe("Full function source for replace-function and insert-function."),
  importFrom: z.string().optional().describe("Module specifier for add-import, such as node:fs."),
  importNames: z.array(z.string()).optional().describe("Named imports to add."),
});

export type EditCodeResult =
  | { edited: true; path: string; kind: string }
  | { edited: false; path: string; error: string }
  | { edited: false; path: string; dryRun: true };

type EditInput = z.infer<typeof inputSchema>;

export default defineTool({
  description: editCodeDescription,
  inputSchema,
  effect: "write",
  dryRunResult: ({ path: requested }) => ({
    edited: false,
    path: requested.trim(),
    dryRun: true,
  }),
  async execute(input, ctx): Promise<EditCodeResult> {
    const displayPath = input.path.trim();
    const kind = scriptKind(displayPath);
    if (kind === undefined) {
      return { edited: false, path: displayPath, error: "edit_code accepts TypeScript and JavaScript files" };
    }

    let absolute: string;
    try {
      absolute = await resolveWorkspacePath(ctx.workspaceDir, input.path);
    } catch (error) {
      if (error instanceof WorkspacePathError) return { edited: false, path: displayPath, error: error.message };
      throw error;
    }

    let original: string;
    try {
      const info = await readFile(absolute);
      if (info.byteLength > MAX_BYTES) {
        return { edited: false, path: displayPath, error: `file exceeds ${MAX_BYTES} bytes` };
      }
      if (info.includes(0)) return { edited: false, path: displayPath, error: "file is not UTF-8 text" };
      original = info.toString("utf8");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return { edited: false, path: displayPath, error: "file not found" };
      throw error;
    }

    const sourceFile = ts.createSourceFile(displayPath, original, ts.ScriptTarget.Latest, true, kind);
    const next = applyEdit(original, sourceFile, kind, input);
    if (typeof next !== "string") return { edited: false, path: displayPath, error: next.error };
    if (next === original) return { edited: true, path: displayPath, kind: input.kind };

    if (hasParseError(displayPath, next, kind)) {
      return { edited: false, path: displayPath, error: "edit did not parse" };
    }

    await writeFile(absolute, next, "utf8");
    return { edited: true, path: displayPath, kind: input.kind };
  },
});

function applyEdit(
  original: string,
  sourceFile: ts.SourceFile,
  kind: ts.ScriptKind,
  input: EditInput,
): string | { error: string } {
  if (input.kind === "add-import") return addImport(original, sourceFile, input);
  const name = input.name?.trim() ?? "";
  const code = input.code?.trim() ?? "";
  if (name.length === 0) return { error: "name is required" };
  if (code.length === 0) return { error: "code is required" };
  if (!parsesAs(code, kind)) return { error: "code did not parse" };

  const matches = findFunctions(sourceFile, name);
  if (input.kind === "insert-function") {
    if (matches.length > 0) return { error: `${name} already exists` };
    return `${original.trimEnd()}\n\n${code}\n`;
  }
  if (matches.length === 0) return { error: `${name} was not found` };
  if (matches.length > 1) return { error: `${name} is declared ${matches.length} times` };
  const node = matches[0];
  if (node === undefined) return { error: `${name} was not found` };
  const start = node.getStart(sourceFile, false);
  const end = node.getEnd();
  return original.slice(0, start) + code + original.slice(end);
}

function addImport(original: string, sourceFile: ts.SourceFile, input: EditInput): string | { error: string } {
  const moduleName = input.importFrom?.trim() ?? "";
  const names = (input.importNames ?? []).map((name) => name.trim()).filter((name) => name.length > 0);
  if (moduleName.length === 0 || names.length === 0) return { error: "importFrom and importNames are required" };

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (statement.moduleSpecifier.text !== moduleName) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    const present = new Set(bindings.elements.map((element) => element.name.text));
    const missing = names.filter((name) => !present.has(name));
    if (missing.length === 0) return original;
    const last = bindings.elements[bindings.elements.length - 1];
    if (last === undefined) {
      const brace = original.indexOf("{", statement.getStart(sourceFile));
      if (brace < 0) return { error: "import has no named bindings" };
      return original.slice(0, brace + 1) + missing.join(", ") + original.slice(brace + 1);
    }
    const at = last.getEnd();
    return original.slice(0, at) + `, ${missing.join(", ")}` + original.slice(at);
  }

  const line = `import { ${names.join(", ")} } from ${JSON.stringify(moduleName)};\n`;
  let at = 0;
  if (original.startsWith("#!")) {
    const newline = original.indexOf("\n");
    at = newline < 0 ? original.length : newline + 1;
  }
  const imports = sourceFile.statements.filter(ts.isImportDeclaration);
  const lastImport = imports[imports.length - 1];
  if (lastImport !== undefined) at = lastImport.getEnd();
  const prefix = original.slice(0, at);
  const suffix = original.slice(at);
  const lead = prefix.length > 0 && !prefix.endsWith("\n") ? "\n" : "";
  return `${prefix}${lead}${line}${suffix.startsWith("\n") ? suffix.slice(1) : suffix}`;
}

function findFunctions(sourceFile: ts.SourceFile, name: string): ts.Node[] {
  const matches: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) matches.push(node);
    if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) matches.push(node);
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name) continue;
        const value = declaration.initializer;
        if (value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) matches.push(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return matches;
}

function parsesAs(code: string, kind: ts.ScriptKind): boolean {
  return !hasParseError("snippet.ts", code, kind);
}

function hasParseError(fileName: string, text: string, script: ts.ScriptKind): boolean {
  const options: ts.CompilerOptions = {
    allowJs: true,
    noEmit: true,
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.Latest,
  };
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) => {
    if (file === fileName) return ts.createSourceFile(file, text, languageVersion, true, script);
    return read(file, languageVersion, onError, shouldCreateNewSourceFile);
  };
  const program = ts.createProgram({ rootNames: [fileName], options, host });
  return program.getSyntacticDiagnostics().some((diagnostic) => diagnostic.file?.fileName === fileName);
}

function scriptKind(filePath: string): ts.ScriptKind | undefined {
  switch (path.extname(filePath).toLowerCase()) {
    case ".ts":
    case ".mts":
    case ".cts":
      return ts.ScriptKind.TS;
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".js":
    case ".mjs":
    case ".cjs":
      return ts.ScriptKind.JS;
    case ".jsx":
      return ts.ScriptKind.JSX;
    default:
      return undefined;
  }
}
