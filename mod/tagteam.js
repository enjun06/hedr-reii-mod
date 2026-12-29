export const PREFIX = "mcp__claude_ai_Tagteam__";

/** Bagian data per project dan tool baca yang mengisinya. */
const PARTS = { items: "list_work_items", mine: "my_work_items", report: "get_maintenance_report", security: "security_overview", findings: "security_findings", docs: "docflow_list", feedback: "docflow_open_feedback" };
const ME = { today: "get_today", log: "get_work_log" };

/** `light` hanya daftar ticket: semua ticket dan milik user. */
export function planCalls(keys, day, light = false) {
  const args = (name, project) => ({
    list_work_items: { project, limit: 200 },
    my_work_items: { project, assignee: "me", limit: 200 },
    get_maintenance_report: { project, from: day },
    security_findings: { project, environment: "production" },
  })[name] ?? { project };
  const calls = [
    ...Object.values(ME).map((name) => ({ id: name, name, args: {} })),
    ...keys.flatMap((key) => Object.values(PARTS).map((name) => ({ id: `${key}:${name}`, name: name === PARTS.mine ? PARTS.items : name, args: args(name, key) }))),
  ];
  return light ? calls.filter((c) => c.name === PARTS.items) : calls;
}

const isList = (value, ...fields) => Array.isArray(value) && value.every((v) => fields.every((f) => typeof v?.[f] === "string"));

/** Bentuk yang dipakai layar. Yang lain dianggap gagal, karena data ini tersimpan dan dibaca di setiap render. */
const SHAPE = {
  get_today: (d) => typeof d.day === "string" && Boolean(d.totals),
  get_work_log: (d) => isList(d.blocks, "from", "to", "category"),
  list_work_items: (d) => isList(d.items, "ref", "type", "title", "url"),
  get_maintenance_report: (d) => typeof d.openNow === "number" && typeof d.closed?.done === "number",
  security_overview: (d) => Array.isArray(d.environments) && d.environments.every((e) => e?.open),
  security_findings: (d) => isList(d.findings, "id", "title", "severity"),
  docflow_list: (d) => isList(d.flows, "id", "title", "url"),
  docflow_open_feedback: (d) => isList(d.flows, "title", "url") && d.flows.every((f) => isList(f.open, "kind", "message")),
  get_item: (d) => Boolean(d.detail),
};

const STRICT = ["project", "assignee", "ref", "from", "environment"];

const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

/** Hasil tool mentah dari stream-json, dicocokkan lewat project atau ref yang benar-benar dikirim model. */
export function collect(calls, lines, readSaved = () => null) {
  const uses = new Map();
  const results = {};
  for (const line of lines) {
    const message = parse(line);
    for (const block of Array.isArray(message?.message?.content) ? message.message.content : []) {
      if (block.type === "tool_use" && block.name.startsWith(PREFIX)) {
        const name = block.name.slice(PREFIX.length);
        const call = calls.find((c) => c.name === name && STRICT.every((key) => c.args[key] === block.input[key]));
        if (call) uses.set(block.id, call.id);
      }
      if (block.type !== "tool_result" || !uses.has(block.tool_use_id)) continue;
      const id = uses.get(block.tool_use_id);
      if (results[id]?.data) continue;
      const text = typeof block.content === "string" ? block.content : (block.content ?? []).map((c) => c.text ?? "").join("");
      // Hasil besar diganti Claude Code dengan alamat file.
      const saved = /^<persisted-output>\s[^\n]*?saved to: ([^\n]+)/.exec(text)?.[1].trim();
      const data = block.is_error ? null : parse(saved ? readSaved(saved) : text);
      const known = data && SHAPE[calls.find((c) => c.id === id).name](data);
      results[id] = data && !known ? { data: null, error: "Bentuk data Tagteam tidak dikenal" } : { data, error: data ? null : block.is_error ? text.slice(0, 200) : "Hasil Tagteam tidak bisa dibaca" };
    }
  }
  const done = calls.every((c) => results[c.id]);
  for (const call of calls) results[call.id] ??= { data: null, error: "Data tidak diambil, coba refresh" };
  return { results, done };
}

/** Yang gagal memakai data lama beserta waktunya. `quiet`: kegagalannya tidak dicatat selama data lama masih ada. */
export function mergeTagteam(old, results, keys, now, quiet = false) {
  const pick = (names, prefix, before) => Object.fromEntries(Object.entries(names).map(([part, name]) => {
    const next = results[prefix + name];
    if (!next || (quiet && !next.data && before?.[part]?.data)) return [part, before?.[part] ?? { data: null, error: null, at: null }];
    return [part, next.data ? { data: next.data, error: null, at: now } : { data: before?.[part]?.data ?? null, error: next.error, at: before?.[part]?.at ?? null }];
  }));
  return {
    me: pick(ME, "", old?.me),
    projects: { ...old?.projects, ...Object.fromEntries(keys.map((key) => [key, pick(PARTS, `${key}:`, old?.projects?.[key])])) },
  };
}
