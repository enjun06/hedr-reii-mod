import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanServers } from "../scripts/servers.mjs";
import { stopServer } from "../scripts/stop-server.mjs";

test("stop mematikan induk dan anaknya, tapi hanya kalau prosesnya masih yang sama", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "reii-stop-"));
  await writeFile(join(dir, "child.mjs"), 'import http from "node:http"; http.createServer().listen(0, "127.0.0.1", () => process.send("siap"));');
  await writeFile(join(dir, "parent.mjs"), 'import { fork } from "node:child_process"; fork(new URL("child.mjs", import.meta.url)).on("message", () => console.log("siap"));');
  const parent = spawn(process.execPath, [join(dir, "parent.mjs")], { stdio: ["ignore", "pipe", "inherit"] });
  const closed = new Promise((done) => parent.on("exit", done));
  t.after(async () => { parent.kill(); await closed; await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  await new Promise((done) => parent.stdout.once("data", done));

  const projects = [{ id: "uji", name: "Uji", repos: [{ name: "uji", path: dir, base: "main" }] }];
  const mine = async () => (await scanServers(projects)).find((s) => s.project === "uji");
  const server = await mine();
  assert.ok(server.created > 0);
  await assert.rejects(stopServer(projects, server.pid, server.created - 1), /sudah berubah/);
  assert.ok(await mine());
  await stopServer(projects, server.pid, server.created);
  await closed;
  assert.equal(await mine(), undefined);
});
