import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatFile, formatSource } from "../src/formatter.js";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));

async function stable(source, filename, options) {
  const formatted = await formatSource(source, filename, options);
  assert.equal(await formatSource(formatted, filename, options), formatted);
  return formatted;
}

test("normaliza cabeçalho, declarações, configs e seções", async () => {
  const source = `-- [[ antigo ]]
--!nocheck
--!optimize 2
--!native
local left
local right
local networkSettings = {}
networkSettings.Timeout = -3
networkSettings.Mode = 'a, b'
local count = 0
local uiOptions = {
  -- --=== Tela / áudio ===--
  Volume = 2,

  Visible = true,
}
-- ==== Eventos locais =====
if count > 1 then
  print("ok")
end
-- // um comentário explicativo //
return networkSettings, uiOptions
`;
  assert.equal(await stable(source, "auto-spam_client.luau"), `--!strict
--!optimize 2
-- [[ auto spam client ]]

local left, right
local count = 0

-- config
local networkSettings = {
  Timeout = -3,
  Mode = "a, b",
}
local uiOptions = {

  -- Tela / áudio
  Volume = 2,
  Visible = true,
}

-- Eventos locais
if count > 1 then print("ok") end

return networkSettings, uiOptions
`);
});

test("preserva literais multilinha, interpolação, Unicode e comentários opcionais", async () => {
  const source = [
    "-- // explicação com decoração //",
    'local name = "ação 🌊" -- comentário inline',
    "local value = [==[ início",
    "",
    "-- ==== parte da string ====",
    "  ",
    "fim]==]",
    'local msg = `bem-vindo, {name} -- literal`',
    "-- seção: Saída / dados",
    "return value, msg",
  ].join("\n");
  const formatted = await stable(source, "café.lua", { comments: "keep" });
  assert.match(formatted, /-- \[ explicação com decoração \]/u);
  assert.match(formatted, /-- \[ comentário inline \]/u);
  assert.ok(formatted.includes("[==[ início\n\n-- ==== parte da string ====\n  \nfim]==]"));
  assert.ok(formatted.includes("`bem-vindo, {name} -- literal`"));
  assert.match(formatted, /\n\n-- Saída \/ dados\n\nreturn value, msg\n$/u);
});

test("mantém escopo, ordem de avaliação e múltiplos retornos", async () => {
  const source = `local key = "old"
local Config = { [key] = getDefault() }
local key = "new"
local first, second = getValues()
local settings = {}
settings.limit = readLimit()
settings.next = 5
return Config, first, second, settings, key
`;
  const output = await stable(source, "order.luau");
  assert.match(output, /local key = "old"[\s\S]+local Config = \{ \[key\] = getDefault\(\) \}[\s\S]+local key = "new"/u);
  assert.match(output, /local first, second = getValues\(\)/u);
  assert.match(output, /local settings = \{\}\s+settings\.limit = readLimit\(\)\nsettings\.next = 5/u);
  const computed = await stable("local config = { [key] = false }\nlocal key = 'shadow'\nreturn config", "index.lua");
  assert.ok(computed.indexOf("local config") < computed.indexOf("local key"));
  const custom = await stable("local limits = {}\nlimits.size = 5\nreturn limits", "limits.lua", { configNames: ["limits"] });
  assert.match(custom, /local limits = \{\n  size = 5,/u);
});

test("usa native apenas por opção ou em loop numérico suficientemente pesado", async () => {
  const hot = "local total = 0\nfor i = 1, 200000 do total += i * i end\nreturn total";
  assert.match(await stable(hot, "hot.luau"), /^--!strict\n--!native\n/u);
  assert.doesNotMatch(await stable(hot, "hot.luau", { native: "never" }), /--!native/u);
  const io = "--!native\nfor i = 1, 200000 do print(i * i) end";
  assert.doesNotMatch(await stable(io, "io.luau"), /--!native/u);
  assert.match(await stable(io, "io.luau", { native: "keep" }), /--!native/u);
  const cold = "local total = 0\nfor i = 1, 3 do total += i * i end\nreturn total";
  assert.doesNotMatch(await stable(cold, "cold.luau"), /--!native/u);
  assert.doesNotMatch(await stable("return 1", "plain.lua", { native: "always" }), /--!native/u);
});

test("aceita dialetos distintos e rejeita entrada inválida", async () => {
  const lua = "#!/usr/bin/env lua\nlocal resource <close> = nil\n::label::\nreturn resource";
  const output = await stable(lua, "file.lua");
  assert.match(output, /^#!\/usr\/bin\/env lua\n--!strict\n/u);
  assert.match(output, /local resource <close> = nil\n::label::/u);
  const { code, dialect } = await formatFile("local x: number = 1\nx += 1\nreturn x", "typed.lua");
  assert.equal(dialect, "luau");
  assert.match(code, /local x: number = 1\nx \+= 1/u);
  await assert.rejects(formatSource("local = ", "bad.luau"), /error|expected|unexpected/i);
});

test("CLI verifica diferenças e deixa arquivos intactos quando outro arquivo falha", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "exodus-test-"));
  try {
    const valid = path.join(folder, "a.lua");
    const invalid = path.join(folder, "b.luau");
    const original = "local a=1\nreturn a\n";
    await writeFile(valid, original);
    await writeFile(invalid, "local =");
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: folder, encoding: "utf8" });
    assert.equal(run("--write", folder).status, 2);
    assert.equal(await readFile(valid, "utf8"), original);
    assert.equal(run("--check", valid).status, 1);
    assert.equal(run("--write", valid).status, 0);
    assert.equal(run("--check", valid).status, 0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("compila a saída com o Luau oficial", { skip: !process.env.LUAU_COMPILE }, () => {
  const compiled = execFileSync(process.execPath, [cli, "-", "--stdin-filename", "script.lua", "--compile"], {
    input: "local x: number = 0\nfor i = 1, 200000 do x += i * i end\nreturn x",
    encoding: "utf8",
  });
  assert.match(compiled, /--!strict/u);
});

test("mantém a saída estável após remover comentários de um bloco curto", async () => {
  const source = `local function double(x)
  -- Essa explicação comprida intimida a leitura sem acrescentar informação.
  return x * 2
end
return double
`;
  assert.match(await stable(source, "short.luau"), /local function double\(x\) return x \* 2 end/u);
});

test("detecta scripts em TXT e caminhos sem extensão e filtra pastas por configuração", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "exodus-extensions-"));
  try {
    const files = {
      "module.lua": "return 1\n",
      "sample.txt": "return 2\n",
      "typed": "local value: number = 3\nreturn value\n",
      "notes.txt": "Um texto comum em português.\n",
      "binary": Buffer.from([0x00, 0xff]),
    };
    for (const [name, contents] of Object.entries(files)) await writeFile(path.join(folder, name), contents);
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: folder, encoding: "utf8" });
    assert.match(run("sample.txt").stdout, /^--!strict\n-- \[\[ sample \]\]/u);
    assert.match(run("typed").stdout, /local value: number = 3/u);
    assert.equal(run("notes.txt").status, 2);
    assert.equal(run("--write", ".").status, 0);
    assert.equal(await readFile(path.join(folder, "sample.txt"), "utf8"), files["sample.txt"]);
    await writeFile(path.join(folder, ".exodus.json"), JSON.stringify({ extensions: ["*"] }));
    const scanned = run("--write", ".");
    assert.equal(scanned.status, 0, scanned.stderr);
    assert.match(await readFile(path.join(folder, "sample.txt"), "utf8"), /^--!strict/u);
    assert.match(await readFile(path.join(folder, "typed"), "utf8"), /^--!strict/u);
    assert.equal(await readFile(path.join(folder, "notes.txt"), "utf8"), files["notes.txt"]);
    assert.deepEqual(await readFile(path.join(folder, "binary")), files.binary);
    assert.equal(run("--check", ".").status, 0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("compila Lua com luac sem executar o script", { skip: !process.env.LUAC }, () => {
  const compiled = execFileSync(process.execPath, [cli, "-", "--stdin-filename", "script.txt", "--compile"], {
    input: '#!/usr/bin/env lua\nlocal file <close> = nil\nerror("se executar, falha")\nreturn file',
    encoding: "utf8",
  });
  assert.match(compiled, /^#!\/usr\/bin\/env lua\n--!strict/u);
  assert.match(compiled, /local file <close> = nil/u);
});

test("controla o nível de otimização só em Luau", async () => {
  const source = "--!optimize 0\n--!optimize 1\nreturn 7";
  const optimized = await stable(source, "example.luau");
  assert.deepEqual(optimized.match(/^--!optimize .*$/gmu), ["--!optimize 2"]);
  assert.match(await stable(source, "example.luau", { optimize: 0 }), /^--!optimize 0$/mu);
  assert.match(await stable(source, "example.luau", { optimize: null }), /^--!optimize 1$/mu);
  assert.doesNotMatch(await stable(source, "example.lua"), /--!optimize/u);
});

test("reconhece seções com decoração apenas no final", async () => {
  const output = await stable("do\n-- Window controls -----\nprint(1)\nend", "example.luau");
  assert.match(output, /\n\n  -- Window controls\n  print/u);
});
