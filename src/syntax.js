import { fileURLToPath } from "node:url";
import { Language, Parser } from "web-tree-sitter";

const initialization = Parser.init();
const parsers = new Map();

export async function getParser(dialect) {
  const language = dialect === "luau" ? "luau" : "lua";
  if (!parsers.has(language)) {
    parsers.set(language, initialization.then(async () => {
      const grammar = language === "luau"
        ? "tree-sitter-luau/tree-sitter-luau.wasm"
        : "@tree-sitter-grammars/tree-sitter-lua/tree-sitter-lua.wasm";
      const parser = new Parser();
      parser.setLanguage(await Language.load(fileURLToPath(import.meta.resolve(grammar))));
      return parser;
    }));
  }
  return parsers.get(language);
}

export function withTree(parser, source, useRoot) {
  const tree = parser.parse(source);
  try {
    return useRoot(tree.rootNode);
  } finally {
    tree.delete();
  }
}

export function* descendants(root, stopAt = new Set()) {
  const cursor = root.walk();
  try {
    do {
      const node = cursor.currentNode;
      if (node.isNamed) yield node;
      if (!stopAt.has(node.type) && cursor.gotoFirstChild()) continue;
      while (!cursor.gotoNextSibling()) {
        if (!cursor.gotoParent()) return;
      }
    } while (true);
  } finally {
    cursor.delete();
  }
}

export function replaceEdits(source, edits) {
  const parts = [];
  let position = 0;
  for (const { start, end, text } of edits.sort((left, right) => left.start - right.start)) {
    if (start < position) throw new Error("Edições de formatação sobrepostas");
    parts.push(source.slice(position, start), text);
    position = end;
  }
  parts.push(source.slice(position));
  return parts.join("");
}

export function childrenWithoutComments(node) {
  return node?.namedChildren.filter((child) => child.type !== "comment") ?? [];
}

export function listParts(node) {
  const variables = node?.namedChildren.find((child) => child.type === "variable_list");
  const expressions = node?.namedChildren.find((child) => child.type === "expression_list");
  return {
    variables,
    names: childrenWithoutComments(variables),
    values: childrenWithoutComments(expressions),
  };
}

export function declarationParts(node) {
  const children = childrenWithoutComments(node);
  if (node.type !== "variable_declaration" || children.length !== 1) return;
  return listParts(children[0].type === "assignment_statement" ? children[0] : node);
}

export function singleTable(node) {
  const declaration = declarationParts(node);
  const name = declaration?.names[0];
  const table = declaration?.values[0];
  if (
    name?.type === "identifier" && declaration.names.length === 1 &&
    table?.type === "table_constructor" && declaration.values.length === 1
  ) return { name: name.text, table };
}

export function isConfigName(name, customNames) {
  if (customNames.includes(name)) return true;
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
  return words.some((word) => /^(?:config|configs|configuration|cfg|settings|options|opts|defaults|tuning|preferences|params)$/.test(word));
}
