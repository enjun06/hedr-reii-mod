import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readProjects } from "./servers.mjs";

const SAFE = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotePath=false"];
const DIFF = ["--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"];
const LIMIT = 300;
const git = async (path, ...args) => (await promisify(execFile)("git", [...SAFE, "-C", path, ...args], { maxBuffer: 32 * 1024 * 1024, windowsHide: true })).stdout;
const parts = (text) => text.split("\0").filter(Boolean);

async function counts(path, range) {
  const rows = parts(await git(path, "diff", "--numstat", "-z", ...DIFF, range, "--"));
  return new Map(rows.map((row) => {
    const [add, del, ...name] = row.split("\t");
    return [name.join("\t"), { add: add === "-" ? null : Number(add), del: del === "-" ? null : Number(del) }];
  }));
}

const withCounts = (files, map) => files.slice(0, LIMIT).map((f) => ({ ...f, ...(map.get(f.path) ?? { add: null, del: null }) }));

async function uncommitted(path) {
  const [status, map] = await Promise.all([git(path, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"), counts(path, "HEAD")]);
  return withCounts(parts(status).map((row) => ({ status: row.slice(0, 2).trim()[0], path: row.slice(3) })), map);
}

async function committed(path, range) {
  const [names, map] = await Promise.all([git(path, "diff", "--name-status", "-z", ...DIFF, range, "--").then(parts), counts(path, range)]);
  return withCounts(names.flatMap((name, i) => (i % 2 ? [{ status: names[i - 1][0], path: name }] : [])), map);
}

/** Commit yang belum ada di remote mana pun. Yang sudah di-push bukan perubahan lokal, sejauh apa pun branch-nya dari base. */
async function unpushed(path) {
  const count = Number(await git(path, "rev-list", "--count", "HEAD", "--not", "--remotes"));
  if (!count) return { count, range: null };
  const oldest = (await git(path, "rev-list", "--first-parent", "HEAD", "--not", "--remotes")).trim().split(/\r?\n/).at(-1);
  return { count, range: `${oldest}^..HEAD` };
}

async function checkout(repo, path, branch) {
  const out = { repo: repo.name, path, branch, base: repo.base, ahead: null, uncommitted: [], committed: [], error: null };
  try {
    out.uncommitted = await uncommitted(path);
    const { count, range } = await unpushed(path);
    if (range) out.committed = await committed(path, range);
    out.ahead = count;
  } catch (e) {
    out.error = String(e.stderr || e.message).trim().split("\n")[0];
  }
  return out;
}

/** Folder utama repo plus semua worktree-nya. */
export async function repoChanges(repo) {
  if (!existsSync(repo.path)) return [{ repo: repo.name, path: repo.path, branch: null, base: repo.base, ahead: null, uncommitted: [], committed: [], error: "Folder tidak ada" }];
  const blocks = (await git(repo.path, "worktree", "list", "--porcelain")).split(/\r?\n\r?\n/).filter(Boolean);
  const trees = blocks.filter((b) => !/^(bare|prunable)/m.test(b))
    .map((b) => ({ path: /^worktree (.+)$/m.exec(b)[1].trim(), branch: /^branch refs\/heads\/(.+)$/m.exec(b)?.[1].trim() ?? "tanpa branch" }));
  return Promise.all(trees.map((t) => checkout(repo, t.path, t.branch)));
}

export async function fileDiff(repo, path, kind, file) {
  if (kind === "committed") {
    const { range } = await unpushed(path);
    return range ? git(path, "diff", ...DIFF, range, "--", file) : "";
  }
  const text = await git(path, "diff", ...DIFF, "HEAD", "--", file);
  // File baru belum dikenal git; --no-index memang keluar dengan kode 1 kalau ada bedanya.
  return text || git(path, "diff", ...DIFF, "--no-index", "--", "/dev/null", file).catch((e) => { if (e.code === 1) return e.stdout; throw e; });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [id, name, path, kind, file] = process.argv.slice(2);
  const repos = (await readProjects()).projects.find((p) => p.id === id)?.repos.filter((r) => r.enabled !== false) ?? [];
  const fail = (repo) => (e) => [{ repo: repo.name, path: repo.path, branch: null, base: repo.base, ahead: null, uncommitted: [], committed: [], error: String(e.stderr || e.message).trim().split("\n")[0] }];
  const result = file ? await fileDiff(repos.find((r) => r.name === name), path, kind, file)
    : (await Promise.all(repos.map((r) => repoChanges(r).catch(fail(r))))).flat();
  console.log(JSON.stringify(result));
}
