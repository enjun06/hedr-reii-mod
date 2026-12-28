const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export function formatTokens(n) {
  if (n == null) return "-";
  if (n < 1000) return String(n);
  const [size, unit] = [[1e9, "M"], [1e6, "jt"], [1e3, "rb"]].find(([s]) => Math.round(n / s * 10) / 10 >= 1);
  return `${String(Math.round(n / size * 10) / 10).replace(".", ",")} ${unit}`;
}

export const formatMoney = (n) => (n == null ? "-" : `$${n.toFixed(2).replace(".", ",")}`);

export function ago(at, now) {
  if (at == null) return "-";
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} mnt lalu`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} jam lalu` : `${Math.floor(minutes / 1440)} hari lalu`;
}

export function stamp(now) {
  const d = new Date(now);
  const two = (n) => String(n).padStart(2, "0");
  return { date: `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
}

export function dayPart(hour) {
  if (hour >= 4 && hour < 11) return { label: "Pagi, semangat!", icon: "sunrise", tone: "warn" };
  if (hour >= 11 && hour < 15) return { label: "Siang, udah makan?", icon: "sun", tone: "warn" };
  if (hour >= 15 && hour < 18) return { label: "Sore, dikit lagi!", icon: "sunset", tone: "accent" };
  return { label: "Malam, jangan begadang", icon: "moon", tone: "info" };
}

/** Project yang dipantau, hanya dengan repo yang dipantau. */
export const activeProjects = (projects) => projects.filter((p) => p.enabled !== false)
  .map((p) => ({ ...p, repos: p.repos.filter((r) => r.enabled !== false) }));

const LONGEST_RUN = 130_000;

/** `since` = waktu mulai. Herdr membatalkan panggilan saat mod dimuat ulang, jadi penanda tanpa batas waktu bisa nyangkut. */
export const inFlight = (since, now = Date.now()) => now - (since || 0) < LONGEST_RUN;

const reposOf = (project) => [...new Set(project.repos.map((r) => r.github).filter(Boolean))];

export const projectPrs = (project, prs) => reposOf(project).flatMap((repo) => prs[repo]?.prs ?? []);

export const prsIncomplete = (projects, prs) => activeProjects(projects).flatMap(reposOf).some((repo) => !prs[repo]?.prs || prs[repo].error);

export function needsYou({ prs, agents, projects, workers = [] }) {
  const failing = activeProjects(projects).flatMap((p) => projectPrs(p, prs)).filter((pr) => pr.mine && pr.ci === "fail");
  return [
    ...agents.filter((a) => a.status === "blocked").map((a) => ({ kind: "agent", text: `Agent nunggu jawaban: ${a.title}`, ref: a.address, action: "focus" })),
    ...workers.filter((w) => w.state === "butuh" && !agents.some((a) => a.address === w.address)).map((w) => ({ kind: "agent", text: `Worker nunggu jawaban: ${w.task} ${w.repo}`, ref: w.address, action: "peek" })),
    ...failing.map((pr) => ({ kind: "ci", text: `CI gagal: #${pr.number} ${pr.title}`, ref: pr.url, action: "open" })),
  ];
}

const folder = (path) => path.toLowerCase().replaceAll("\\", "/");

/** `scanned` null berarti folder belum dicek. */
export function overviewRows(projects, prs, scanned) {
  const found = scanned && new Set(scanned.map((r) => folder(r.path)));
  return activeProjects(projects).map((p) => {
    const states = reposOf(p).map((repo) => prs[repo]).filter(Boolean);
    const known = states.some((s) => s.prs);
    const open = projectPrs(p, prs);
    return {
      id: p.id, name: p.name, color: p.color,
      prOpen: known ? open.length : null,
      ciFail: known ? open.filter((pr) => pr.ci === "fail").length : null,
      error: states.find((s) => s.error)?.error ?? null,
      at: states.reduce((min, s) => (s.at === null ? min : Math.min(min ?? s.at, s.at)), null),
      missing: Boolean(found) && p.repos.some((r) => !found.has(folder(r.path))),
    };
  });
}
