import { test } from "node:test";
import assert from "node:assert/strict";
import { changeFile, matchProject, parseProjects, projectRows, toggleRepo, toggleRow, shellFolder } from "../mod/projects.js";

const P = [
  { id: "toko", name: "TOKO", tagteam: "TOKO", color: "#6db6f2", enabled: true, repos: [{ name: "toko-api", path: "D:/Work/Kode/toko-api", github: null, base: "staging" }] },
  { id: "klinik", name: "KLINIK", tagteam: "KLINIK", color: "#93c48a", enabled: false, repos: [{ name: "klinik", path: "D:/Work/Kode/klinik/klinik", github: null, base: "staging" }] },
];
const scanned = (group, name, branches = ["staging"]) =>
  ({ group, name, path: `D:/Work/Kode/${group === name ? name : `${group}/${name}`}`, github: `a/${name}`, base: "staging", branches });

test("cocokkan folder", () => {
  assert.equal(matchProject("D:\\Work\\Kode\\toko-api\\src", P).id, "toko");
  assert.equal(matchProject("d:/work/kode/TOKO-API", P).id, "toko");
  assert.equal(matchProject("D:\\Work\\Kode\\.worktrees\\toko-api\\TOKO-M-12", P).id, "toko");
  assert.equal(matchProject("D:\\Work\\Kode\\toko-api-lama", P), null);
  assert.equal(matchProject("D:\\Work\\Kode", P), null);
  assert.equal(matchProject("", P), null);
});

test("projects.json rusak memberi pesan, bukan crash", () => {
  assert.match(parseProjects("{").error, /projects\.json/);
  assert.deepEqual(parseProjects("{").projects, []);
  assert.match(parseProjects('{"projects":[{"id":"x"}]}').error, /projects\.json/);
  assert.match(parseProjects('{"projects":[{"id":"x","name":"X","repos":[null]}]}').error, /projects\.json/);
  assert.equal(parseProjects(JSON.stringify({ projects: P })).error, null);
});

test("baris: project dari config dulu, lalu folder yang belum dipakai", () => {
  const rows = projectRows(P, [scanned("toko-api", "toko-api"), scanned("baru", "satu"), scanned("baru", "dua")]);
  assert.deepEqual(rows.map((r) => [r.name, r.enabled, r.repos.length]), [["TOKO", true, 1], ["KLINIK", false, 1], ["baru", false, 2]]);
  assert.equal(rows[0].repos[0].warning, null);
  assert.equal(rows[1].repos[0].warning, "Folder tidak ada");
});

test("base yang tidak ada di remote diberi peringatan", () => {
  const [row] = projectRows(P, [scanned("toko-api", "toko-api", ["main"])]);
  assert.equal(row.repos[0].warning, "Branch staging tidak ada di remote");
});

test("centang folder baru membuat project, lepas centang tidak menghapus", () => {
  const rows = projectRows(P, [scanned("toko-api", "toko-api"), scanned("klinik", "lain")]);
  const added = toggleRow(P, rows[2]);
  assert.equal(added.length, 3);
  assert.notEqual(added[2].id, "klinik");
  assert.equal(added[2].tagteam, null);
  assert.deepEqual(added[2].repos, [{ name: "lain", path: "D:/Work/Kode/klinik/lain", github: "a/lain", base: "staging" }]);
  const off = toggleRow(P, rows[0]);
  assert.equal(off.length, 2);
  assert.equal(off[0].enabled, false);
  assert.equal(P[0].enabled, true);
});

test("simpan memakai isi file terbaru, jadi edit manual tidak tertimpa", async () => {
  let file = JSON.stringify({ catatan: "punya user", projects: [{ ...P[0], color: "#123456" }] });
  const io = { read: async () => file, write: async (text, expected) => { assert.equal(expected, file); file = text; } };
  await changeFile(io, (projects) => toggleRow(projects, { id: "toko" }));
  const saved = JSON.parse(file);
  assert.deepEqual([saved.catatan, saved.projects[0].color, saved.projects[0].enabled], ["punya user", "#123456", false]);
});

test("file rusak tidak ditimpa", async () => {
  await assert.rejects(changeFile({ read: async () => "{", write: async () => assert.fail("tertulis") }, (p) => p), /projects\.json/);
});

test("klik dua kali pada folder baru tidak membuat project ganda", () => {
  const row = projectRows(P, [scanned("baru", "satu")])[2];
  const twice = toggleRow(toggleRow(P, row), row);
  assert.deepEqual(twice.map((p) => [p.id, p.enabled]), [["toko", true], ["klinik", false], ["baru", false]]);
});

const TWO = [{ ...P[0], repos: [...P[0].repos, { name: "toko-fe", path: "D:/Work/Kode/toko-fe", github: null, base: "staging" }] }];
const on = (project) => project.repos.filter((r) => r.enabled !== false).map((r) => r.name);

test("lepas centang satu repo: repo lain dan project-nya tetap dipantau", () => {
  const [row] = projectRows(TWO, []);
  const [off] = toggleRepo(TWO, row, "d:\\work\\kode\\toko-fe");
  assert.deepEqual([off.enabled, off.repos.length, on(off)], [true, 2, ["toko-api"]]);
  assert.deepEqual(on(toggleRepo([off], row, TWO[0].repos[1].path)[0]), ["toko-api", "toko-fe"]);
  assert.deepEqual(on(TWO[0]), ["toko-api", "toko-fe"]);
});

test("centang repo di project yang mati atau baru: hanya repo itu yang dipantau", () => {
  const off = [{ ...TWO[0], enabled: false }];
  const [old] = toggleRepo(off, projectRows(off, [])[0], TWO[0].repos[1].path);
  assert.deepEqual([old.enabled, on(old)], [true, ["toko-fe"]]);
  const row = projectRows(P, [scanned("baru", "satu"), scanned("baru", "dua")])[2];
  const added = toggleRepo(P, row, row.repos[1].path);
  assert.deepEqual([added.length, added[2].name, added[2].enabled, on(added[2])], [3, "baru", true, ["dua"]]);
});

test("lepas centang repo terakhir mematikan project; dinyalakan lagi, pilihannya kembali", () => {
  const row = projectRows(TWO, [])[0];
  const one = toggleRepo(TWO, row, TWO[0].repos[1].path);
  const none = toggleRepo(one, row, TWO[0].repos[0].path);
  assert.equal(none[0].enabled, false);
  assert.deepEqual(projectRows(none, [])[0].repos.map((r) => r.enabled), [false, false]);
  const back = toggleRow(none, row);
  assert.deepEqual([back[0].enabled, on(back[0])], [true, ["toko-api"]]);
});

test("terminal project dibuka di folder yang memuat semua repo-nya", () => {
  const at = (...paths) => shellFolder({ repos: paths.map((path) => ({ path })) });
  assert.equal(at("D:/Work/klinik/klinik", "D:/Work/klinik/klinik-fe"), "D:/Work/klinik");
  assert.equal(at("D:\\Work\\klinik\\klinik", "D:\\Work\\klinik\\klinik-fe"), "D:\\Work\\klinik");
  assert.equal(at("D:/Work/satu"), "D:/Work/satu");
  assert.equal(at(), null);
});
