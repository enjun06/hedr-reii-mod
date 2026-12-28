import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanRemote, scanRepos } from "../scripts/repos.mjs";

test("remote tidak pernah membawa kredensial", () => {
  assert.equal(cleanRemote("https://user:rahasia@github.com/a/b.git"), "a/b");
  assert.equal(cleanRemote("git@github.com:a/b.git"), "a/b");
  assert.equal(cleanRemote("ssh://git@github.com/a/b"), "a/b");
  assert.equal(cleanRemote("https://bitbucket.org/a/b.git"), null);
  assert.equal(cleanRemote("https://jahat.com/github.com/a/b"), null);
  assert.equal(cleanRemote(""), null);
});

test("scan dua tingkat, folder tanpa git dan repo hilang", async () => {
  const root = await mkdtemp(join(tmpdir(), "reii-scan-"));
  for (const dir of ["y/z/dalam/.git", "kosong", ".worktrees/x/.git", "node_modules/p/.git"]) await mkdir(join(root, dir), { recursive: true });
  const git = (dir, ...args) => execFileSync("git", ["-C", join(root, dir), ...args], { stdio: "ignore" });
  for (const dir of ["x", "y/z"]) { await mkdir(join(root, dir), { recursive: true }); git(dir, "init"); }
  git("x", "remote", "add", "origin", "https://user:rahasia@github.com/a/b.git");
  const commit = execFileSync("git", ["-C", join(root, "x"), "-c", "user.name=t", "-c", "user.email=t@t", "commit-tree", "-m", "t",
    execFileSync("git", ["-C", join(root, "x"), "write-tree"]).toString().trim()]).toString().trim();
  git("x", "update-ref", "refs/remotes/origin/staging", commit);
  await writeFile(join(root, "berkas.txt"), "");

  const repos = await scanRepos(root);
  assert.deepEqual(repos.map((r) => [r.group, r.name, r.github, r.base]), [["x", "x", "a/b", "staging"], ["y", "z", null, "main"]]);
  assert.deepEqual(repos[0].branches, ["staging"]);
  assert.ok(repos[0].path.endsWith("/x") && !repos[0].path.includes("\\"));
  assert.ok(!JSON.stringify(repos).includes("rahasia"));
});
