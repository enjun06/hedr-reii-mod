import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readProjects, scanServers } from "./servers.mjs";

/** Discan ulang sebelum mematikan: nomor proses bisa sudah dipakai program lain sejak layar terakhir disegarkan. */
export async function stopServer(projects, pid, created) {
  const same = (s) => s.pid === pid && s.created === created && s.stoppable;
  if (!(await scanServers(projects)).some(same)) throw new Error("Server sudah berubah atau mati, coba lagi");
  await promisify(execFile)("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }).catch(() => {});
  if ((await scanServers(projects)).some(same)) throw new Error("Server masih jalan, nggak bisa dimatikan");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pid, created] = process.argv.slice(2).map(Number);
  const error = await stopServer((await readProjects()).projects, pid, created).then(() => null, (e) => e.message);
  console.log(JSON.stringify({ error }));
}
