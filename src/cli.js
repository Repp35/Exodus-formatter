#!/usr/bin/env node
import { chmod, lstat, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { parseArgs, TextDecoder } from "node:util";
import { compileSource } from "./compiler.js";
import { formatCandidate, formatFile, resolveOptions } from "./formatter.js";

const usage = `Exodus Formatter

  exodus-formatter [format] caminho... [--write | --check] [opções]
  exodus-formatter [format] - --stdin-filename nome.luau [opções]
  exodus-formatter compile caminho... [--compiler luau-compile] [--lua-compiler luac]

  --write, -w           Grava os arquivos formatados
  --check, -c           Código 1 se houver arquivos fora do estilo
  --config arquivo      JSON de opções (padrão: .exodus.json no diretório atual)
  --dialect versão      auto, luau, lua, lua51, lua52, lua53, lua54, luajit
  --native modo         auto, keep, never, always
  --comments modo       strip, keep
  --compile             Compila a saída antes de escrever ou exibir
  --compiler programa   Binário Luau (padrão: LUAU_COMPILE ou luau-compile)
  --lua-compiler prog.  Binário Lua (padrão: LUAC ou luac; LuaJIT usa LUAJIT)
  --help, -h            Mostra esta ajuda

Com um arquivo e sem --write ou --check, a saída vai para stdout.
`;

const decoder = new TextDecoder("utf-8", { fatal: true });
const standardExtension = /\.(?:lua|luau)$/iu;
const excludedDirectories = new Set([".git", "node_modules"]);

async function collect(paths, extensions) {
  const allowed = new Set(extensions.map((ext) => ext.replace(/^\./u, "").toLowerCase()));
  const result = new Set();
  async function visit(file, explicit) {
    const entry = await lstat(file);
    if (entry.isDirectory()) {
      const contents = await readdir(file, { withFileTypes: true });
      for (const child of contents) {
        const childPath = path.join(file, child.name);
        if (child.isDirectory() && !excludedDirectories.has(child.name)) {
          await visit(childPath, false);
        } else if (child.isFile() && (allowed.has("*") || allowed.has(path.extname(child.name).slice(1).toLowerCase()))) {
          result.add(childPath);
        }
      }
    } else if (entry.isFile()) {
      result.add(file);
    } else if (explicit) {
      throw new Error(`Esperava um arquivo regular: ${file}`);
    }
  }
  for (const file of paths) await visit(path.resolve(file), true);
  if (!result.size) throw new Error("Nenhum arquivo encontrado nas extensões habilitadas");
  return [...result].sort();
}

async function writeFormatted(file, original, formatted) {
  const entry = await lstat(file);
  if (!entry.isFile() || !(await readFile(file)).equals(original)) {
    throw new Error(`Arquivo alterado durante a formatação: ${file}`);
  }
  const staging = await mkdtemp(path.join(path.dirname(file), ".exodus-"));
  try {
    const replacement = path.join(staging, "formatted");
    await writeFile(replacement, formatted, { flag: "wx", mode: entry.mode });
    await chmod(replacement, entry.mode & 0o777);
    const current = await lstat(file);
    if (!current.isFile() || current.ino !== entry.ino || current.mtimeMs !== entry.mtimeMs ||
        current.mode !== entry.mode || !(await readFile(file)).equals(original)) {
      throw new Error(`Arquivo alterado durante a formatação: ${file}`);
    }
    await rename(replacement, file);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function readOptions(flags) {
  let config = {};
  try {
    const file = flags.config ?? ".exodus.json";
    config = JSON.parse(decoder.decode(await readFile(file)));
  } catch (error) {
    if (flags.config || error.code !== "ENOENT") throw error;
  }
  resolveOptions(config);
  for (const name of ["dialect", "native", "comments"]) {
    if (flags[name] !== undefined) config[name] = flags[name];
  }
  return resolveOptions(config);
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return decoder.decode(Buffer.concat(chunks));
}

async function main(args) {
  const command = ["compile", "format"].includes(args[0]) ? args.shift() : "format";
  const { positionals: paths, values: flags } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      write: { type: "boolean", short: "w" },
      check: { type: "boolean", short: "c" },
      help: { type: "boolean", short: "h" },
      config: { type: "string" },
      dialect: { type: "string" },
      native: { type: "string" },
      comments: { type: "string" },
      compile: { type: "boolean" },
      compiler: { type: "string" },
      "lua-compiler": { type: "string" },
      "stdin-filename": { type: "string" },
    },
  });
  if (flags.help) {
    process.stdout.write(usage);
    return 0;
  }
  if (!paths.length) throw new Error("Informe um caminho ou - para stdin. Consulte --help.");
  if (flags.write && flags.check) throw new Error("Escolha --write ou --check");

  const options = await readOptions(flags);
  if (command === "compile" && Object.keys(flags).some(
    (name) => !["compiler", "lua-compiler", "config", "dialect"].includes(name),
  )) {
    throw new Error("compile aceita caminhos, --config, --dialect, --compiler e --lua-compiler");
  }
  if (paths.includes("-")) {
    if (paths.length !== 1 || flags.write || flags.check || command === "compile") throw new Error("Use - sozinho para formatar stdin");
    const filename = flags["stdin-filename"] ?? "stdin.luau";
    const { code: formatted, dialect } = await formatFile(await readStdin(), filename, options);
    if (flags.compile) await compileSource(formatted, filename, dialect, flags);
    process.stdout.write(formatted);
    return 0;
  }
  if (flags["stdin-filename"]) throw new Error("--stdin-filename requer -");
  const files = await collect(paths, options.extensions);
  const changes = [];
  let matched = 0;
  let stdout;
  for (const file of files) {
    const label = path.relative(process.cwd(), file);
    const known = standardExtension.test(file);
    try {
      const original = await readFile(file);
      let source;
      try {
        source = decoder.decode(original);
        if (!known && source.includes("\0")) continue;
      } catch (error) {
        if (known) throw error;
        continue;
      }

      if (command === "compile" && known && (options.dialect !== "auto" || /\.luau$/iu.test(file))) {
        await compileSource(source, label, options.dialect === "auto" ? "luau" : options.dialect, flags);
        matched++;
        continue;
      }
      const result = await (known ? formatFile : formatCandidate)(source, file, options);
      if (!result) continue;
      matched++;
      if (command === "compile") {
        await compileSource(source, label, result.dialect, flags);
        continue;
      }
      const { code: formatted, dialect } = result;
      if (flags.compile) await compileSource(formatted, label, dialect, flags);
      if (!flags.check && !flags.write) stdout = formatted;
      if ((flags.write || flags.check) && !original.equals(Buffer.from(formatted))) {
        changes.push({ file, original, formatted });
      }
    } catch (error) {
      throw new Error(`${label}: ${error.message}`);
    }
  }
  if (!matched) throw new Error("Nenhum arquivo com código Lua ou Luau encontrado");
  if (command === "compile") return 0;
  if (!flags.check && !flags.write) {
    if (matched > 1) throw new Error("Use --write ou --check com vários arquivos");
    process.stdout.write(stdout);
  }
  if (flags.write) {
    for (const { file, original, formatted } of changes) await writeFormatted(file, original, formatted);
  }
  if (flags.check && changes.length) {
    for (const { file } of changes) console.error(path.relative(process.cwd(), file));
    return 1;
  }
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`exodus-formatter: ${error.message ?? String(error)}`);
  process.exitCode = 2;
}
