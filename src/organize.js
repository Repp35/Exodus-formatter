import {
  childrenWithoutComments, declarationParts, descendants, isConfigName, listParts, replaceEdits, singleTable,
} from "./syntax.js";

const scalarTypes = new Set(["nil", "true", "false", "number", "string"]);
const decimal = /^(?:\d[\d_]*(?:\.[\d_]*)?|\.[\d_]+)(?:e[+-]?[\d_]+)?$/i;

function isScalar(node) {
  if (!node) return false;
  if (node.type === "string") return !node.text.startsWith("`");
  if (node.type === "unary_expression") {
    return node.firstChild?.type === "-" && node.childForFieldName("operand")?.type === "number";
  }
  return scalarTypes.has(node.type);
}

function literalTable(table) {
  return childrenWithoutComments(table).every((field) => {
    const key = field.childForFieldName("name");
    const value = field.childForFieldName("value");
    return field.type === "field" && (!key || (field.firstChild.type !== "[" && key.type === "identifier") || isScalar(key)) &&
      (value?.type === "table_constructor" ? literalTable(value) : isScalar(value));
  });
}

function plainLocal(node) {
  const parts = declarationParts(node);
  if (!parts?.names.length || node.text.includes("--")) return;
  if (
    parts.variables.children.some((child) => !["identifier", ","].includes(child.type)) ||
    parts.values.some((value) => !isScalar(value)) ||
    (parts.values.length && parts.names.length !== parts.values.length)
  ) return;
  return { names: parts.names.map((name) => name.text), values: parts.values.map((value) => value.text) };
}

function configField(node, name) {
  if (node.type !== "assignment_statement" || node.text.includes("--")) return;
  const { names, values } = listParts(node);
  const [target] = names;
  const [value] = values;
  if (
    names.length !== 1 || values.length !== 1 || target.type !== "dot_index_expression" ||
    target.childForFieldName("table")?.type !== "identifier" ||
    target.childForFieldName("table").text !== name ||
    !isScalar(value) || value.type === "nil"
  ) return;
  const field = target.childForFieldName("field")?.text;
  if (field) return { field, value: value.text };
}

function collectUnits(nodes, options) {
  const units = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const config = singleTable(node);
    const unit = { first: node, last: node, text: node.text };
    if (config && isConfigName(config.name, options.configNames)) {
      unit.config = true;
      if (options.organizeConfig && literalTable(config.table)) {
        unit.names = [config.name];
        if (childrenWithoutComments(config.table).length === 0 && !config.table.text.includes("--")) {
          const fields = new Map();
          while (index + 1 < nodes.length) {
            const next = nodes[index + 1];
            const following = nodes[index + 2];
            if (following?.type === "comment" && following.startPosition.row === next.endPosition.row) break;
            const entry = configField(next, config.name);
            if (!entry || fields.has(entry.field)) break;
            fields.set(entry.field, entry.value);
            unit.last = next;
            index++;
          }
          if (fields.size) {
            const entries = Array.from(fields, ([field, value]) => `  ${field} = ${value},`);
            unit.text = [`local ${config.name} = {`, ...entries, "}"].join("\n");
          }
        }
      }
    } else {
      const plain = plainLocal(node);
      if (plain) Object.assign(unit, plain);
    }
    units.push(unit);
  }
  return units;
}

function emitRun(run, options) {
  const names = run.flatMap((unit) => unit.names);
  const unique = new Set(names).size === names.length;
  const ordered = unique && options.organizeConfig
    ? [...run.filter((unit) => !unit.config), ...run.filter((unit) => unit.config)]
    : run;
  const lines = [];
  let pending;
  for (const unit of ordered) {
    if (unit.config || !options.mergeLocals || !unique) {
      pending = undefined;
      lines.push(unit.text);
      continue;
    }
    if (pending && Boolean(pending.values.length) === Boolean(unit.values.length)) {
      const names = [...pending.names, ...unit.names];
      const values = [...pending.values, ...unit.values];
      const line = `local ${names.join(", ")}${values.length ? ` = ${values.join(", ")}` : ""}`;
      if (!line.includes("\n") && line.length <= options.columnWidth) {
        pending = { names, values };
        lines[lines.length - 1] = line;
        continue;
      }
    }
    pending = unit;
    lines.push(unit.text);
  }
  return lines.join("\n");
}

export function organize(source, root, options) {
  if (!options.organizeConfig && !options.mergeLocals) return source;
  const nodes = root.namedChildren;
  const edits = [];
  let runStart = -1;
  const units = collectUnits(nodes, options);
  let inDeclarations = true;
  for (let index = 0; index <= units.length; index++) {
    const unit = units[index];
    if (inDeclarations && unit?.names) {
      if (runStart === -1) runStart = index;
      continue;
    }
    if (runStart !== -1) {
      const run = units.slice(runStart, index);
      const start = run[0].first.startIndex;
      const end = run.at(-1).last.endIndex;
      if (run.length > 1 || run[0].text !== run[0].first.text) {
        edits.push({ start, end, text: emitRun(run, options) });
      }
      runStart = -1;
    }
    if (unit?.first.type === "comment" || unit?.first.type === "variable_declaration") continue;
    inDeclarations = false;
    if (unit && unit.last.id !== unit.first.id) {
      edits.push({ start: unit.first.startIndex, end: unit.last.endIndex, text: unit.text });
    }
  }
  return replaceEdits(source, edits);
}

function literalNumber(node) {
  if (node?.type === "unary_expression" && node.firstChild?.type === "-") {
    return -literalNumber(node.childForFieldName("operand"));
  }
  if (node?.type !== "number" || !decimal.test(node.text)) return NaN;
  return Number(node.text.replaceAll("_", ""));
}

function arithmeticCost(node, numeric) {
  if (!node) return -1;
  if (Number.isFinite(literalNumber(node)) || (node.type === "identifier" && numeric.has(node.text))) return 0;
  if (node.type === "parenthesized_expression") return arithmeticCost(childrenWithoutComments(node)[0], numeric);
  if (node.type !== "binary_expression") return -1;
  const left = node.childForFieldName("left");
  const right = node.childForFieldName("right");
  const operator = node.children.find((child) => !child.isNamed);
  if (!operator || !["+", "-", "*", "/", "//", "%", "^"].includes(operator.type)) return -1;
  const leftCost = arithmeticCost(left, numeric);
  const rightCost = arithmeticCost(right, numeric);
  return leftCost < 0 || rightCost < 0 ? -1 : leftCost + rightCost + 1;
}

function numericWork(loop) {
  const clause = loop.childForFieldName("clause");
  const body = loop.childForFieldName("body");
  if (clause?.type !== "for_numeric_clause" || !body) return 0;
  const start = literalNumber(clause.childForFieldName("start"));
  const end = literalNumber(clause.childForFieldName("end"));
  const stepNode = clause.childForFieldName("step");
  const step = stepNode ? literalNumber(stepNode) : 1;
  const iterations = Math.floor((end - start) / step) + 1;
  if (!Number.isSafeInteger(iterations) || iterations < 10_000) return 0;

  const numeric = new Set();
  const seen = new Set();
  for (let previous = loop.previousNamedSibling; previous; previous = previous.previousNamedSibling) {
    if (previous.type === "comment") continue;
    const local = plainLocal(previous);
    if (!local || local.values.length !== local.names.length) break;
    for (let index = local.names.length - 1; index >= 0; index--) {
      const name = local.names[index];
      if (!seen.has(name) && decimal.test(local.values[index])) numeric.add(name);
      seen.add(name);
    }
  }
  numeric.add(clause.childForFieldName("name").text);
  let cost = 0;
  for (const statement of childrenWithoutComments(body)) {
    const declaration = declarationParts(statement);
    const update = statement.type === "update_statement";
    if (!declaration && !update && statement.type !== "assignment_statement") return 0;
    const { names, values } = declaration ?? listParts(statement);
    if (names.length !== 1 || values.length !== 1 || names[0].type !== "identifier") return 0;
    const name = names[0].text;
    if (!declaration && !numeric.has(name)) return 0;
    const expressionCost = arithmeticCost(values[0], numeric);
    if (expressionCost < 0 || (update && !statement.children.some(
      (child) => ["+=", "-=", "*=", "/=", "//=", "%=", "^="].includes(child.type),
    ))) return 0;
    numeric.add(name);
    cost += expressionCost + Number(update);
  }
  return iterations * cost;
}

export function hasNativeWork(root, minimum) {
  for (const node of descendants(root, new Set(["comment", "string"]))) {
    if (node.type === "for_statement" && numericWork(node) >= minimum) return true;
  }
  return false;
}
