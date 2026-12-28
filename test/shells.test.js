import { test } from "node:test";
import assert from "node:assert/strict";
import { projectShells, runningProgram } from "../mod/shells.js";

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
