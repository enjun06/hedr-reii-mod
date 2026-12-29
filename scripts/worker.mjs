import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import { constants, setPriority } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readProjects } from "./servers.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MAX = 4;
const CLOSE_AFTER_MS = 600_000;
const SHARED_BRANCHES = ["main", "master", "dev", "staging", "staging-v3", "production"];
const exec = (file) => async (args) => (await promisify(execFile)(file, args, { windowsHide: true, timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } })).stdout;

const DENY = JSON.parse(readFileSync(resolve(ROOT, "config", "worker-settings.json"), "utf8")).permissions.deny;
const NO_CHANGES = ["Edit", "Write", "NotebookEdit", ...["add", "commit", "checkout", "switch", "reset", "restore", "stash", "clean", "merge", "rebase", "pull"]
  .flatMap((c) => [`Bash(git ${c}*)`, `Bash(git -C * ${c}*)`, `PowerShell(git ${c}*)`, `PowerShell(git -C * ${c}*)`])];

/** Worker cek juga dilarang mengubah file. Shell masih bisa menulis, jadi ini pencegah kesalahan, bukan sandbox. */
const settings = (check, parent) => JSON.stringify({ deniedMcpServers: [{ serverName: "hoppscotch" }], permissions: { allow: parent ? [`Bash(hc send ${parent} *)`] : [], deny: check ? [...DENY, ...NO_CHANGES] : DENY } });

/**
 * Satu worker = satu terminal Herdr; panel Worker mengenalinya dari label `reii.*`.
 * Yang mengerjakan mendapat worktree sendiri. Yang mengecek (`check`) hanya membaca, langsung di folder repo.
 */
export async function launch({ task: ref, project, repo: name, plan, check = false }, { hc = exec("hc"), git = exec("git"), exists = existsSync, now = Date.now, priority = setPriority, parent = process.env.HC_TERMINAL_ID } = {}) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{1,40}$/.test(ref ?? "") || SHARED_BRANCHES.includes(ref.toLowerCase())) throw new Error("Nama task tidak bisa dipakai. Pakai kode ticket atau nama pendek seperti slot-inactive");
  const task = check ? `cek-${ref}` : ref;
  const repo = project.repos.find((r) => r.name === name);
  if (!repo) throw new Error(`Repo ${name} tidak ada di project ${project.name}`);
  if (!plan?.trim()) throw new Error("Isi tugas kosong. Kirim rencana atau hal yang dicek lewat stdin");

  const live = async (...labels) => JSON.parse(await hc(["ls", "--json", ...labels.flatMap((l) => ["--label", l])])).terminals;
  const [same] = await live(`reii.task=${task}`, `reii.repo=${name}`);
  if (same) throw new Error(`Worker ${task} di ${name} masih ada di terminal ${same.address}. Lanjutkan di sana, atau stop dulu`);
  const busy = (await live("reii.worker=1")).filter((t) => t.status !== "idle" && t.status !== "done");
  if (busy.length >= MAX) throw new Error(`Sudah ada ${MAX} worker yang jalan. Tunggu salah satu selesai`);

  const path = check ? repo.path : resolve(ROOT, "..", ".worktrees", name, task);
  const reused = !check && exists(path);
  if (reused) {
    const branch = (await git(["-C", path, "branch", "--show-current"])).trim();
    if (branch !== task) throw new Error(`Folder ${path} berisi branch lain: ${branch || "tanpa branch"}`);
  } else if (!check) {
    await git(["-C", repo.path, "fetch", "origin", repo.base]);
    await git(["-C", repo.path, "worktree", "add", "--no-track", "-b", task, path, `origin/${repo.base}`]);
  }

  const closed = [], waiting = [];
  for (const { address } of (await live("reii.worker=1")).filter((t) => t.status === "done")) {
    try {
      const t = JSON.parse(await hc(["get", address, "--json"]));
      if (t.status?.state !== "done") continue;
      const question = [...(await hc(["read", address])).matchAll(/BUTUH KEPUTUSAN: *(.+)/g)].at(-1)?.[1].trim();
      if (question && !/^tidak ada/i.test(question)) { waiting.push({ terminal: address, title: t.title, question }); continue; }
      if (!(now() - t.status_ms > CLOSE_AFTER_MS)) continue;
      await hc(["kill", address]);
      closed.push({ terminal: address, title: t.title, cwd: t.cwd });
    } catch { /* gagal menutup worker lama tidak boleh menggagalkan worker baru */ }
  }

  const labels = { worker: 1, task, project: project.id, repo: name, started: now() };
  // Herdr hanya mengabari induk kalau worker butuh jawaban, error, atau keluar; yang selesai harus melapor sendiri.
  const report = parent ? `\n\nSetelah laporan selesai lu tulis, atau kalau macet, kabari coordinator sekali dengan tool Bash: hc send ${parent} "<ringkasan satu baris, paling banyak 400 karakter, tanpa kutip ganda, dolar, atau backtick>"` : "";
  const { address } = JSON.parse(await hc(["run", "--bg", "--json", "--outlive-parent", "--cwd", path,
    ...Object.entries(labels).flatMap(([k, v]) => ["--label", `reii.${k}=${v}`]), "--",
    "claude", "--permission-mode", "auto", "--name", `${task} ${name}`,
    "--settings", settings(check, parent),
    "--append-system-prompt-file", resolve(ROOT, "prompts", check ? "check.md" : "worker.md"),
    `Task ${ref}, project ${project.name}, repo ${name}, base branch ${repo.base}.\n\n${check ? "Yang diminta user untuk dicek" : "Rencana yang sudah disetujui user"}:\n${plan.trim()}${report}`]));
  // Di Windows, npm install, test, dan build yang dijalankan worker ikut mewarisi prioritas ini.
  try { priority(JSON.parse(await hc(["get", address, "--json"])).pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* worker tetap jalan dengan prioritas biasa */ }
  return { terminal: address, path, reused, closed, waiting };
}

export async function main(options) {
  const [task, id, repo] = process.argv.slice(2);
  try {
    const project = (await readProjects()).projects.find((p) => p.id === id);
    if (!project) throw new Error(`Project ${id} tidak dikenal`);
    console.log(JSON.stringify(await launch({ task, project, repo, plan: await text(process.stdin), ...options })));
  } catch (e) {
    console.error(String(e.stderr || e.message).trim());
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
