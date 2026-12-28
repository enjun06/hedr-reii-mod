import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchPrs, parsePrs, sortPrs } from "../mod/prs.js";

const raw = (over = {}) => ({ number: 1, title: "Judul", url: "https://github.com/a/b/pull/1", isDraft: false, author: { login: "gw" }, updatedAt: "2026-01-15T00:00:00Z", reviewDecision: "", statusCheckRollup: [], ...over });
const ci = (rollup) => parsePrs(JSON.stringify([raw({ statusCheckRollup: rollup })]), "a/b", "gw")[0].ci;
const check = (conclusion, status = "COMPLETED") => ({ __typename: "CheckRun", status, conclusion });

test("CI", () => {
  assert.equal(ci([check("SUCCESS"), check("FAILURE"), check("", "IN_PROGRESS")]), "fail");
  assert.equal(ci([check("SUCCESS"), check("", "IN_PROGRESS")]), "run");
  assert.equal(ci([check("SUCCESS"), check("SKIPPED"), check("NEUTRAL")]), "pass");
  assert.equal(ci([check("TIMED_OUT")]), "fail");
  assert.equal(ci([{ __typename: "StatusContext", state: "ERROR" }]), "fail");
  assert.equal(ci([{ __typename: "StatusContext", state: "PENDING" }]), "run");
  assert.equal(ci([{ __typename: "StatusContext", state: "SUCCESS" }]), "pass");
  assert.equal(ci([]), "none");
  assert.equal(ci(null), "none");
});

test("isi PR", () => {
  const [pr, other] = parsePrs(JSON.stringify([raw({ reviewDecision: "CHANGES_REQUESTED", isDraft: true }), raw({ author: null, reviewDecision: "REVIEW_REQUIRED" })]), "a/b", "gw");
  assert.deepEqual(pr, { repo: "a/b", number: 1, title: "Judul", url: "https://github.com/a/b/pull/1", mine: true, draft: true, ci: "none", review: "changes", updatedAt: Date.UTC(2026, 0, 15) });
  assert.equal(other.mine, false);
  assert.equal(other.review, "waiting");
});

test("urutan: milik user dulu, CI gagal di atas, lalu yang terbaru", () => {
  const pr = (number, mine, status, updatedAt) => ({ number, mine, ci: status, updatedAt });
  const list = [pr(1, false, "fail", 9), pr(2, true, "pass", 1), pr(3, true, "pass", 5), pr(4, true, "fail", 0), pr(5, false, "pass", 99)];
  assert.deepEqual(sortPrs(list).map((p) => p.number), [4, 3, 2, 1, 5]);
  assert.equal(list[0].number, 1);
});

const project = (...repos) => ({ id: "p", name: "P", enabled: true, repos: repos.map((github) => ({ name: "r", path: "D:/r", base: "main", github })) });
const ok = (data) => ({ code: 0, stdout: JSON.stringify(data), stderr: "" });
const fail = (stderr) => ({ code: 1, stdout: "", stderr });

test("satu repo gagal: data lama dan waktunya dipertahankan, error terisi, repo lain berubah", async () => {
  const old = { "a/satu": { prs: [{ number: 7 }], error: null, at: 100 }, "a/dua": { prs: [], error: null, at: 100 } };
  const run = async (args) => (args.includes("a/satu") ? fail("GraphQL: Could not resolve to a Repository") : ok([raw()]));
  const next = await fetchPrs([project("a/satu", "a/dua")], old, { run, login: "gw", now: 200 });
  assert.deepEqual(next["a/satu"], { prs: [{ number: 7 }], error: "Nggak ada akses", at: 100 });
  assert.equal(next["a/dua"].prs.length, 1);
  assert.equal(next["a/dua"].at, 200);
});

test("belum pernah berhasil: prs null, bukan array kosong", async () => {
  const errors = { "a/1": fail("To get started with GitHub CLI, please run:  gh auth login"), "a/2": fail("error connecting to api.github.com"), "a/3": ok("bukan daftar") };
  const run = async (args) => errors[args[args.indexOf("--repo") + 1]];
  const next = await fetchPrs([project("a/1", "a/2", "a/3")], {}, { run, login: "gw", now: 1 });
  assert.deepEqual(next["a/1"], { prs: null, error: "Login gh dulu", at: null });
  assert.equal(next["a/2"].error, "GitHub nggak bisa dihubungi");
  assert.equal(next["a/3"].prs, null);
});

test("gh tidak terpasang tidak melempar error", async () => {
  const next = await fetchPrs([project("a/1")], {}, { run: async () => { throw new Error("program not found"); }, login: "gw", now: 1 });
  assert.equal(next["a/1"].prs, null);
});

test("maksimal 4 sekaligus, tanpa github dan project mati dilewati, repo sama sekali saja", async () => {
  let running = 0, most = 0, calls = 0;
  const run = async () => { calls++; most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 5)); running--; return ok([]); };
  const off = { ...project("a/mati"), enabled: false };
  const next = await fetchPrs([project("a/1", "a/2", "a/3", "a/4", "a/5", "a/6", null), project("a/1"), off], {}, { run, login: "gw", now: 1 });
  assert.equal(calls, 6);
  assert.equal(most, 4);
  assert.equal(Object.keys(next).length, 6);
});

test("login gh tidak diketahui: tidak dianggap berhasil, karena PR milik user tidak bisa dikenali", async () => {
  const old = { "a/1": { prs: [{ number: 7 }], error: null, at: 5 } };
  const next = await fetchPrs([project("a/1")], old, { run: async () => ok([raw()]), login: null, now: 9 });
  assert.deepEqual(next["a/1"], { prs: [{ number: 7 }], error: "Login gh dulu", at: 5 });
});
