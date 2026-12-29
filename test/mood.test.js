import assert from "node:assert/strict";
import { test } from "node:test";
import { CHEER, MOVE, moving, nextMood } from "../mod/mood.js";

const run = (...steps) => steps.reduce((last, [address, status, now]) => nextMood(last, address, status, now), null);

test("selesai kerja dirayakan 5 detik lalu kembali santai", () => {
  for (const end of ["idle", "done"]) {
    const start = run(["t1", "working", 0], ["t1", end, 100]);
    assert.equal(start.mood, "done");
    assert.equal(nextMood(start, "t1", end, 100 + CHEER - 1).mood, "done");
    assert.equal(nextMood(start, "t1", end, 100 + CHEER).mood, "idle");
  }
});

test("mulai kerja lagi saat merayakan langsung sibuk", () => {
  const next = run(["t1", "working", 0], ["t1", "idle", 100], ["t1", "working", 200]);
  assert.equal(next.mood, "working");
  assert.equal(next.cheer, null);
});

test("tidak merayakan saat baru dibuka, pindah agent, atau belum ada agent", () => {
  assert.equal(run(["t1", "done", 0]).mood, "idle");
  assert.equal(run(["t1", "working", 0], ["t2", "idle", 100]).mood, "idle");
  assert.equal(run([undefined, undefined, 0]).mood, "idle");
});

test("butuh user bukan selesai", () => {
  assert.equal(run(["t1", "working", 0], ["t1", "blocked", 100]).mood, "blocked");
});

test("avatar hanya bergerak sebentar setelah suasana berubah", () => {
  const opened = run(["t1", "idle", 0], ["t1", "idle", 10]);
  assert.equal(moving(opened, 10), false);
  const busy = nextMood(opened, "t1", "working", 100);
  assert.equal(moving(busy, 100), true);
  const later = nextMood(busy, "t1", "working", 100 + MOVE);
  assert.equal(moving(later, 100 + MOVE), false);
  assert.equal(moving(nextMood(later, "t2", "working", 9000), 9000), false);
  const cheer = nextMood(later, "t1", "idle", 10_000);
  assert.deepEqual([cheer.mood, moving(cheer, 10_000)], ["done", true]);
  const calm = nextMood(cheer, "t1", "idle", 10_000 + CHEER);
  assert.deepEqual([calm.mood, moving(calm, 10_000 + CHEER)], ["idle", true]);
});
