import { chmod, lstat, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { TextDecoder } from "node:util";

export const decoder = new TextDecoder("utf-8", { fatal: true });
export const standardExtension = /\.(?:lua|luau)$/iu;
const excludedDirectories = new Set([".git", "node_modules"]);

export async function collectFiles(paths, extensions) {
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
  return [...result].sort();
}

export async function writeFormatted(file, original, formatted) {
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
