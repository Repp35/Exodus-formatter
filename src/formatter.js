import path from "node:path";
import {
  CallParenType, CollapseSimpleStatement, Config, formatCode, IndentType, LuaVersion, OutputVerification, QuoteStyle,
} from "@johnnymorganz/stylua";
import { addSections, compactLayout, normalizeComments } from "./layout.js";
import { hasNativeWork, organize } from "./organize.js";
import { childrenWithoutComments, getParser, withTree } from "./syntax.js";

const luaVersions = {
  lua: LuaVersion.Lua54,
  lua51: LuaVersion.Lua51,
  lua52: LuaVersion.Lua52,
  lua53: LuaVersion.Lua53,
  lua54: LuaVersion.Lua54,
  luajit: LuaVersion.LuaJIT,
  luau: LuaVersion.Luau,
};

const defaults = {
  dialect: "auto",
  extensions: ["lua", "luau"],
  columnWidth: 160,
  indentWidth: 2,
  indent: "spaces",
  quotes: "double",
  collapse: true,
  comments: "strip",
  sections: "auto",
  mergeLocals: true,
  organizeConfig: true,
  configNames: [],
  optimize: 2,
  native: "auto",
  nativeMinOps: 200_000,
};

export function resolveOptions(overrides = {}) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) throw new TypeError("Configuração deve ser um objeto");
  for (const name of Object.keys(overrides)) {
    if (!Object.hasOwn(defaults, name)) throw new TypeError(`Opção desconhecida: ${name}`);
  }
  const options = { ...defaults, ...overrides };
  const choices = {
    dialect: ["auto", ...Object.keys(luaVersions)],
    indent: ["spaces", "tabs"],
    quotes: ["double", "single", "auto"],
    comments: ["strip", "keep"],
    sections: ["auto", "keep"],
    native: ["auto", "keep", "never", "always"],
    optimize: [0, 1, 2, null],
  };
  for (const [name, allowed] of Object.entries(choices)) {
    if (!allowed.includes(options[name])) throw new TypeError(`${name} deve ser: ${allowed.map(String).join(", ")}`);
  }
  for (const [name, min, max] of [["columnWidth", 40, 400], ["indentWidth", 1, 16], ["nativeMinOps", 1, Number.MAX_SAFE_INTEGER]]) {
    if (!Number.isSafeInteger(options[name]) || options[name] < min || options[name] > max) {
      throw new TypeError(`${name} deve ser um inteiro entre ${min} e ${max}`);
    }
  }
  for (const name of ["collapse", "mergeLocals", "organizeConfig"]) {
    if (typeof options[name] !== "boolean") throw new TypeError(`${name} deve ser true ou false`);
  }
  if (!Array.isArray(options.configNames) || options.configNames.some((name) => typeof name !== "string" || !name)) {
    throw new TypeError("configNames deve conter nomes de variáveis");
  }
  if (!Array.isArray(options.extensions) || !options.extensions.length ||
      options.extensions.some((ext) => typeof ext !== "string" || !/^(?:\*|(?:\.?[a-z0-9_-]+)?)$/iu.test(ext))) {
    throw new TypeError('extensions deve conter extensões, "" para arquivos sem extensão ou "*" para todas');
  }
  return options;
}

function dialectFor(filename, dialect) {
  return dialect === "auto" ? (path.extname(filename).toLowerCase() === ".luau" ? "luau" : "lua") : dialect;
}

function style(source, dialect, options) {
  const config = Config.new();
  config.syntax = luaVersions[dialect];
  config.column_width = options.columnWidth;
  config.indent_width = options.indentWidth;
  config.indent_type = options.indent === "tabs" ? IndentType.Tabs : IndentType.Spaces;
  config.call_parentheses = CallParenType.Input;
  config.collapse_simple_statement = options.collapse ? CollapseSimpleStatement.Always : CollapseSimpleStatement.Never;
  config.quote_style = {
    double: QuoteStyle.ForceDouble,
    single: QuoteStyle.ForceSingle,
    auto: QuoteStyle.AutoPreferDouble,
  }[options.quotes];
  try {
    return formatCode(source, config, null, OutputVerification.Full);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("error parsing:")) throw new SyntaxError(message);
    throw new Error(message);
  }
}

function fileTitle(filename) {
  const name = filename.split(/[\\/]/u).at(-1);
  return name.replace(/\.[^.]+$/u, "").replace(/[\r\n\t_-]+/gu, " ")
    .replace(/\[\[|\]\]/gu, "").replace(/ {2,}/gu, " ").trim() || "script";
}

async function formatDialect(source, filename, dialect, options, detect) {
  const parser = await getParser(dialect);
  const shebang = source.match(/^#![^\r\n]*(?:\r?\n|$)/u)?.[0] ?? "";
  const body = source.slice(shebang.length);
  const luaShebang = /\b(?:luau|luajit|lua[\d.]*)\b/u.test(shebang);
  if (detect && shebang && !luaShebang) return;

  const original = withTree(parser, body, (root) => ({
    ...normalizeComments(body, root, options),
    structural: !root.hasError,
    hasCode: childrenWithoutComments(root).some((node) => node.type !== "empty_statement"),
  }));
  if (detect && original.structural && !original.hasCode && !luaShebang) return;
  let normalized = original.source;
  if (!original.structural) {
    // StyLua supports syntax beyond the secondary grammar. Verify the original before using CST comment spans.
    style(body, dialect, options);
  } else {
    normalized = withTree(parser, normalized, (root) => root.hasError ? normalized : organize(normalized, root, options));
    normalized = withTree(parser, normalized, (root) => root.hasError ? normalized : addSections(normalized, root, options));
  }
  const formatBody = (input) => {
    const formatted = style(input, dialect, options);
    return withTree(parser, formatted, (root) => ({
      compact: root.hasError ? formatted : compactLayout(formatted, root, options),
      nativeWork: !root.hasError && dialect === "luau" && options.native === "auto" && hasNativeWork(root, options.nativeMinOps),
    }));
  };

  const render = ({ compact, nativeWork }) => {
    const native = dialect === "luau" && (
      options.native === "always" ||
      (options.native === "keep" && original.hadNative) ||
      (options.native === "auto" && nativeWork)
    );
    const directives = original.directives.filter((line) =>
      !/^--!optimize(?:\s|$)/u.test(line) || (dialect === "luau" && options.optimize === null),
    );
    const header = [
      ...(shebang ? [shebang.trimEnd()] : []),
      "--!strict",
      ...(native ? ["--!native"] : []),
      ...(dialect === "luau" && options.optimize !== null ? [`--!optimize ${options.optimize}`] : []),
      ...directives,
      `-- [[ ${fileTitle(filename)} ]]`,
    ];
    return `${header.join("\n")}\n\n${compact}`;
  };

  let output = formatBody(normalized);
  if (output.compact === normalized || render(output) === source) return render(output);

  // Wrapping and collapsing can expose new choices to StyLua on a second pass.
  for (let pass = 0; pass < 3; pass++) {
    const next = formatBody(output.compact);
    if (next.compact === output.compact) return render(next);
    output = next;
  }
  throw new Error("O estilo não estabilizou após quatro passadas");
}

async function formatWithDialect(input, filename, overrides, detect) {
  if (typeof input !== "string" || input.includes("\0")) throw new TypeError("O código deve ser texto sem bytes nulos");
  const options = resolveOptions(overrides);
  const source = input.replace(/^\uFEFF/u, "");
  const dialect = dialectFor(filename, options.dialect);
  const run = async (dialect) => {
    const code = await formatDialect(source, filename, dialect, options, detect);
    if (code !== undefined) return { code, dialect };
  };
  try {
    return await run(dialect);
  } catch (error) {
    if (!(error instanceof SyntaxError) || options.dialect !== "auto" || dialect !== "lua") throw error;
    try {
      return await run("luau");
    } catch (fallback) {
      throw fallback instanceof SyntaxError ? error : fallback;
    }
  }
}

export async function formatFile(input, filename = "script.luau", overrides = {}) {
  return formatWithDialect(input, filename, overrides, false);
}

export async function formatCandidate(input, filename, overrides) {
  try {
    return await formatWithDialect(input, filename, overrides, true);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
}

export async function formatSource(input, filename, overrides) {
  return (await formatFile(input, filename, overrides)).code;
}
