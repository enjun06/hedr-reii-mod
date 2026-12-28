import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

export function cleanRemote(url) {
  return /^(?:(?:https?|ssh):\/\/(?:[^/@]*@)?github\.com\/|[^/@:]+@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url.trim())?.[1] ?? null;
}

const git = (path, ...args) => run("git", ["-C", path, ...args]).then((r) => r.stdout.trim(), () => "");

async function readRepo(group, name, path) {
  const [url, refs] = await Promise.all([
    git(path, "config", "--get", "remote.origin.url"),
    git(path, "for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/origin"),
  ]);
  const branches = refs.split("\n").filter((b) => b && b !== "HEAD");
  const base = ["staging", "main", "master"].find((b) => branches.includes(b)) ?? "main";
  return { group, name, path: path.replaceAll("\\", "/"), github: cleanRemote(url), base, branches };
}

const folders = async (path) => (await readdir(path, { withFileTypes: true }).catch(() => []))
  .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules").map((d) => d.name);

export async function scanRepos(root) {
  const isRepo = (path) => existsSync(join(path, ".git"));
  const found = await Promise.all((await folders(root)).map(async (group) => {
    const path = join(root, group);
    if (isRepo(path)) return [[group, group, path]];
    return (await folders(path)).map((name) => [group, name, join(path, name)]).filter(([, , p]) => isRepo(p));
  }));
  return Promise.all(found.flat().map((args) => readRepo(...args)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await scanRepos(process.argv[2])));
}
