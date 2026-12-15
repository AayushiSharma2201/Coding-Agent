import editCodeTool, { editCodeDescription } from "./edit_code.js";
import findTool, { findDescription } from "./find.js";
import readTool, { readDescription } from "./read.js";
import webSearchTool, { WEB_SEARCH_MODEL, webSearchDescription } from "./web_search.js";
import writeTool, { writeDescription } from "./write.js";

export { WEB_SEARCH_MODEL, editCodeDescription, findDescription, readDescription, webSearchDescription, writeDescription };
export { editCodeTool, findTool, readTool, webSearchTool, writeTool };

export const prdTools = [
  { name: "read", description: readDescription, tool: readTool },
  { name: "write", description: writeDescription, tool: writeTool },
  { name: "web_search", description: webSearchDescription, tool: webSearchTool },
  { name: "find", description: findDescription, tool: findTool },
  { name: "edit_code", description: editCodeDescription, tool: editCodeTool },
] as const;
