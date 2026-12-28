import { test } from "node:test";
import assert from "node:assert/strict";
import { findServers, parseNetstat } from "../mod/servers.js";

const P = [{ id: "toko", name: "TOKO", enabled: true, repos: [{ name: "toko-api", path: "D:/K/toko-api", base: "main" }] }];
const proc = (pid, parent, name, command = "") => ({ pid, parent, name, command });
const find = (listeners, processes, terminals = []) => findServers({ listeners, processes, terminals, projects: P });

test("netstat: hanya yang mendengarkan, IPv4 dan IPv6, tidak tergantung bahasa Windows", () => {
  const text = "Active Connections\r\n\r\n  Proto  Local Address  Foreign Address  State  PID\r\n"
    + "  TCP    0.0.0.0:3000   0.0.0.0:0    LISTENING   10\r\n  TCP    [::]:3000   [::]:0   MENDENGARKAN   10\r\n"
    + "  TCP    127.0.0.1:3000   127.0.0.1:5555   ESTABLISHED   10\r\n  UDP    0.0.0.0:53   *:*   11\r\n";
  assert.deepEqual(parseNetstat(text), [{ port: 3000, pid: 10 }, { port: 3000, pid: 10 }]);
});

test("project dikenali dari path command, port ganda disatukan", () => {
  const [s] = find([{ port: 3000, pid: 10 }, { port: 3000, pid: 10 }, { port: 9229, pid: 10 }], [proc(10, 1, "node.exe", '"node" D:\\K\\toko-api\\node_modules\\vite\\bin\\vite.js --token rahasia')]);
  assert.deepEqual(s, { name: "vite", script: null, kind: "web", ports: [3000, 9229], project: "toko", repo: "toko-api", pid: 10, created: null, stoppable: true });
});

test("project dikenali dari folder terminal induknya", () => {
  const processes = [proc(5, 1, "pwsh.exe"), proc(6, 5, "node.exe", "node nodemon"), proc(7, 6, "main.exe", "C:\\Temp\\main.exe")];
  const [s] = find([{ port: 8080, pid: 7 }], processes, [{ pid: 5, cwd: "D:\\K\\toko-api" }]);
  assert.deepEqual([s.name, s.project, s.repo], ["nodemon", "toko", "toko-api"]);
});

test("folder mirip tidak ikut", () => {
  assert.equal(find([{ port: 1, pid: 1 }], [proc(1, 0, "node.exe", "node D:/K/toko-api-lama/x.js")])[0].project, null);
});

test("layanan Windows dan agent dilewati, database ikut", () => {
  const processes = [proc(1, 0, "svchost.exe"), proc(2, 0, "postgres.exe"), proc(3, 5, "claude.exe"), proc(5, 0, "pwsh.exe"), proc(6, 3, "node.exe", "node mcp.js")];
  const list = find([1, 2, 3, 6].map((pid) => ({ port: 1000 + pid, pid })), processes, [{ pid: 5, cwd: "D:/K/toko-api" }]);
  assert.deepEqual(list, [{ name: "postgres", script: null, kind: "db", ports: [1002], project: null, repo: null, pid: 2, created: null, stoppable: false }]);
});

test("proses hilang atau berputar tidak membuat macet", () => {
  assert.deepEqual(find([{ port: 1, pid: 99 }], []), []);
  assert.equal(find([{ port: 1, pid: 1 }], [proc(1, 2, "node.exe"), proc(2, 1, "x.exe")]).length, 1);
});

const NPM = [
  proc(5, 1, "pwsh.exe"),
  proc(6, 5, "node.exe", '"C:\\nodejs\\node.exe" "C:\\nodejs\\node_modules\\npm\\bin\\npm-cli.js" run dev'),
  proc(7, 6, "cmd.exe", "C:\\Windows\\cmd.exe /d /s /c nodemon src/index.ts"),
  proc(8, 7, "node.exe", "node D:\\K\\toko-api\\node_modules\\nodemon\\bin\\nodemon.js src/index.ts"),
  proc(9, 8, "node.exe", "node D:\\K\\toko-api\\node_modules\\ts-node\\dist\\bin.js src/index.ts"),
];

test("runner dan script npm kebaca; yang distop induk teratasnya, bukan terminalnya", () => {
  const [s] = find([{ port: 8080, pid: 9 }], NPM, [{ pid: 5, cwd: "D:/K/toko-api" }]);
  assert.deepEqual([s.name, s.script, s.pid, s.stoppable], ["nodemon + ts-node", "npm run dev", 6, true]);
});

test("beberapa proses dari satu perintah jadi satu server", () => {
  const list = find([{ port: 8080, pid: 9 }, { port: 9229, pid: 8 }], NPM, [{ pid: 5, cwd: "D:/K/toko-api" }]);
  assert.deepEqual(list.map((s) => s.ports), [[8080, 9229]]);
});

test("Go: air dan go run", () => {
  const run = (name, command) => find([{ port: 1, pid: 7 }], [proc(5, 1, "pwsh.exe"), proc(6, 5, name, command), proc(7, 6, "main.exe", "main.exe")], [{ pid: 5, cwd: "D:/K/toko-api" }])[0];
  assert.deepEqual([run("air.exe", "air").name, run("go.exe", "go run ./cmd").name, run("go.exe", "go run ./cmd").pid], ["air", "go run", 6]);
});

test("nomor induk yang sudah dipakai proses lebih baru tidak diikuti", () => {
  const processes = [{ ...proc(6, 1, "node.exe", "node lain.js"), created: 900 }, { ...proc(7, 6, "node.exe", "node D:/K/toko-api/x.js"), created: 100 }];
  assert.equal(find([{ port: 1, pid: 7 }], processes)[0].pid, 7);
});

test("server project yang dijalankan agent tetap tampil dan stop tidak menyentuh agent", () => {
  const processes = [proc(3, 5, "claude.exe"), proc(6, 3, "node.exe", "node D:/K/toko-api/node_modules/nodemon/bin/nodemon.js"), proc(7, 6, "node.exe", "node src/index.js")];
  const [s] = find([{ port: 1, pid: 7 }], processes, [{ pid: 3, cwd: "D:/K/toko-api" }]);
  assert.deepEqual([s.project, s.pid], ["toko", 6]);
});

test("selain server project tidak bisa distop", () => {
  assert.equal(find([{ port: 1, pid: 1 }], [proc(1, 0, "node.exe", "node lain.js")])[0].stoppable, false);
});

test("stop tidak pernah naik ke shell, editor, atau agent walau perintahnya memuat path repo atau nama runner", () => {
  const parents = [["bash.exe", "bash -c 'cd D:/K/toko-api && nodemon x'"], ["pwsh.exe", "pwsh -Command nodemon D:/K/toko-api"], ["Code.exe", "Code.exe D:/K/toko-api"],
    ["cmd.exe", "cmd /k cd D:\\K\\toko-api"], ["node.exe", "node C:/npm/node_modules/@openai/codex/bin/codex.js --cd D:/K/toko-api"]];
  for (const [name, command] of parents) {
    const [s] = find([{ port: 1, pid: 7 }], [proc(6, 1, name, command), proc(7, 6, "node.exe", "node D:/K/toko-api/server.js")]);
    assert.equal(s.pid, 7, name);
  }
});

test("editor yang dibuka di folder project bukan server project", () => {
  assert.deepEqual(find([{ port: 1, pid: 7 }], [proc(7, 1, "Code.exe", '"C:\\Apps\\Code.exe" D:\\K\\toko-api')]), []);
});

test("program hasil build di dalam repo dikenali", () => {
  assert.equal(find([{ port: 1, pid: 7 }], [proc(7, 1, "api.exe", '"D:\\K\\toko-api\\bin\\api.exe" --port 1')])[0].repo, "toko-api");
});

const MIXED = [proc(5, 1, "pwsh.exe"), proc(6, 5, "node.exe", '"node" "C:\\npm\\bin\\npm-cli.js" run dev'), proc(7, 6, "node.exe", "node D:/K/toko-api/node_modules/nodemon/bin/nodemon.js"), proc(8, 6, "redis-server.exe", "redis-server")];

test("satu perintah yang juga menjalankan database tidak bisa distop, urutan port tidak berpengaruh", () => {
  for (const listeners of [[{ port: 3000, pid: 7 }, { port: 6379, pid: 8 }], [{ port: 6379, pid: 8 }, { port: 3000, pid: 7 }]]) {
    const [s] = find(listeners, MIXED, [{ pid: 5, cwd: "D:/K/toko-api" }]);
    assert.deepEqual([s.kind, s.project, s.stoppable, s.mixed], ["web", "toko", false, true]);
  }
});

test("anak yang tidak membuka port atau lewat shell tetap diperiksa, karena stop mematikan seluruh pohon", () => {
  const start = [proc(6, 1, "node.exe", "node D:/K/toko-api/node_modules/nodemon/bin/nodemon.js"), proc(7, 6, "node.exe", "node D:/K/toko-api/x.js"), proc(8, 6, "bash.exe", "bash")];
  const stoppable = (extra) => find([{ port: 1, pid: 7 }], [...start, extra])[0].stoppable;
  assert.equal(stoppable(proc(9, 8, "postgres.exe", "postgres")), false);
  assert.equal(stoppable(proc(9, 8, "claude.exe", "claude")), false);
  assert.equal(stoppable(proc(9, 8, "esbuild.exe", "esbuild")), true);
});

test("satu perintah untuk dua project tidak bisa distop", () => {
  const projects = [...P, { id: "lain", name: "Lain", enabled: true, repos: [{ name: "web", path: "D:/K/web", base: "main" }] }];
  const processes = [proc(6, 1, "cmd.exe", "cmd /c dev-all.bat"), proc(7, 6, "node.exe", "node D:/K/toko-api/a.js"), proc(8, 6, "node.exe", "node D:/K/web/b.js")];
  const [s] = findServers({ listeners: [{ port: 1, pid: 7 }, { port: 2, pid: 8 }], processes, terminals: [], projects });
  assert.equal(s.stoppable, false);
});
