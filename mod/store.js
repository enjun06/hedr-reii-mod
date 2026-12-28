import { checking, exec, readTextFile, setShared, shared, writeTextFile } from "herdr";
import { ROOT } from "./paths.js";
import { changeFile, parseProjects, shellFolder } from "./projects.js";
import { fetchPrs } from "./prs.js";
import { mergeTagteam } from "./tagteam.js";
import { inFlight } from "./view-model.js";

const FILE = `${ROOT}/state/projects.json`;

/** Versi ditulis setelah nilainya; tampilan baru membaca ulang saat versinya berubah (lihat per-render.js). */
function setBig(key, value) {
  setShared(key, value);
  setShared(`${key}.v`, Date.now());
}

export const projectState = () => shared("reii.projects") ?? { projects: [], error: null };

export async function loadProjects() {
  if (checking()) return;
  const text = await readTextFile(FILE).catch(() => null);
  setShared("reii.projects", text === null
    ? { projects: [], error: "state/projects.json tidak ada. Jalankan node scripts/install.mjs." }
    : parseProjects(text));
}

let saving = Promise.resolve();

export function saveProjects(change) {
  const io = { read: () => readTextFile(FILE), write: (text, expected) => writeTextFile(FILE, text, expected) };
  const save = saving.then(() => changeFile(io, change)).then(afterSave);
  saving = save.catch(() => {});
  return save;
}

function afterSave(projects) {
  setShared("reii.projects", { projects, error: null });
  refreshPrs(projects);
}

export async function runScript(name, args = [], timeout = 30_000) {
  const at = Date.now();
  if (checking()) return { data: null, error: null, at };
  try {
    const { code, stdout, stderr } = await exec("node", [`${ROOT}/scripts/${name}.mjs`, ...args], { timeout });
    if (code !== 0) return { data: null, error: stderr.split("\n").find((l) => /Error: /.test(l))?.trim() || stderr.trim().split("\n").at(-1) || `${name} gagal (${code})`, at };
    return { data: JSON.parse(stdout), error: null, at };
  } catch (e) {
    return { data: null, error: String(e?.message ?? e), at };
  }
}

let login = null;

export async function refreshPrs(projects) {
  if (checking()) return;
  const run = (args) => exec("gh", args);
  if (!login) {
    const me = await run(["api", "user", "--jq", ".login"]).catch((e) => ({ code: 1, stderr: String(e) }));
    if (me.code === 0) login = me.stdout.trim();
  }
  setShared("reii.prs", await fetchPrs(projects, shared("reii.prs") ?? {}, { run, login, now: Date.now() }));
}

export async function refreshTokens() {
  const next = await runScript("tokens");
  if (checking()) return;
  const old = shared("reii.tokens");
  setShared("reii.tokens", next.error ? { data: old?.data ?? null, error: next.error, at: old?.at ?? null } : next);
}

async function refreshRepos() {
  const { data } = await runScript("repos", [ROOT.slice(0, ROOT.lastIndexOf("/"))]);
  if (data) setShared("reii.repos", data.map(({ path }) => ({ path })));
}

/** Hanya project yang sedang dibuka; data project lain tetap yang terakhir. */
export async function refreshChanges() {
  const project = projectState().projects.filter((p) => p.enabled !== false)[(shared("reii.ws") ?? 0) - 1];
  if (!project || checking()) return;
  const next = await runScript("changes", [project.id]);
  const old = shared("reii.changes") ?? {};
  setBig("reii.changes", { ...old, [project.id]: next.error ? { data: old[project.id]?.data ?? null, error: next.error, at: old[project.id]?.at ?? null } : next });
}

export async function stopServer({ pid, created }) {
  const { data, error } = await runScript("stop-server", [String(pid), String(created)]);
  await refreshServers();
  return error ?? data?.error ?? null;
}

async function refreshServers() {
  const next = await runScript("servers");
  const old = shared("reii.servers");
  setShared("reii.servers", next.error ? { data: old?.data ?? null, error: next.error, at: old?.at ?? null } : next);
}

async function refreshQuota() {
  // Kuota lama menyesatkan, jadi yang gagal tampil "-".
  if (!checking()) setShared("reii.quota", await runScript("quota"));
}

/** PR milik user yang berubah hari ini, untuk ringkasan. */
async function refreshPrsToday() {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { code, stdout } = await exec("gh", ["search", "prs", "--author=@me", `--updated=>=${day}`, "--json", "number,state,createdAt,closedAt,repository", "--limit", "100"]);
  const next = code === 0 ? { data: JSON.parse(stdout), error: null, at: Date.now() } : { data: null, error: "gh gagal", at: null };
  // Data kemarin tidak dipakai lagi untuk ringkasan hari ini.
  setShared("reii.prsToday", { ...next, day });
}

const TAGTEAM_FRESH = 15 * 60_000;

/** Memakai kuota Claude, jadi otomatis hanya saat layout dibuka dengan data lama; selain itu atas permintaan user. */
export async function refreshTagteam({ onlyStale = false } = {}) {
  if (checking() || inFlight(shared("reii.tagteamBusy"))) return;
  const old = shared("reii.tagteam");
  const keys = [...new Set(projectState().projects.filter((p) => p.enabled !== false && p.tagteam).map((p) => p.tagteam))];
  if (!keys.length) return;
  const missing = keys.some((key) => !old?.projects?.[key]?.mine);
  if (onlyStale && !missing && Date.now() - (old?.tried ?? 0) < TAGTEAM_FRESH) return;
  setShared("reii.tagteamBusy", Date.now());
  try {
    const { data, error } = await runScript("tagteam", ["refresh", ...keys], 120_000);
    setBig("reii.tagteam", { ...(data ? mergeTagteam(old, data, keys, Date.now()) : { ...old, projects: old?.projects ?? {} }), error, tried: Date.now() });
  } finally {
    setShared("reii.tagteamBusy", 0);
  }
}

export async function loadTicket(ref) {
  const { data, error } = await runScript("tagteam", ["item", ref], 120_000);
  return { data: data?.item?.data ?? null, error: error ?? data?.item?.error ?? null, at: Date.now() };
}

const JOBS = [
  { every: 15_000, work: refreshChanges },
  { every: 20_000, work: refreshServers },
  { every: 60_000, work: refreshTokens },
  { every: 120_000, work: () => refreshPrs(projectState().projects) },
  { every: 300_000, work: refreshQuota },
  { every: 300_000, work: refreshPrsToday },
  { every: 600_000, work: refreshRepos },
];

/** Jalankan yang sudah waktunya; pekerjaan yang masih berjalan tidak ditumpuk. */
export function refreshStale(now = Date.now()) {
  if (checking()) return;
  for (const job of JOBS) {
    if (inFlight(job.busy, now) || now - (job.last ?? 0) < job.every) continue;
    job.last = now;
    job.busy = now;
    job.work().catch(() => {}).finally(() => { job.busy = 0; });
  }
}

export async function refreshAll() {
  await loadProjects();
  for (const job of JOBS) job.last = 0;
  refreshStale();
  refreshTagteam().catch(() => {});
}

/** Mengirim kode ticket ke coordinator; dia mengajukan rencana dulu, belum mengerjakan apa pun. */
export async function askCoordinator(ref, project) {
  const { data, error } = await runScript("coordinator", [ref, project]);
  return data?.error || error ? { error: data?.error ?? error } : { terminal: data?.terminal };
}

export async function newShell(project) {
  try {
    const { code, stdout, stderr } = await exec("hc", ["run", "--bg", "--json", "--no-parent", "--label", `reii.shell=${project.id}`, "--cwd", shellFolder(project)], { timeout: 15_000 });
    return code === 0 ? { terminal: JSON.parse(stdout).address } : { error: stderr.trim() || `hc keluar dengan kode ${code}` };
  } catch (e) {
    return { error: String(e.message ?? e) };
  }
}
