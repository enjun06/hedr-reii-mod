import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readProjects } from "./servers.mjs";

const NAME = "coordinator";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Peluncur worker selalu minta izin, walau user pernah memilih "jangan tanya lagi". Pengecekan hanya membaca, jadi langsung jalan.
const SETTINGS = JSON.stringify({ permissions: { ask: ["Bash(*worker.mjs*)", "PowerShell(*worker.mjs*)"], allow: [`Bash(node ${ROOT.replaceAll("\\", "/")}/scripts/check.mjs *)`] } });
const run = async (args) => (await promisify(execFile)("hc", args, { windowsHide: true, timeout: 25_000 })).stdout;

/** Judul ticket sengaja tidak ikut: isinya ditulis orang lain dan bukan perintah user. */
export function requestText(ref, project) {
  if (!/^[A-Z][A-Z0-9]{1,9}-[A-Z]{1,2}-\d+$/.test(ref)) throw new Error("Kode ticket tidak dikenal");
  return `Kerjain ticket ${ref} (project ${project.name}). Repo: ${project.repos.map((r) => `${r.name} (${r.path}, base ${r.base})`).join(", ")}. Ajukan rencananya dulu, tunggu persetujuan gw.`;
}

const unix = (path) => path.replaceAll("\\", "/");

/** Prompt dengan lokasi Reii dan folder project di komputer ini. */
export const fillPrompt = (text, root = ROOT) => text.replaceAll("{{REII}}", unix(root)).replaceAll("{{PROJECTS}}", unix(dirname(root)));

function promptFile() {
  const path = resolve(ROOT, "state", "coordinator.md");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, fillPrompt(readFileSync(resolve(ROOT, "prompts", "coordinator.md"), "utf8")));
  return path;
}

/** Satu coordinator untuk semua perintah. Kalau dia sedang bekerja, Claude Code mengantrekan pesannya. */
export async function ask(text, { hc = run } = {}) {
  const found = JSON.parse(await hc(["ls", "--json"])).terminals.find((t) => t.name === NAME);
  if (found?.status === "blocked") throw new Error("Coordinator sedang menunggu jawaban lu. Jawab dulu, lalu kirim lagi.");
  if (found) {
    await hc(["send", found.address, text]);
    return { terminal: found.address, started: false };
  }
  // Memilah dan membagi tugas tidak butuh model besar; worker memakai penilaiannya sendiri saat dijalankan.
  const { address } = JSON.parse(await hc(["run", "--bg", "--json", "--no-parent", "--name", NAME, "--cwd", dirname(ROOT),
    "claude", "--model", "claude-sonnet-5-6", "--effort", "low", "--permission-mode", "manual", "--settings", SETTINGS,
    "--append-system-prompt-file", promptFile(), text]));
  return { terminal: address, started: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ref, id] = process.argv.slice(2);
  const project = (await readProjects()).projects.find((p) => p.id === id);
  if (!project) throw new Error("Project tidak dikenal");
  console.log(JSON.stringify(await ask(requestText(ref, project)).catch((e) => ({ error: String(e.stderr || e.message).trim().split("\n")[0] }))));
}
