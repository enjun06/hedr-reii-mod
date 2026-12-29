import { test } from "node:test";
import assert from "node:assert/strict";
import { collect, mergeTagteam, planCalls } from "../mod/tagteam.js";

const T = "mcp__claude_ai_Tagteam__";
const use = (id, name, input) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name: T + name, input }] } });
const result = (id, value, is_error = false) => JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error, content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] }] } });
const calls = planCalls(["AAA", "BBB"], "2026-01-15");

test("hanya tool baca, sekali per project", () => {
  assert.deepEqual([...new Set(calls.map((c) => c.name))].sort(), ["docflow_list", "docflow_open_feedback", "get_maintenance_report", "get_today", "get_work_log", "list_work_items", "security_findings", "security_overview"]);
  assert.equal(calls.length, 16);
  assert.deepEqual(calls.find((c) => c.id === "AAA:get_maintenance_report").args, { project: "AAA", from: "2026-01-15" });
});

test("rencana ringan hanya daftar ticket, dua panggilan per project", () => {
  assert.deepEqual(planCalls(["AAA", "BBB"], "2026-01-15", true).map((c) => [c.id, c.name, c.args.assignee]), [
    ["AAA:list_work_items", "list_work_items", undefined], ["AAA:my_work_items", "list_work_items", "me"],
    ["BBB:list_work_items", "list_work_items", undefined], ["BBB:my_work_items", "list_work_items", "me"]]);
});

test("hasil dicocokkan lewat argumen, bukan urutan", () => {
  const { results } = collect(calls, [use("1", "docflow_list", { project: "BBB" }), use("2", "docflow_list", { project: "AAA" }), result("1", { flows: [{ id: "b", title: "B", url: "u" }] }), result("2", { flows: [] })]);
  assert.equal(results["BBB:docflow_list"].data.flows[0].id, "b");
  assert.deepEqual(results["AAA:docflow_list"].data.flows, []);
});

test("gagal, terlewat, dan bukan JSON punya alasan", () => {
  const { results, done } = collect(calls, [use("1", "get_today", {}), result("1", "Sesi habis", true), use("2", "get_work_log", {}), result("2", "ini bukan json"), "baris rusak{"]);
  assert.deepEqual(results["get_today"], { data: null, error: "Sesi habis" });
  assert.match(results["get_work_log"].error, /tidak bisa dibaca/);
  assert.match(results["AAA:docflow_list"].error, /tidak diambil/);
  assert.equal(done, false);
});

test("panggilan ulang yang berhasil menang atas yang gagal", () => {
  const { results } = collect(calls, [use("1", "get_today", {}), use("2", "get_today", {}), result("2", { day: "x", totals: {} }), result("1", "gagal", true)]);
  assert.equal(results.get_today.data.day, "x");
});

test("selesai kalau semua panggilan punya hasil", () => {
  const lines = calls.flatMap((c, i) => [use(String(i), c.name, c.args), result(String(i), {}, true)]);
  assert.equal(collect(calls, lines).done, true);
});

const items = { total: 3, items: [
  { ref: "AAA-S-1", type: "story", title: "S", status: "TODO", priority: "NORMAL", assignee: null, feature: "#9 Fitur", url: "u" },
  { ref: "AAA-B-2", type: "issue", title: "B", status: "TODO", priority: "HIGH", assignee: null, feature: null, url: "u" },
  { ref: "AAA-M-3", type: "maintenance", title: "M", status: "TODO", priority: "URGENT", assignee: null, feature: null, url: "u" }] };

test("sebagian gagal: yang gagal memakai data lama beserta waktunya, yang lain baru", () => {
  const old = mergeTagteam(null, { "AAA:list_work_items": { data: items, error: null }, "AAA:docflow_list": { data: { flows: [{ id: "lama" }] }, error: null } }, ["AAA"], 100);
  const next = mergeTagteam(old, { "AAA:list_work_items": { data: { total: 0, items: [] }, error: null }, "AAA:docflow_list": { data: null, error: "putus" } }, ["AAA"], 200);
  assert.deepEqual([next.projects.AAA.items.data.items.length, next.projects.AAA.items.at], [0, 200]);
  assert.deepEqual([next.projects.AAA.docs.data.flows[0].id, next.projects.AAA.docs.at, next.projects.AAA.docs.error], ["lama", 100, "putus"]);
});

test("refresh satu project tidak menghapus project lain", () => {
  const old = mergeTagteam(null, { "AAA:docflow_list": { data: { flows: [] }, error: null } }, ["AAA"], 1);
  assert.ok(mergeTagteam(old, { "BBB:docflow_list": { data: { flows: [] }, error: null } }, ["BBB"], 2).projects.AAA.docs.data);
});

test("hasil besar yang disimpan ke file dibaca dari file itu", () => {
  const saved = "<persisted-output>\nOutput too large (58.6KB). Full output saved to: C:\\x\\tool-results\\a.txt\n\nPreview";
  const readSaved = (path) => { assert.equal(path, "C:\\x\\tool-results\\a.txt"); return '{"day":"x","totals":{}}'; };
  assert.equal(collect(calls, [use("1", "get_today", {}), result("1", saved)], readSaved).results.get_today.data.day, "x");
  assert.match(collect(calls, [use("1", "get_today", {}), result("1", saved)], () => null).results.get_today.error, /tidak bisa dibaca/);
});

test("JSON dengan bentuk asing dianggap gagal, supaya layar tidak rusak", () => {
  const bad = [["list_work_items", { project: "AAA" }, { message: "Project tidak ditemukan" }], ["get_maintenance_report", { project: "AAA", from: "2026-01-15" }, { openNow: 1, closed: null }],
    ["security_overview", { project: "AAA" }, {}], ["docflow_list", { project: "AAA" }, []], ["list_work_items", { project: "BBB" }, { total: 1, items: [{ ref: "x" }] }]];
  for (const [name, args, value] of bad) {
    const { results } = collect(calls, [use("1", name, args), result("1", value)]);
    assert.match(results[`${args.project}:${name}`].error, /tidak dikenal/, name);
  }
});

test("argumen yang menyimpang tidak diterima", () => {
  const { results } = collect(calls, [use("1", "security_findings", { project: "AAA", environment: "staging" }), result("1", { findings: [], total: 0 }),
    use("2", "get_maintenance_report", { project: "AAA", from: "2020-01-01" }), result("2", { openNow: 0, closed: { done: 9 } })]);
  assert.equal(results["AAA:security_findings"].data, null);
  assert.equal(results["AAA:get_maintenance_report"].data, null);
});

test("tiket milik user dan semua tiket tidak tertukar walau tool-nya sama", () => {
  const list = (ref) => ({ total: 1, items: [{ ref, type: "story", title: "t", url: "u" }] });
  const { results } = collect(calls, [use("1", "list_work_items", { project: "AAA", assignee: "me", limit: 200 }), use("2", "list_work_items", { project: "AAA", limit: 200 }), result("1", list("GW")), result("2", list("SEMUA"))]);
  const { mine, items } = mergeTagteam(null, results, ["AAA"], 1).projects.AAA;
  assert.deepEqual([mine.data.items[0].ref, items.data.items[0].ref], ["GW", "SEMUA"]);
});
