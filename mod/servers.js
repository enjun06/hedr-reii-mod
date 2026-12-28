import { matchRepo } from "./projects.js";

const DATABASES = ["postgres", "mysqld", "mariadbd", "redis-server", "memurai", "mongod", "sqlservr"];
const RUNTIMES = ["node", "bun", "deno", "python", "pythonw", "php", "php-cgi", "java", "dotnet", "ruby", "nginx", "httpd", "caddy", "com.docker.backend", "wslrelay"];
const AGENTS = ["claude", "codex", "opencode", "hc", "herdr-app"];
const SCRIPT = /[\\/](npm|yarn|pnpm)(?:-cli)?\.c?js"?\s+(run\s+)?([\w:.-]+)/i;
const TOOLS = /[\\/\s"](vite|next|nest|nodemon|ts-node|tsx|webpack|expo|metro|artisan|uvicorn|gunicorn|manage\.py|storybook)(?:\.\w+)?(?=[\\/\s"]|$)/i;

/** Alamat tujuan ":0" berarti mendengarkan; kolom status ikut bahasa Windows jadi tidak dipakai. */
export function parseNetstat(text) {
  return [...text.matchAll(/^\s*TCP\s+\S+:(\d+)\s+\S+:0\s+\S+\s+(\d+)\s*$/gm)].map(([, port, pid]) => ({ port: Number(port), pid: Number(pid) }));
}

const nameOf = (p) => p.name.toLowerCase().replace(/\.exe$/, "");
const slash = (text) => text.toLowerCase().replaceAll("\\", "/");

const isAgent = (p) => AGENTS.includes(nameOf(p)) || /\/(claude-code|codex|opencode)\//.test(slash(p.command ?? ""));
/** Yang boleh ikut dimatikan. Shell, editor, dan terminal tidak pernah masuk, apa pun isi perintahnya. */
const isRunner = (p) => [...RUNTIMES, "air", "go"].includes(nameOf(p));

/** Command line bisa memuat token, jadi hanya nama alat dan script npm yang keluar dari sini. */
function toolOf(p) {
  const name = nameOf(p);
  if (name === "air") return "air";
  if (name === "go") return "go run";
  // cmd /c hanya mengulang perintah milik anaknya.
  return name === "cmd" ? null : TOOLS.exec(p.command ?? "")?.[1].toLowerCase() ?? null;
}

function scriptOf(p) {
  const [, tool, run, script] = SCRIPT.exec(p.command ?? "") ?? [];
  return tool ? `${tool} ${run ? "run " : ""}${script}` : null;
}

export function findServers({ listeners, processes, terminals, projects }) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  const cwds = new Map(terminals.map((t) => [t.pid, t.cwd]));
  const repos = projects.flatMap((project) => project.repos.map((repo) => ({ project, repo, path: slash(repo.path).replace(/\/+$/, "") })));
  const inCommand = (p) => repos.find(({ path }) => {
    const command = slash(p.command ?? "");
    const at = command.indexOf(path);
    // Selain runner, path repo hanya berarti kalau programnya sendiri ada di situ.
    return at >= 0 && (isRunner(p) || at <= 1) && !/[\w.-]/.test(command[at + path.length] ?? "");
  });
  // Windows memakai ulang nomor proses: induk yang lebih muda dari anaknya bukan induknya.
  const parentOf = (p) => {
    const parent = byPid.get(p.parent);
    return parent && !(parent.created > p.created) ? parent : undefined;
  };
  const launches = (p) => !isAgent(p) && (isRunner(p) ? toolOf(p) || scriptOf(p) || inCommand(p) : nameOf(p) === "cmd" && /\s\/c\s/i.test(p.command ?? ""));

  const chain = (p) => { const up = []; for (let q = p; q && !up.includes(q); q = parentOf(q)) up.push(q); return up; };
  const isDb = (p) => DATABASES.includes(nameOf(p));
  const placeOf = (own) => {
    for (const p of chain(own)) {
      if (isAgent(p)) return null;
      const place = inCommand(p) ?? matchRepo(cwds.get(p.pid) ?? "", projects);
      if (place) return place;
    }
    return null;
  };

  const servers = new Map();
  for (const { port, pid } of listeners) {
    const own = byPid.get(pid);
    if (!own) continue;
    // Proses teratas yang masih bagian dari perintah server ini; terminal dan agent tidak ikut.
    const group = [own];
    for (let p = parentOf(own); p && !group.includes(p) && launches(p); p = parentOf(p)) group.unshift(p);
    const place = placeOf(own);
    // Server bantu milik agent (MCP) bukan server yang dijalankan user.
    if (!isDb(own) && !place && (chain(own).some(isAgent) || !RUNTIMES.includes(nameOf(own)))) continue;
    const root = group[0];
    const server = servers.get(root) ?? { ports: new Set(), members: [] };
    server.ports.add(port);
    server.members.push({ own, group, place });
    servers.set(root, server);
  }

  /** Stop mematikan seluruh pohon proses, jadi semua isinya diperiksa, bukan hanya yang membuka port. */
  const safe = (root, id) => processes.every((p) => {
    if (p === root || !chain(p).includes(root)) return true;
    const place = inCommand(p);
    return !isDb(p) && !isAgent(p) && (!place || place.project.id === id);
  });

  return [...servers].map(([root, { ports, members }]) => {
    // Database hanya mewakili barisnya kalau tidak ada server lain dalam perintah yang sama.
    const main = members.find((m) => !isDb(m.own)) ?? members[0];
    const { own, group, place } = main;
    const db = isDb(own);
    const mine = !db && place !== null;
    const stoppable = mine && members.every((m) => !isDb(m.own) && (!m.place || m.place.project.id === place.project.id)) && safe(root, place.project.id);
    return {
      name: [...new Set(group.map(toolOf).filter(Boolean))].join(" + ") || nameOf(own),
      script: group.map(scriptOf).find(Boolean) ?? null,
      kind: db ? "db" : "web", ports: [...ports].sort((a, b) => a - b),
      project: place?.project.id ?? null, repo: place?.repo.name ?? null,
      pid: root.pid, created: root.created ?? null, stoppable, ...(mine && !stoppable ? { mixed: true } : {}),
    };
  }).sort((a, b) => Boolean(b.project) - Boolean(a.project) || a.ports[0] - b.ports[0]);
}
