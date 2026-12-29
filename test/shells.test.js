import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSeat, projectShells, runningProgram, stepSeat } from "../mod/shells.js";

const shell = (address, created_ms, over = {}) => ({ address, created_ms, state: "live", labels: { "reii.shell": "gudang" }, ...over });

test("semua terminal project yang masih hidup, urut waktu dibuka", () => {
  assert.deepEqual(projectShells([shell("t3", 30), shell("t2", 20), shell("t1", 10, { state: "finished" }),
    shell("t4", 5, { labels: { "reii.shell": "toko" } }), { address: "t5", state: "live" }], "gudang"), ["t2", "t3"]);
});

test("shell kosong boleh langsung ditutup, program yang jalan disebut namanya", () => {
  assert.equal(runningProgram({ program: { shell: true, name: "pwsh" } }), null);
  assert.equal(runningProgram({ program: { shell: false, name: "node" } }), "node");
  assert.equal(runningProgram({ foreground: { name: "psql.exe" } }), "psql.exe");
  assert.equal(runningProgram(undefined), null);
});

const live = (address, status = null, over = {}) => ({ address, status, state: "live", ...over });
const agentSeat = (terminal, over = {}) => ({ terminal, shell: false, main: false, back: null, ...over });
const shellSeat = (terminal, away = null) => ({ terminal, shell: true, away });

test("agent keluar tapi shell-nya hidup: panel reii tetap di terminal itu", () => {
  const next = nextSeat(agentSeat("t1"), [live("t1"), live("t2", "done")], "t2");
  assert.deepEqual(next, shellSeat("t1", "t2"));
  assert.equal(nextSeat(next, [live("t1"), live("t2", "done")], "t2"), next);
  assert.deepEqual(nextSeat(next, [live("t1", "idle"), live("t2", "done")], "t2"), agentSeat("t1"));
});

test("terminal yang mati diganti shell, kecuali worker yang mati saat agent lain masih ada", () => {
  const others = [live("t2", "done")];
  assert.deepEqual(nextSeat(agentSeat("t1", { main: true }), others, "t2"), shellSeat(null, "t2"));
  assert.deepEqual(nextSeat(agentSeat("t1"), others, "t2"), agentSeat("t2"));
  assert.deepEqual(nextSeat(agentSeat("t1"), [], null), shellSeat(null));
  assert.deepEqual(nextSeat(shellSeat("t1"), [], null), shellSeat(null));
  assert.deepEqual(nextSeat(agentSeat("t1", { back: "t5" }), [live("t5")], null), shellSeat("t5"));
});

test("agent lain hanya menggantikan shell kalau dipilih user, dan shell-nya diingat", () => {
  const seat = shellSeat("t1", "t2");
  assert.deepEqual(nextSeat(seat, [live("t1"), live("t2", "done"), live("t3", "idle")], "t3"), agentSeat("t3", { back: "t1" }));
  assert.deepEqual(nextSeat(seat, [live("t1"), live("t3", "idle")], "t3"), shellSeat("t1", "t3"));
  assert.deepEqual(nextSeat(shellSeat("t1", "t1"), [live("t1"), live("t3", "idle")], "t3"), shellSeat("t1", "t3"));
});

test("mode agent mengikuti agent yang tampil dan mencatat coordinator", () => {
  assert.deepEqual(nextSeat(null, [live("t1", "idle")], "t1"), agentSeat("t1"));
  assert.equal(nextSeat(null, [live("t1")], null), null);
  const seat = agentSeat("t1");
  assert.equal(nextSeat(seat, [live("t1", "idle")], "t1"), seat);
  assert.deepEqual(nextSeat(seat, [live("t1", "idle"), live("t2", "idle")], "t2"), agentSeat("t2"));
  assert.deepEqual(nextSeat(seat, [live("t1", "idle", { name: "coordinator" })], "t1"), agentSeat("t1", { main: true }));
});

test("pindah agent melewati shell di panel", () => {
  assert.equal(stepSeat("t1", ["t2", "t3"], "t1", 1), "t2");
  assert.equal(stepSeat("t1", ["t2", "t3"], "t1", -1), "t3");
  assert.equal(stepSeat("t1", ["t2", "t3"], "t3", 1), "t1");
  assert.equal(stepSeat("t1", ["t1"], "t1", 1), "t1");
});
