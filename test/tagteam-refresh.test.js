import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

const HERDR = `
const PROJECTS = [{ id: "a", name: "A", tagteam: "AAA", color: "#ffffff", repos: [] }];
export const saved = {}, runs = [];
export const shared = (key) => saved[key], setShared = (key, value) => { saved[key] = value; };
export const checking = () => false, readTextFile = async () => JSON.stringify({ projects: PROJECTS }), writeTextFile = async () => {};
export const exec = (command, args) => new Promise((done) => {
  if (args[0]?.endsWith("/tagteam.mjs")) runs.push({ mode: args[1], finish: (results) => done(results ? { code: 0, stdout: JSON.stringify(results), stderr: "" } : { code: 1, stdout: "", stderr: "Error: putus" }) });
  else done({ code: 1, stdout: "", stderr: "" });
});
`;
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
const herdr = stub(HERDR);
const STUBS = { herdr, "./paths.js": stub('export const ROOT = "C:/reii";') };
registerHooks({ resolve: (name, context, next) => (STUBS[name] ? { url: STUBS[name], shortCircuit: true } : next(name, context)) });

const { runs, saved } = await import(herdr);
const { refreshAll, refreshStale, refreshTagteam } = await import("../mod/store.js");

const settle = () => new Promise((done) => setImmediate(done));
const part = (value, at) => ({ data: value, error: null, at });
const old = (tried) => ({ me: { today: part({ day: "x", totals: {} }, 100) }, projects: { AAA: { items: part("lama", 100), mine: part("lama", 100), security: part("lama", 100) } }, error: null, tried });
const TICKETS = { "AAA:list_work_items": { data: "baru", error: null }, "AAA:my_work_items": { data: null, error: "putus" } };

beforeEach(() => {
  runs.length = 0;
  for (const key of Object.keys(saved)) delete saved[key];
  saved["reii.projects"] = { projects: [{ id: "a", tagteam: "AAA", repos: [] }], error: null };
});

test("fetch ringan: tanpa spinner, data lain dan jadwal lengkapnya tidak berubah", async () => {
  const tried = Date.now() - 5 * 60_000;
  saved["reii.tagteam"] = old(tried);
  const work = refreshTagteam({ auto: true });
  assert.equal(runs[0].mode, "tickets");
  assert.ok(!saved["reii.tagteamBusy"]);
  runs[0].finish(TICKETS);
  await work;
  const next = saved["reii.tagteam"];
  assert.equal(next.projects.AAA.items.data, "baru");
  assert.ok(next.projects.AAA.items.at > 100);
  assert.deepEqual([next.projects.AAA.mine, next.projects.AAA.security, next.me.today, next.tried], [part("lama", 100), part("lama", 100), old().me.today, tried]);
});

test("fetch ringan yang gagal total tidak mengubah data lama", async () => {
  saved["reii.tagteam"] = old(Date.now());
  const work = refreshTagteam({ auto: true });
  runs[0].finish(null);
  await work;
  assert.deepEqual([saved["reii.tagteam"].projects.AAA.items, saved["reii.tagteam"].error], [part("lama", 100), null]);
});

test("lewat 15 menit fetch lengkap, tetap tanpa spinner", async () => {
  saved["reii.tagteam"] = old(Date.now() - 16 * 60_000);
  const work = refreshTagteam({ auto: true });
  assert.equal(runs[0].mode, "refresh");
  assert.ok(!saved["reii.tagteamBusy"]);
  runs[0].finish(null);
  await work;
  assert.equal(saved["reii.tagteam"].error, "Error: putus");
  assert.ok(Date.now() - saved["reii.tagteam"].tried < 10_000);
});

test("project baru diambil lengkap sekali; yang gagal tidak diulang lengkap tiap menit", async () => {
  const work = refreshTagteam({ auto: true });
  assert.equal(runs[0].mode, "refresh");
  assert.ok(saved["reii.tagteamBusy"]);
  runs[0].finish(null);
  await work;
  refreshTagteam({ auto: true });
  assert.equal(runs[1].mode, "tickets");
});

test("fetch tidak menumpuk; refresh user saat fetch ringan jalan sesudahnya", async () => {
  saved["reii.tagteam"] = old(Date.now());
  const work = refreshTagteam({ auto: true });
  refreshTagteam({ auto: true });
  refreshTagteam();
  refreshTagteam();
  assert.equal(runs.length, 1);
  assert.ok(saved["reii.tagteamBusy"]);
  runs[0].finish(TICKETS);
  await settle();
  assert.deepEqual(runs.map((r) => r.mode), ["tickets", "refresh"]);
  runs[1].finish(TICKETS);
  await work;
  assert.equal(runs.length, 2);
  assert.equal(saved["reii.tagteamBusy"], 0);
});

test("timer mengambil ticket tiap 1 menit; refresh user cuma memulai satu fetch lengkap", async () => {
  saved["reii.tagteam"] = old(Date.now());
  const start = Date.now();
  refreshStale(start);
  assert.deepEqual(runs.map((r) => r.mode), ["tickets"]);
  runs[0].finish(TICKETS);
  await settle();
  refreshStale(start + 59_000);
  assert.equal(runs.length, 1);
  refreshStale(start + 60_000);
  assert.deepEqual(runs.map((r) => r.mode), ["tickets", "tickets"]);
  runs[1].finish(TICKETS);
  await settle();
  await refreshAll();
  assert.deepEqual(runs.map((r) => r.mode), ["tickets", "tickets", "refresh"]);
});
