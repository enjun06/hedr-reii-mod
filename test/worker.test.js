import { test } from "node:test";
import assert from "node:assert/strict";
import { constants } from "node:os";
import { launch } from "../scripts/worker.mjs";

const project = { id: "gudang", name: "Gudang", repos: [{ name: "gudang-web", path: "D:/K/gudang-web", base: "staging-v3" }] };
const job = { task: "GDG-M-108", project, repo: "gudang-web", plan: "1. Ubah DetailRack.jsx" };

/** `live` = worker yang hidup; `same` = worker hidup untuk task dan repo yang sama. */
const fake = ({ live = [], same = [], info = {}, screen = {}, folder = false, branch = "GDG-M-108" } = {}) => {
  const calls = [];
  return {
    calls,
    find: (name) => calls.find((c) => c.includes(name)),
    deps: {
      now: () => 1000,
      priority: (...args) => calls.push(["priority", ...args]),
      parent: "t4",
      exists: () => folder,
      hc: async (args) => {
        calls.push(args);
        if (args[0] === "ls") return JSON.stringify({ terminals: args.some((a) => a.startsWith("reii.task=")) ? same : live });
        if (args[0] === "read") return screen[args[1]] ?? "";
        if (args[0] === "get") return JSON.stringify({ t9: { pid: 77 }, ...info }[args[1]]);
        return JSON.stringify({ address: "t9" });
      },
      git: async (args) => { calls.push(args); return args.includes("--show-current") ? `${branch}\n` : ""; },
    },
  };
};
const working = (n) => Array.from({ length: n }, (_, i) => ({ address: `t${i}`, status: "working" }));

test("worktree baru dari base remote, lalu Claude Code auto mode di terminal sendiri", async () => {
  const f = fake();
  const result = await launch(job, f.deps);
  assert.equal(result.terminal, "t9");
  assert.equal(result.reused, false);
  assert.match(result.path, /\.worktrees[\\/]gudang-web[\\/]GDG-M-108$/);
  assert.deepEqual(f.find("fetch"), ["-C", "D:/K/gudang-web", "fetch", "origin", "staging-v3"]);
  assert.deepEqual(f.find("add"), ["-C", "D:/K/gudang-web", "worktree", "add", "--no-track", "-b", "GDG-M-108", result.path, "origin/staging-v3"]);
  const run = f.find("run");
  assert.ok(run.includes("--outlive-parent"));
  assert.ok(!run.includes("--no-parent")); // tanpa induk, coordinator tidak diberi tahu
  assert.equal(run[run.indexOf("--cwd") + 1], result.path);
  assert.equal(run[run.indexOf("--permission-mode") + 1], "auto");
  assert.ok(!JSON.parse(run[run.indexOf("--settings") + 1]).permissions.deny.includes("Edit"));
  for (const label of ["reii.worker=1", "reii.task=GDG-M-108", "reii.project=gudang", "reii.repo=gudang-web", "reii.started=1000"]) assert.ok(run.includes(label), label);
  assert.match(run.at(-1), /Ubah DetailRack\.jsx/);
});

test("worker kelima ditolak; yang sudah selesai tidak dihitung", async () => {
  const full = fake({ live: working(4) });
  await assert.rejects(launch(job, full.deps), /4 worker/);
  assert.equal(full.find("add"), undefined);
  await launch(job, fake({ live: [...working(3), { address: "t7", status: "idle" }, { address: "t8", status: "done" }] }).deps);
});

test("worker yang selesai lebih dari 10 menit ditutup; yang baru selesai, idle, atau jalan lagi dibiarkan", async () => {
  const limit = 600_000;
  const done = (status_ms, state = "done") => ({ status: { state }, status_ms, title: "lama", cwd: "D:/K" });
  const f = fake({
    live: [{ address: "t1", status: "done" }, { address: "t2", status: "done" }, { address: "t3", status: "idle" }, { address: "t4", status: "done" }, { address: "t5", status: "done" }],
    info: { t1: done(0), t2: done(limit), t4: done(0, "working") }, // t5: get gagal
  });
  const result = await launch(job, { ...f.deps, now: () => 2 * limit });
  assert.deepEqual(f.calls.filter((c) => c[0] === "kill"), [["kill", "t1"]]);
  assert.deepEqual(result.closed, [{ terminal: "t1", title: "lama", cwd: "D:/K" }]);
  assert.equal(result.terminal, "t9");
});

test("worker yang masih menunggu keputusan user tidak ditutup dan pertanyaannya dikembalikan", async () => {
  const old = { status: { state: "done" }, status_ms: 0, title: "lama", cwd: "D:/K" };
  const f = fake({
    live: [{ address: "t1", status: "done" }, { address: "t2", status: "done" }],
    info: { t1: old, t2: old },
    screen: { t1: "BUTUH KEPUTUSAN: tidak ada\n  BUTUH KEPUTUSAN: pakai maxAge 24 jam?\n", t2: "BUTUH KEPUTUSAN: pakai A?\nBUTUH KEPUTUSAN: tidak ada\n" },
  });
  const result = await launch(job, { ...f.deps, now: () => 7_200_000 });
  assert.deepEqual(result.waiting, [{ terminal: "t1", title: "lama", question: "pakai maxAge 24 jam?" }]);
  assert.deepEqual(f.calls.filter((c) => c[0] === "kill"), [["kill", "t2"]]);
});

test("worker jalan dengan prioritas rendah dan tanpa Hoppscotch; gagal mengatur prioritas tidak menggagalkannya", async () => {
  const f = fake();
  await launch(job, f.deps);
  assert.deepEqual(f.find("priority"), ["priority", 77, constants.priority.PRIORITY_BELOW_NORMAL]);
  const run = f.find("run");
  assert.deepEqual(JSON.parse(run[run.indexOf("--settings") + 1]).deniedMcpServers, [{ serverName: "hoppscotch" }]);
  const result = await launch(job, { ...fake().deps, priority: () => { throw new Error("EPERM"); } });
  assert.equal(result.terminal, "t9");
});

test("task yang sama di repo yang sama tidak dijalankan dobel", async () => {
  const f = fake({ same: [{ address: "t3", status: "idle" }] });
  await assert.rejects(launch(job, f.deps), /t3/);
  assert.equal(f.find("add"), undefined);
});

test("nama aneh, repo asing, dan rencana kosong ditolak sebelum menyentuh apa pun", async () => {
  for (const bad of [{ task: "../x" }, { task: "a; rm -rf /" }, { task: "-b" }, { task: "staging-v3" }, { task: "main" }, { repo: "lain" }, { plan: "  " }]) {
    const f = fake();
    await assert.rejects(launch({ ...job, ...bad }, f.deps), JSON.stringify(bad));
    assert.equal(f.calls.length, 0);
  }
});

test("worktree lama dipakai lagi, kecuali isinya branch lain", async () => {
  const f = fake({ folder: true });
  assert.equal((await launch(job, f.deps)).reused, true);
  assert.equal(f.find("add"), undefined);
  await assert.rejects(launch(job, fake({ folder: true, branch: "lain" }).deps), /branch lain/);
});

test("cek: jalan di folder repo tanpa menyentuh git, tidak bisa mengedit, dan tidak bentrok dengan worker yang mengerjakan", async () => {
  const f = fake();
  const result = await launch({ ...job, plan: "Kenapa slot tidak muncul?", check: true }, f.deps);
  assert.deepEqual(result, { terminal: "t9", path: "D:/K/gudang-web", reused: false, closed: [], waiting: [] });
  assert.equal(f.find("-C"), undefined);
  const run = f.find("run");
  assert.equal(run[run.indexOf("--cwd") + 1], "D:/K/gudang-web");
  assert.ok(run.includes("reii.task=cek-GDG-M-108"));
  const { deny } = JSON.parse(run[run.indexOf("--settings") + 1]).permissions;
  for (const rule of ["Edit", "Write", "Bash(git commit*)", "Bash(git push*)", "Read(**/.env)"]) assert.ok(deny.includes(rule), rule);
  assert.match(run[run.indexOf("--append-system-prompt-file") + 1], /check\.md$/);
  assert.match(run.at(-1), /Kenapa slot tidak muncul\?/);
  assert.doesNotMatch(run.at(-1), /disetujui/);
});

test("worker disuruh melapor ke terminal yang menjalankannya; tanpa induk, tidak ada yang dilapori", async () => {
  for (const check of [false, true]) {
    const f = fake();
    await launch({ ...job, check }, f.deps);
    const run = f.find("run");
    assert.match(run.at(-1), /hc send t4 /);
    const { allow, deny } = JSON.parse(run[run.indexOf("--settings") + 1]).permissions;
    assert.deepEqual(allow, ["Bash(hc send t4 *)"]);
    assert.ok(deny.includes("Bash(git push*)"));
    const alone = fake();
    await launch({ ...job, check }, { ...alone.deps, parent: null });
    assert.doesNotMatch(alone.find("run").at(-1), /hc send/);
  }
});
