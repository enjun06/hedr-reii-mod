import { test } from "node:test";
import assert from "node:assert/strict";
import { activeProjects, ago, dayPart, formatMoney, formatTokens, inFlight, needsYou, overviewRows, prsIncomplete, stamp } from "../mod/view-model.js";

const project = (id, repos, enabled = true) => ({ id, name: id.toUpperCase(), color: "#ffffff", enabled, repos: repos.map((r) => ({ name: r, path: `D:/${r}`, github: `a/${r}`, base: "main" })) });
const pr = (over) => ({ repo: "a/x", number: 3, title: "Judul", url: "https://github.com/a/x/pull/3", mine: true, ci: "fail", updatedAt: 1, ...over });
const got = (...prs) => ({ prs, error: null, at: 1 });

test("angka", () => {
  assert.equal(formatTokens(12_504_584), "12,5 jt");
  assert.equal(formatTokens(950), "950");
  assert.equal(formatTokens(15_400), "15,4 rb");
  assert.equal(formatTokens(15_000), "15 rb");
  assert.equal(formatTokens(999_990), "1 jt");
  assert.equal(formatTokens(null), "-");
  assert.equal(formatMoney(null), "-");
  assert.equal(formatMoney(9.8), "$9,80");
});

test("waktu", () => {
  const now = new Date(2026, 0, 15, 9, 5).getTime();
  assert.equal(ago(null, now), "-");
  assert.equal(ago(now - 20_000, now), "baru saja");
  assert.equal(ago(now - 5 * 60_000, now), "5 mnt lalu");
  assert.equal(ago(now - 3 * 3_600_000, now), "3 jam lalu");
  assert.equal(ago(now - 50 * 3_600_000, now), "2 hari lalu");
  assert.deepEqual(stamp(now), { date: "Kamis, 15 Januari 2026", time: "09:05" });
});

test("butuh lu: agent blocked dan CI gagal milik user, bukan PR orang lain", () => {
  const items = needsYou({
    agents: [{ address: "t1", status: "blocked", title: "Kerja" }, { address: "t2", status: "working", title: "Lain" }],
    prs: { "a/x": got(pr(), pr({ number: 4, mine: false }), pr({ number: 5, ci: "pass" })), "a/mati": got(pr({ number: 9 })), "a/y": { prs: null, error: "x", at: null } },
    projects: [project("p", ["x", "y"]), project("off", ["mati"], false)],
  });
  assert.deepEqual(items.map((i) => [i.kind, i.ref, i.action]), [["agent", "t1", "focus"], ["ci", "https://github.com/a/x/pull/3", "open"]]);
  assert.match(items[1].text, /#3 Judul/);
});

test("PR belum terbaca tampil null, bukan 0", () => {
  const rows = overviewRows([project("p", ["x"]), project("q", ["y"]), project("off", ["z"], false)], { "a/y": got() }, null);
  assert.deepEqual(rows.map((r) => [r.id, r.prOpen, r.ciFail]), [["p", null, null], ["q", 0, 0]]);
});

test("sebagian repo gagal: angka yang ada dipakai, error ikut", () => {
  const [row] = overviewRows([project("p", ["x", "y"])], { "a/x": got(pr({ mine: false }), pr({ ci: "pass" })), "a/y": { prs: null, error: "Nggak ada akses", at: null } }, null);
  assert.deepEqual([row.prOpen, row.ciFail, row.error], [2, 1, "Nggak ada akses"]);
});

test("folder project hilang ditandai, belum discan tidak", () => {
  const projects = [project("p", ["x"]), project("q", ["y"])];
  assert.deepEqual(overviewRows(projects, {}, [{ path: "d:/X" }]).map((r) => r.missing), [false, true]);
  assert.deepEqual(overviewRows(projects, {}, null).map((r) => r.missing), [false, false]);
});

test("PR yang belum atau gagal terbaca ditandai belum lengkap", () => {
  const projects = [project("p", ["x"]), project("off", ["y"], false)];
  assert.equal(prsIncomplete(projects, {}), true);
  assert.equal(prsIncomplete(projects, { "a/x": { prs: [], error: "x", at: 1 } }), true);
  assert.equal(prsIncomplete(projects, { "a/x": got() }), false);
});

test("bagian hari", () => {
  assert.deepEqual([3, 4, 10, 11, 14, 15, 17, 18, 23, 0].map((h) => dayPart(h).label),
    ["Malam, jangan begadang", "Pagi, semangat!", "Pagi, semangat!", "Siang, udah makan?", "Siang, udah makan?", "Sore, dikit lagi!", "Sore, dikit lagi!", "Malam, jangan begadang", "Malam, jangan begadang", "Malam, jangan begadang"]);
});

test("repo yang tidak dipantau hilang dari project aktif dan hitungan PR", () => {
  const repos = [{ name: "a", path: "D:/a", github: "o/a", base: "main" }, { name: "b", path: "D:/b", github: "o/b", base: "main", enabled: false }];
  const projects = [{ id: "x", name: "X", enabled: true, repos }];
  const got = { prs: [{ number: 1, ci: "fail" }], error: null, at: 1 };
  assert.deepEqual(activeProjects(projects)[0].repos.map((r) => r.name), ["a"]);
  assert.equal(overviewRows(projects, { "o/a": got, "o/b": got }, null)[0].prOpen, 1);
});

test("penanda jalan kedaluwarsa sendiri, termasuk penanda lama yang tersimpan sebagai true", () => {
  const now = 1_800_000_000_000;
  assert.equal(inFlight(now - 5_000, now), true);
  assert.equal(inFlight(now - 131_000, now), false);
  for (const idle of [0, undefined, null, true, false]) assert.equal(inFlight(idle, now), false);
});
