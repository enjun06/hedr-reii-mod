import assert from "node:assert/strict";
import { test } from "node:test";
import { CHEER, nextMood } from "../mod/mood.js";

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
