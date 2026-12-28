import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseProjects } from "../mod/projects.js";
import { findServers, parseNetstat } from "../mod/servers.js";

const run = async (command, args) => (await promisify(execFile)(command, args, { maxBuffer: 32 * 1024 * 1024, windowsHide: true })).stdout;

async function terminals() {
  const { terminals: list } = JSON.parse(await run("hc", ["ls", "--json"]));
  const found = await Promise.all(list.map((t) => run("hc", ["get", t.address, "--json"]).then(JSON.parse, () => null)));
  return found.filter(Boolean).map(({ pid, cwd }) => ({ pid, cwd }));
}

const QUERY = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine,CreationDate"
  + " | Select-Object @{n='pid';e={$_.ProcessId}},@{n='parent';e={$_.ParentProcessId}},@{n='name';e={$_.Name}},@{n='command';e={$_.CommandLine}},@{n='created';e={([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}} | ConvertTo-Json -Compress";

export async function readProjects() {
  const { projects, error } = parseProjects(await readFile(join(resolve(import.meta.dirname, ".."), "state", "projects.json"), "utf8").catch(() => ""));
  return { projects, error };
}

export async function scanServers(projects) {
  const [net, processes, terms] = await Promise.all([
    run("netstat", ["-ano"]),
    run("powershell", ["-NoProfile", "-NonInteractive", "-Command", QUERY]).then(JSON.parse),
    terminals().catch(() => []),
  ]);
  return findServers({ listeners: parseNetstat(net), processes, terminals: terms, projects });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await scanServers((await readProjects()).projects)));
}
