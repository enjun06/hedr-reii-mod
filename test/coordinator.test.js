import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ask, requestText, fillPrompt } from "../scripts/coordinator.mjs";

const project = { id: "toko", name: "TOKO", repos: [{ name: "toko-api", path: "D:/K/toko-api", base: "staging" }] };
const fake = (terminals, fail) => {
  const calls = [];
  return { calls, hc: async (args) => { calls.push(args); if (args[0] === "ls") return JSON.stringify({ terminals }); if (fail) throw new Error(fail); return args[0] === "run" ? JSON.stringify({ address: "t99", name: "coordinator" }) : ""; } };
};

test("pesan hanya berisi kode ticket dan repo; kode yang aneh ditolak", () => {
  const text = requestText("TOKO-M-65", project);
  assert.match(text, /TOKO-M-65/);
  assert.match(text, /toko-api \(D:\/K\/toko-api, base staging\)/);
  assert.throws(() => requestText("TOKO-M-65; rm -rf /", project), /Kode ticket/);
});

test("coordinator yang hidup dipakai lagi, pesan antre di sana", async () => {
  const { calls, hc } = fake([{ address: "t5", name: "coordinator", status: "working" }, { address: "t6" }]);
  assert.deepEqual(await ask("halo", { hc }), { terminal: "t5", started: false });
  assert.deepEqual(calls.at(-1), ["send", "t5", "halo"]);
});

test("belum ada: dijalankan di mode izin manual dengan pesan pertama", async () => {
  const { calls, hc } = fake([{ address: "t6" }]);
  assert.deepEqual(await ask("halo", { hc }), { terminal: "t99", started: true });
  const run = calls.at(-1);
  assert.equal(run[run.indexOf("--permission-mode") + 1], "manual");
  assert.ok(JSON.parse(run[run.indexOf("--settings") + 1]).permissions.ask.includes("Bash(*worker.mjs*)"));
  assert.equal(run.at(-1), "halo");
});

test("coordinator sedang menunggu jawaban: ada alasannya, pesan tidak dipaksakan", async () => {
  const { calls, hc } = fake([{ address: "t5", name: "coordinator", status: "blocked" }]);
  await assert.rejects(ask("halo", { hc }), /menunggu jawaban/);
  assert.equal(calls.length, 1);
});

test("prompt memakai lokasi di komputer ini", () => {
  const text = fillPrompt(readFileSync(new URL("../prompts/coordinator.md", import.meta.url), "utf8"), "C:\\Kode\\reii");
  assert.match(text, /node C:\/Kode\/reii\/scripts\/worker\.mjs/);
  assert.match(text, /C:\/Kode\/\.worktrees/);
  assert.doesNotMatch(text, /\{\{/);
});
