import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export async function compileSource(source, filename, dialect, flags) {
  const folder = await mkdtemp(path.join(tmpdir(), "exodus-compile-"));
  const file = path.join(folder, dialect === "luau" ? "input.luau" : "input.lua");
  let program;
  let args;
  if (dialect === "luau") {
    program = flags.compiler ?? process.env.LUAU_COMPILE ?? "luau-compile";
    args = ["--null", file];
  } else if (dialect === "luajit") {
    program = flags["lua-compiler"] ?? process.env.LUAJIT ?? "luajit";
    args = ["-b", file, path.join(folder, "output.ljbc")];
  } else {
    program = flags["lua-compiler"] ?? process.env.LUAC ?? "luac";
    args = ["-p", file];
  }
  try {
    // luac compiles chunks directly, while the Lua launcher normally skips a shebang.
    const chunk = source.replace(/^\uFEFF?#![^\n]*/u, "");
    await writeFile(file, chunk);
    execFileSync(program, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (error.code === "ENOENT" && error.syscall?.startsWith("spawn")) {
      throw new Error(`Compilador de ${dialect} não encontrado: ${program}`);
    }
    if (error.code) throw error;
    throw new Error(String(error.stderr || error.stdout || error.message).trim().replaceAll(file, filename));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
