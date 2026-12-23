import { childrenWithoutComments, descendants, isConfigName, replaceEdits, singleTable } from "./syntax.js";

const title = /^--\s+\[\[.*\]\]\s*$/u;
const directive = /^--!(\S+)/u;
const blockComment = /^--\[(=*)\[([\s\S]*)\]\1\]$/u;
const banner = /^(?:[-_=<>]{2,}\s*)|(?:\s*[-_=<>]{2,})$/gu;
const decorations = /^(?:[-_=<>/]{2,}\s*)+|(?:\s*[-_=<>/]{2,})+$/gu;
const heading = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _/-]*$/u;
const shortHeading = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*(?:\s*\/\s*[\p{L}\p{N}][\p{L}\p{N}\p{M}_ -]*)*$/u;
const commentOrString = new Set(["comment", "string", "interpolated_string"]);
const controlledDirectives = new Set(["strict", "nonstrict", "nocheck", "native"]);

function lineStart(source, index) {
  return source.lastIndexOf("\n", index - 1) + 1;
}

function standalone(source, comment) {
  const start = comment.startIndex;
  return /^[ \t]*$/.test(source.slice(lineStart(source, start), start));
}

function sectionName(source, comment, text) {
  if (!standalone(source, comment) || /^\[|^\/{2}/u.test(text)) return;
  const explicit = text.match(/^(?:section|se[çc][ãa]o)\s*:\s*(.+)$/iu);
  const cleaned = text.replace(banner, "").trim();
  const name = (explicit?.[1] ?? cleaned).trim();
  const decorated = cleaned !== text;
  if (!heading.test(name) || name.length > 90) return;
  const starts = lineStart(source, comment.startIndex);
  const previousLine = starts > 0 ? source.slice(lineStart(source, starts - 1), starts - 1) : "";
  if (explicit || decorated || shortHeading.test(name) || !previousLine.trim()) return name;
}

function explanation(text) {
  return text.trim().replace(/^\[\s+|\s+\]$/gu, "").replace(decorations, "").trim();
}

export function normalizeComments(source, root, options) {
  const directives = [];
  const edits = [];
  let hadNative = false;
  const leading = new Set();
  for (const node of root.namedChildren) {
    if (node.type !== "comment") break;
    leading.add(node.id);
  }

  for (const node of descendants(root, commentOrString)) {
    if (node.type !== "comment") continue;
    const raw = node.text;
    const name = raw.match(directive)?.[1];
    if (leading.has(node.id) && (name || title.test(raw))) {
      if (name === "native") hadNative = true;
      if (name && !controlledDirectives.has(name)) directives.push(raw.trimEnd());
      edits.push({ start: node.startIndex, end: node.endIndex, text: "" });
      continue;
    }
    if (name) continue;

    const block = raw.match(blockComment);
    const text = (block ? block[2] : raw.slice(2)).trim();
    const section = block ? undefined : sectionName(source, node, text);
    let replacement = block ? " " : "";
    if (section) {
      replacement = `-- ${section}`;
    } else if (options.comments === "keep" && text) {
      const lines = text.split(/\r?\n/u).map(explanation).filter(Boolean);
      const comment = lines.map((line) => `-- [ ${line} ]`).join("\n");
      replacement = block && comment ? `\n${comment}\n` : comment;
    }
    if (replacement !== raw) edits.push({ start: node.startIndex, end: node.endIndex, text: replacement });
  }

  return { source: replaceEdits(source, edits), directives: [...new Set(directives)], hadNative };
}

function isSection(node, source) {
  return node?.type === "comment" && /^-- [^[]/u.test(node.text) && standalone(source, node);
}

function formatHeading(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
}

export function addSections(source, root, options) {
  if (options.sections !== "auto") return source;
  const edits = [];
  const nodes = root.namedChildren;
  let activeConfig = false;
  let authoredSection = false;

  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (isSection(node, source)) {
      authoredSection = true;
      activeConfig = false;
      continue;
    }
    if (node.type === "comment") continue;
    const config = singleTable(node);
    const recognized = config && isConfigName(config.name, options.configNames);
    const previous = nodes[index - 1];
    let name;
    if (recognized && !activeConfig && !isSection(previous, source)) {
      name = "config";
    } else if (!authoredSection && node.type === "function_declaration") {
      const body = node.childForFieldName("body");
      const functionName = node.childForFieldName("name");
      if (childrenWithoutComments(body).length >= 3 && functionName) {
        const label = formatHeading(functionName.text).replace(/[.:]/g, " / ");
        if (heading.test(label)) name = label;
      }
    }
    if (name) {
      const prefix = standalone(source, node) ? "" : "\n";
      edits.push({ start: node.startIndex, end: node.startIndex, text: `${prefix}-- ${name}\n` });
    }
    activeConfig = Boolean(recognized);
  }
  return replaceEdits(source, edits);
}

export function compactLayout(source, root, options) {
  const lines = source.split("\n");
  const protectedRows = new Set();
  const blankBefore = new Set();

  for (const node of descendants(root, commentOrString)) {
    if (commentOrString.has(node.type)) {
      for (let row = node.startPosition.row + 1; row <= node.endPosition.row; row++) protectedRows.add(row);
    }
    if (isSection(node, source)) blankBefore.add(node.startPosition.row);
  }

  const statements = childrenWithoutComments(root);
  const last = statements.at(-1);
  if (last?.type === "return_statement") blankBefore.add(last.startPosition.row);
  const nodes = root.namedChildren;
  for (let index = 0; index < nodes.length - 1; index++) {
    const config = singleTable(nodes[index]);
    const next = nodes[index + 1];
    const nextConfig = singleTable(next);
    if (config && isConfigName(config.name, options.configNames) &&
        !(nextConfig && isConfigName(nextConfig.name, options.configNames)) &&
        next.startPosition.row > nodes[index].endPosition.row) {
      blankBefore.add(next.startPosition.row);
    }
    if (nextConfig && isConfigName(nextConfig.name, options.configNames) && !config &&
        nodes[index].type === "variable_declaration") {
      blankBefore.add(next.startPosition.row);
    }
  }

  const output = [];
  for (let row = 0; row < lines.length; row++) {
    if (!protectedRows.has(row)) {
      if (!lines[row].trim()) continue;
      if (blankBefore.has(row) && output.length && output.at(-1) !== "") output.push("");
    }
    output.push(lines[row]);
  }
  return output.length ? `${output.join("\n")}\n` : "";
}
