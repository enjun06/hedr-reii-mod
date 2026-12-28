import { test } from "node:test";
import assert from "node:assert/strict";
import { detailOf, explorerTabs, filterItems, hours, overview, prsToday, summaryText, timeline, tagteamNeeds } from "../mod/explorer.js";

const got = (data) => ({ data, error: null, at: 1 });
const lost = (error) => ({ data: null, error, at: null });
const item = (n, type, over) => ({ ref: `AAA-${n}`, type, title: `Judul ${n}`, status: "TODO", priority: "NORMAL", assignee: null, feature: null, url: `https://t.test/${n}`, ...over });
const PART = {
  items: got({ total: 5, items: [item(1, "story", { feature: "#9 Fitur: X" }), item(2, "story", { feature: "#9 Fitur: X", status: "IN_PROGRESS" }), item(3, "issue"), item(4, "maintenance"), item(6, "story", { ref: "AAA-T-6", feature: "#9 Fitur: X" })] }),
  mine: got({ total: 5, items: [item(3, "issue"), item(4, "maintenance"), item(5, "maintenance", { priority: "URGENT" }), item(6, "story", { ref: "AAA-T-6" }), item(1, "story")] }),
  report: got({ to: "2026-01-15", openNow: 2, closed: { done: 3 }, items: [] }),
  security: got({ environments: [{ name: "production", is_production: true, open: { CRITICAL: 1, HIGH: 24, MEDIUM: 9 }, committed_secrets: 1 }, { name: "staging", is_production: false, open: { CRITICAL: 9, HIGH: 9 }, committed_secrets: 5 }], url: "https://t.test/sec" }),
  findings: got({ total: 42, findings: [{ id: "f", severity: "HIGH", rule: "CVE-1", title: "Celah", library: "lib", installed: "1", fixed_in: "2", effect: "Bahaya", fix_steps: [{ do: "Upgrade", code: "npm i lib@2" }], repo: "BE", file: "x" }] }),
  docs: got({ flows: [{ id: "d", title: "Alur", steps: 3, checklist: 4, published: true, outdated: true, open_feedback: 1, integration: [{ platform: "WEB", done: 2, total: 4 }], url: "https://t.test/d" }] }),
};
const tab = (id, part = PART) => explorerTabs("AAA", part).find((t) => t.id === id);

test("tiap jenis masuk tab-nya, urgent paling atas", () => {
  assert.deepEqual(explorerTabs("AAA", PART).map((t) => [t.id, t.count]), [["maintenance", 2], ["feature", 1], ["bug", 1], ["security", 42], ["docs", 1]]);
  assert.deepEqual(tab("maintenance").items.map((i) => i.ref), ["AAA-5", "AAA-4"]);
});

test("tiket orang lain tidak ikut di maintenance dan bug", () => {
  const part = { ...PART, mine: got({ total: 0, items: [] }) };
  assert.deepEqual(["maintenance", "bug"].map((id) => tab(id, part).count), [0, 0]);
});

test("isi feature: story-nya saja, tanpa subtask, yang dikerjakan paling atas", () => {
  assert.deepEqual(tab("feature").items[0].stories.map((s) => s.ref), ["AAA-2", "AAA-1"]);
});

test("feature dikumpulkan dari story, detailnya pakai kode F", () => {
  assert.deepEqual([tab("feature").items[0].ref, tab("feature").items[0].title, tab("feature").items[0].meta], ["AAA-F-9", "Fitur: X", "2 story"]);
});

test("gagal: jumlah null dengan alasan, tab lain tetap ada", () => {
  const part = { ...PART, items: lost("putus") };
  assert.deepEqual([tab("feature", part).count, tab("feature", part).error, tab("docs", part).count], [null, "putus", 1]);
  assert.equal(explorerTabs("AAA", undefined)[0].count, null);
});

test("angka project: null kalau belum terbaca, terpotong diberi tanda", () => {
  assert.deepEqual(overview(PART, "2026-01-15"), { maintenance: "2", done: 3, bug: "1", security: 25, secret: 1 });
  assert.deepEqual(overview(undefined), { maintenance: null, done: null, bug: null, security: null, secret: null });
  assert.equal(overview({ ...PART, mine: got({ ...PART.mine.data, total: 300 }) }).maintenance, "2+");
});

test("cari di kode dan judul", () => {
  assert.deepEqual(filterItems(tab("feature").items[0].stories, "judul 1").map((i) => i.ref), ["AAA-1"]);
  assert.equal(filterItems(tab("feature").items[0].stories, "aaa-").length, 2);
});

test("butuh lu dari Tagteam: maintenance urgent, secret, docs outdated; staging tidak dihitung", () => {
  const needs = tagteamNeeds([{ id: "a", name: "A", tagteam: "AAA", enabled: true, repos: [] }, { id: "b", name: "B", tagteam: null, enabled: true, repos: [] }], { projects: { AAA: PART } });
  assert.deepEqual(needs.map((n) => [n.kind, n.ref]), [["urgent", "https://t.test/5"], ["secret", "https://t.test/sec"], ["docs", "https://t.test/d"]]);
});

test("jam", () => {
  assert.deepEqual([hours(5280), hours(1800), hours(0), hours(null)], ["1j 28m", "30m", "0m", "-"]);
});

test("timeline: blok bersambung sejenis digabung, posisi antara 0 dan 1", () => {
  const b = (from, to, category) => ({ from: `2026-01-15T0${from}:00.000Z`, to: `2026-01-15T0${to}:00.000Z`, category });
  const line = timeline([b("1:00", "1:30", "TICKET"), b("1:30", "2:00", "TICKET"), b("2:30", "3:00", "CHAT")]);
  assert.deepEqual(line.segments, [{ start: 0, end: 0.5, category: "TICKET" }, { start: 0.75, end: 1, category: "CHAT" }]);
  assert.equal(timeline([]), null);
});

test("PR hari ini hanya repo yang dipantau", () => {
  const start = Date.parse("2026-01-15T00:00:00Z");
  const pr = (repo, createdAt, closedAt, state) => ({ repository: { nameWithOwner: repo }, createdAt, closedAt, state });
  const projects = [{ enabled: true, repos: [{ github: "O/x" }] }];
  assert.deepEqual(prsToday([pr("o/X", "2026-01-15T01:00:00Z", "2026-01-15T02:00:00Z", "merged"), pr("o/x", "2026-01-10T01:00:00Z", "2026-01-15T02:00:00Z", "merged"),
    pr("o/x", "2026-01-15T01:00:00Z", null, "open"), pr("lain/y", "2026-01-15T01:00:00Z", null, "open"), pr("o/x", "2026-01-01T01:00:00Z", "2026-01-15T02:00:00Z", "closed")], projects, start), { created: 2, merged: 2 });
  assert.equal(prsToday(null, projects, start), null);
});

test("ringkasan: yang belum terbaca ditulis -, bukan 0", () => {
  const text = summaryText({ date: "Kamis, 15 Januari 2026", workSec: 5280, done: [["A", 3], ["B", null]], prs: null, tokens: "12 jt", cost: "$9,80" });
  assert.equal(text, "Kamis, 15 Januari 2026\nJam kerja: 1j 28m\nMaintenance selesai: A 3, B -\nPR: -\nToken: 12 jt ($9,80)");
});

test("detail ticket: story, maintenance, feature", () => {
  const story = detailOf({ board: { status: "TODO", priority: "HIGH", assignee: "Budi", feature: "#9 F" }, detail: { story: { title: "S" }, current: { body: "Isi", acceptanceCriteria: [{ id: "1", text: "Syarat" }] } } });
  assert.deepEqual([story.title, story.sections], ["S", [{ label: "Deskripsi", lines: ["Isi"] }, { label: "Acceptance criteria", lines: ["1. Syarat"] }]]);
  const issue = detailOf({ board: { status: "TODO" }, detail: { issue: { title: "M", body: "Rusak" }, comments: [{ body: "Halo", createdBy: { name: "Ani" } }] } });
  assert.deepEqual(issue.sections, [{ label: "Deskripsi", lines: ["Rusak"] }, { label: "Komentar", lines: ["Ani: Halo"] }]);
  const feature = detailOf({ detail: { feature: { title: "F", summary: "Ringkas", currentStage: "QA" }, stages: [{ stage: "REQUIREMENT", status: "COMPLETED" }, { stage: "QA", status: "IN_PROGRESS" }], stories: [{ ref: "AAA-S-1", title: "S", status: "TODO" }] } });
  assert.deepEqual([feature.stages.map((s) => s.stage), feature.sections[1]], [["REQUIREMENT", "QA"], { label: "Story", lines: ["AAA-S-1 S (Todo)"] }]);
});

test("timeline: jeda pendek di pekerjaan yang sama tidak memecah blok", () => {
  const at = (minute) => new Date(Date.UTC(2026, 0, 15, 1, minute)).toISOString();
  const b = (from, to, category = "TICKET") => ({ from: at(from), to: at(to), category });
  assert.equal(timeline([b(0, 1), b(3, 4), b(6, 7)]).segments.length, 1);
  assert.equal(timeline([b(0, 1), b(20, 21)]).segments.length, 2);
  assert.equal(timeline([b(0, 1), b(1, 2, "CHAT"), b(2, 3)]).segments.length, 3);
});

test("maintenance selesai kemarin tidak tampil sebagai hari ini", () => {
  assert.deepEqual([overview(PART, "2026-01-16").done, overview(PART, "2026-01-16").maintenance], [null, "2"]);
});

test("feedback FE yang terbuka masuk Butuh lu, kendala dan pertanyaan di atas", () => {
  const open = (kind, message) => ({ id: message, kind, platform: "WEB", message, reporter: "Agent · Ani" });
  const feedback = got({ total: 3, flows: [{ title: "Alur", url: "https://t.test/f", open: [open("FEEDBACK", "Kolom\nberbeda"), open("ISSUE", "Error 500")] }, { title: "Lain", url: "https://t.test/g", open: [open("QUESTION", "Boleh null?")] }] });
  const needs = tagteamNeeds([{ id: "a", name: "A", tagteam: "AAA", enabled: true, repos: [] }], { projects: { AAA: { feedback } } });
  assert.deepEqual(needs, [
    { kind: "feedback", text: "A: kendala FE Web, Error 500", ref: "https://t.test/f", action: "open" },
    { kind: "feedback", text: "A: pertanyaan FE Web, Boleh null?", ref: "https://t.test/g", action: "open" },
    { kind: "feedback", text: "A: feedback FE Web, Kolom berbeda", ref: "https://t.test/f", action: "open" },
  ]);
});
