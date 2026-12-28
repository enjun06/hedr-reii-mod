import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeRows, diffRows } from "../mod/changes.js";
import { fileDiff, repoChanges } from "../scripts/changes.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "reii-ubah-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const path = join(root, "api");
  const git = (...args) => execFileSync("git", ["-c", "user.name=Uji", "-c", "user.email=uji@example.test", "-c", "core.autocrlf=false", ...args], { cwd: path, stdio: "pipe" });
  execFileSync("git", ["init", "-q", "-b", "main", path]);
  await writeFile(join(path, "a.txt"), "satu\n");
  await writeFile(join(path, "hapus.txt"), "x\n");
  git("add", "."); git("commit", "-qm", "awal"); git("update-ref", "refs/remotes/origin/main", "HEAD");
  return { root, path, git, repo: { name: "api", path, base: "main" } };
}
const brief = (list) => list.map((f) => [f.status, f.path, f.add, f.del]);

test("yang belum commit dan yang sudah commit di branch dipisah", async (t) => {
  const { path, git, repo } = await fixture(t);
  git("switch", "-qc", "feat/x");
  await writeFile(join(path, "b.txt"), "b\n");
  git("add", "."); git("commit", "-qm", "tambah b");
  await writeFile(join(path, "a.txt"), "satu\ndua\n");
  await writeFile(join(path, "file baru é.txt"), "1\n2\n");
  await rm(join(path, "hapus.txt"));
  const [c] = await repoChanges(repo);
  assert.deepEqual([c.repo, c.branch, c.ahead, c.error], ["api", "feat/x", 1, null]);
  assert.deepEqual(brief(c.uncommitted), [["M", "a.txt", 1, 0], ["D", "hapus.txt", 0, 1], ["?", "file baru é.txt", null, null]]);
  assert.deepEqual(brief(c.committed), [["A", "b.txt", 1, 0]]);
});

test("diff per file: diubah, baru, dan commit", async (t) => {
  const { path, git, repo } = await fixture(t);
  await writeFile(join(path, "b.txt"), "b\n");
  git("add", "."); git("commit", "-qm", "b");
  await writeFile(join(path, "a.txt"), "satu\ndua\n");
  await writeFile(join(path, "baru.txt"), "isi\n");
  const added = async (file, kind) => diffRows(await fileDiff(repo, path, kind, file)).filter((r) => r.kind === "add").map((r) => [r.line, r.text]);
  assert.deepEqual(await added("a.txt", "uncommitted"), [[2, "dua"]]);
  assert.deepEqual(await added("baru.txt", "uncommitted"), [[1, "isi"]]);
  assert.deepEqual(await added("b.txt", "committed"), [[1, "b"]]);
});

test("worktree ikut kebaca", async (t) => {
  const { root, git, repo } = await fixture(t);
  git("worktree", "add", "-q", "-b", "task/1", join(root, "wt"));
  await writeFile(join(root, "wt", "a.txt"), "ubah\n");
  const list = await repoChanges(repo);
  assert.deepEqual(list.map((c) => [c.branch, c.uncommitted.length]), [["main", 0], ["task/1", 1]]);
});

test("commit yang sudah ada di remote bukan perubahan lokal, walau branch-nya jauh dari base", async (t) => {
  const { path, git, repo } = await fixture(t);
  git("switch", "-qc", "production");
  await writeFile(join(path, "b.txt"), "b\n");
  git("add", "."); git("commit", "-qm", "b"); git("update-ref", "refs/remotes/origin/production", "HEAD");
  assert.deepEqual((({ ahead, committed }) => [ahead, committed])((await repoChanges(repo))[0]), [0, []]);
  await writeFile(join(path, "c.txt"), "c\n");
  git("add", "."); git("commit", "-qm", "c");
  const [c] = await repoChanges(repo);
  assert.deepEqual([c.ahead, brief(c.committed)], [1, [["A", "c.txt", 1, 0]]]);
  assert.match(await fileDiff(repo, path, "committed", "c.txt"), /\+c/);
});

test("folder hilang: ada alasannya, base yang tidak ada tidak jadi masalah", async (t) => {
  const { root, repo } = await fixture(t);
  assert.match((await repoChanges({ ...repo, path: join(root, "tidak-ada") }))[0].error, /./);
  const [c] = await repoChanges({ ...repo, base: "staging" });
  assert.deepEqual([c.ahead, c.committed, c.error], [0, [], null]);
});

test("baris diff bernomor, header dibuang, isi yang mirip header tidak salah baca", () => {
  const text = "diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -4,2 +4,2 @@ fungsi()\n satu\n--- dua\n+++ tiga\n\\ No newline at end of file\n";
  assert.deepEqual(diffRows(text), [
    { kind: "hunk", line: null, text: "@@ -4,2 +4,2 @@ fungsi()" },
    { kind: "same", line: 4, text: "satu" },
    { kind: "del", line: 5, text: "-- dua" },
    { kind: "add", line: 5, text: "++ tiga" },
  ]);
  assert.deepEqual(diffRows("diff --git a/x b/x\nBinary files a/x and b/x differ\n"), [{ kind: "hunk", line: null, text: "File biner, isinya tidak ditampilkan" }]);
});

test("daftar tampil: judul checkout, kelompok, lalu file dengan nomor urut pilihan", () => {
  const f = (path) => ({ status: "M", path, add: 1, del: 0 });
  const list = [{ repo: "api", path: "D:/api", branch: "x", base: "main", ahead: 1, error: null, uncommitted: [f("a")], committed: [f("b")] },
    { repo: "bersih", path: "D:/b", branch: "main", base: "main", ahead: 0, error: null, uncommitted: [], committed: [] }];
  assert.deepEqual(changeRows(list).map((r) => [r.type, r.index ?? r.text ?? r.repo]), [["repo", "api"], ["label", "Belum commit"], ["file", 0], ["label", "1 commit belum di-push"], ["file", 1]]);
});
