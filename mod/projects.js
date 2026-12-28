const parts = (path) => String(path).toLowerCase().split(/[\\/]+/).filter(Boolean);
const startsWith = (path, prefix) => prefix.length > 0 && prefix.every((part, i) => path[i] === part);

export function matchRepo(cwd, projects) {
  const path = parts(cwd);
  const worktrees = path.indexOf(".worktrees");
  const inRepo = worktrees >= 0
    ? (repo) => parts(repo.path).at(-1) === path[worktrees + 1]
    : (repo) => startsWith(path, parts(repo.path));
  for (const project of projects) {
    const repo = project.repos.find(inRepo);
    if (repo) return { project, repo };
  }
  return null;
}

export const matchProject = (cwd, projects) => matchRepo(cwd, projects)?.project ?? null;

const isText = (value) => typeof value === "string" && value !== "";

export function parseProjects(text) {
  try {
    const { projects } = JSON.parse(text);
    const valid = Array.isArray(projects) && projects.every((p) => isText(p?.id) && isText(p.name)
      && Array.isArray(p.repos) && p.repos.every((r) => isText(r?.name) && isText(r.path) && isText(r.base)));
    if (!valid) throw new Error("ada project tanpa id, name, atau repos yang benar");
    return { projects, error: null };
  } catch (e) {
    return { projects: [], error: `projects.json tidak bisa dibaca: ${e.message}` };
  }
}

/** Selalu berangkat dari isi file terbaru: file ini juga diedit manual oleh user. */
export async function changeFile({ read, write }, change) {
  const text = await read();
  const { projects, error } = parseProjects(text);
  if (error) throw new Error(error);
  const next = change(projects);
  await write(JSON.stringify({ ...JSON.parse(text), projects: next }, null, 2) + "\n", text);
  return next;
}

const key = (path) => parts(path).join("/");

/** Project dari config dulu, lalu folder hasil scan yang belum dipakai project mana pun. */
export function projectRows(projects, scanned) {
  const found = new Map(scanned.map((r) => [key(r.path), r]));
  const warn = (repo) => {
    const on = found.get(key(repo.path));
    if (!on) return "Folder tidak ada";
    return on.branches.includes(repo.base) ? null : `Branch ${repo.base} tidak ada di remote`;
  };
  const row = (project, id) => ({ id, name: project.name, enabled: project.enabled !== false, repos: project.repos.map((r) => ({ ...r, enabled: project.enabled !== false && r.enabled !== false, warning: warn(r) })) });
  const used = new Set(projects.flatMap((p) => p.repos.map((r) => key(r.path))));
  const groups = Object.groupBy(scanned.filter((r) => !used.has(key(r.path))), (r) => r.group);
  return [
    ...projects.map((p) => row(p, p.id)),
    ...Object.entries(groups).map(([name, repos]) => row({
      name, enabled: false, repos: repos.map(({ name, path, github, base }) => ({ name, path, github, base })),
    }, null)),
  ];
}

const COLORS = ["#e3bd6c", "#7cc4c4", "#f07f7a", "#8ea6f5"];

const idOf = (projects, row) => row.id ?? projects.find((p) => p.repos.some((r) => key(r.path) === key(row.repos[0].path)))?.id;

export function toggleRow(projects, row) {
  const target = idOf(projects, row);
  if (target) return projects.map((p) => (p.id === target ? { ...p, enabled: p.enabled === false } : p));
  let id = row.name.toLowerCase();
  for (let n = 2; projects.some((p) => p.id === id); n++) id = `${row.name.toLowerCase()}-${n}`;
  const repos = row.repos.map(({ warning, enabled, ...repo }) => repo);
  return [...projects, { id, name: row.name, tagteam: null, color: COLORS[projects.length % COLORS.length], enabled: true, repos }];
}

/** Repo terakhir yang dilepas mematikan project-nya; pilihan repo tetap tersimpan untuk nanti. */
export function toggleRepo(projects, row, path) {
  const known = idOf(projects, row);
  const list = known ? projects : toggleRow(projects, row);
  const id = known ?? list.at(-1).id;
  return list.map((p) => {
    if (p.id !== id) return p;
    const on = new Set(known && p.enabled !== false ? p.repos.filter((r) => r.enabled !== false).map((r) => key(r.path)) : []);
    if (!on.delete(key(path))) on.add(key(path));
    return on.size ? { ...p, enabled: true, repos: p.repos.map((r) => ({ ...r, enabled: on.has(key(r.path)) })) } : { ...p, enabled: false };
  });
}

/** Folder awal terminal project: induk repo-repo-nya, atau repo itu sendiri kalau hanya satu. */
export function shellFolder({ repos }) {
  if (!repos.length) return null;
  return repos.length === 1 ? repos[0].path : repos[0].path.replace(/[\\/][^\\/]+$/, "");
}
