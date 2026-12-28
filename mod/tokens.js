import { matchProject } from "./projects.js";

const KINDS = ["input", "output", "cacheRead", "cacheWrite5m", "cacheWrite1h"];

export function readUsage(lines, dayStart, dayEnd) {
  const byKey = new Map();
  for (const line of lines) {
    if (!line.includes('"usage"')) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; } // baris terakhir bisa masih setengah tertulis
    const u = row?.message?.usage;
    const at = Date.parse(row?.timestamp);
    if (!u || !(at >= dayStart && at < dayEnd)) continue;
    const written = u.cache_creation_input_tokens ?? 0;
    const oneHour = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const key = `${row.message.id}:${row.requestId}`;
    byKey.set(key, {
      key, at, model: row.message.model, cwd: row.cwd ?? "", fast: u.speed === "fast",
      input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0,
      cacheWrite5m: u.cache_creation?.ephemeral_5m_input_tokens ?? written - oneHour, cacheWrite1h: oneHour,
    });
  }
  return [...byKey.values()];
}

const tokensOf = (u) => KINDS.reduce((sum, kind) => sum + u[kind], 0);

function costOf(u, prices) {
  const price = prices.perMillion[u.model];
  if (!price || (u.fast && !price.fast)) return null;
  const rate = price.over && tokensOf(u) - u.output > price.over.tokens ? price.over : price;
  return (KINDS.reduce((sum, kind) => sum + u[kind] * rate[kind], 0) * (u.fast ? price.fast : 1)) / 1_000_000;
}

const add = (sum, cost) => (sum === null || cost === null ? null : sum + cost);

export function summarize(usages, projects, prices, root = "") {
  const own = [{ id: "coordinator", name: "reii", repos: [{ path: `${root}/coordinator` }] }];
  const folder = (path) => path.toLowerCase().replaceAll("\\", "/").replace(/\/+$/, "");
  const owner = (cwd) => matchProject(cwd, projects)
    ?? (root && (folder(cwd) === folder(root) || matchProject(cwd, own)) ? own[0] : { id: "other", name: "Lainnya" });

  const groups = new Map();
  const unpriced = new Set();
  let total = 0;
  let cost = 0;
  for (const u of usages) {
    const tokens = tokensOf(u);
    if (!tokens) continue;
    const price = costOf(u, prices);
    if (price === null) unpriced.add(u.fast ? `${u.model} (fast)` : u.model);
    const { id, name } = owner(u.cwd);
    const group = groups.get(id) ?? { id, name, tokens: 0, cost: 0 };
    groups.set(id, { ...group, tokens: group.tokens + tokens, cost: add(group.cost, price) });
    total += tokens;
    cost = add(cost, price);
  }
  return { total, cost, unpriced: [...unpriced], byProject: [...groups.values()].sort((a, b) => b.tokens - a.tokens) };
}
