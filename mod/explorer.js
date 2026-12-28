import { activeProjects } from "./view-model.js";

export const STATUS = { BACKLOG: ["Backlog", "muted"], TODO: ["Todo", "muted"], OPEN: ["Open", "muted"], IN_PROGRESS: ["Dikerjakan", "warn"], IN_REVIEW: ["Review", "info"], CHECKED: ["Lolos QA", "ok"], DONE: ["Selesai", "ok"] };
export const PRIORITY = { URGENT: ["Urgent", "err"], HIGH: ["High", "warn"], NORMAL: null, LOW: ["Low", "muted"] };
export const SEVERITY = { CRITICAL: ["Critical", "err"], HIGH: ["High", "warn"], MEDIUM: ["Medium", "info"], LOW: ["Low", "muted"], UNKNOWN: ["Unknown", "muted"] };

const rank = (order, value) => (order.indexOf(value) + 1 || order.length + 1);
const byUrgency = (a, b) => rank(["URGENT", "HIGH"], a.priority) - rank(["URGENT", "HIGH"], b.priority)
  || rank(["IN_PROGRESS", "IN_REVIEW", "TODO"], a.status) - rank(["IN_PROGRESS", "IN_REVIEW", "TODO"], b.status);
const ticket = (i) => ({ kind: "ticket", ref: i.ref, title: i.title, status: i.status, priority: i.priority, meta: i.assignee ?? "", url: i.url, raw: i });

/** Subtask (kode `-T-`) juga bertipe story, tapi tidak ditampilkan. */
const isStory = (i) => i.type === "story" && !/-T-\d+$/.test(i.ref);

function features(key, items) {
  const groups = new Map();
  for (const i of items.filter(isStory)) {
    const [, number, title] = /^#(\d+)\s+(.*)$/.exec(i.feature ?? "") ?? [];
    if (!number) continue;
    const group = groups.get(number) ?? { kind: "ticket", ref: `${key}-F-${number}`, title, url: i.url.replace(/\/[^/]+\/\d+$/, `/features/${number}`), stories: [], raw: {} };
    group.stories.push(ticket(i));
    groups.set(number, group);
  }
  return [...groups.values()].map((g) => ({ ...g, stories: g.stories.sort(byUrgency), meta: `${g.stories.length} story` }));
}

/** Tab Tagteam satu project. Maintenance dan bug hanya milik user; feature dan story semua orang. count null berarti belum atau gagal terbaca. */
export function explorerTabs(key, part) {
  const tab = (id, label, source, map, total) => {
    const { data = null, error = null, at = null } = part?.[source] ?? {};
    const items = data ? map(data) : [];
    return { id, label, items, count: data ? total?.(data) ?? items.length : null, error, at };
  };
  const only = (match) => (d) => d.items.filter(match).map(ticket).sort(byUrgency);
  return [
    tab("maintenance", "Maintenance", "mine", only((i) => i.type === "maintenance")),
    tab("feature", "Feature", "items", (d) => features(key, d.items)),
    tab("bug", "Bug", "mine", only((i) => i.type === "issue")),
    tab("security", "Security", "findings", (d) => d.findings.map((f) => ({ kind: "security", ref: f.rule, title: f.title, severity: f.severity, meta: f.repo ?? "", url: f.advisory_url ?? d.url, raw: f })), (d) => d.total),
    tab("docs", "Docs", "docs", (d) => d.flows.map((f) => ({ kind: "docs", ref: "", title: f.title, meta: f.outdated ? "outdated" : f.published ? "terbit" : "draft", url: f.url, raw: f }))),
  ];
}

/** `day` hari ini di Jakarta; laporan hari lain tidak dihitung sebagai selesai hari ini. */
export function overview(part, day) {
  const items = part?.mine?.data;
  const count = (match) => (items ? `${items.items.filter(match).length}${items.total > items.items.length ? "+" : ""}` : null);
  const production = part?.security?.data?.environments.filter((e) => e.is_production);
  const sum = (pick) => (production ? production.reduce((total, e) => total + pick(e), 0) : null);
  return {
    maintenance: count((i) => i.type === "maintenance"), done: day && part?.report?.data?.to === day ? part.report.data.closed.done : null,
    bug: count((i) => i.type === "issue"),
    security: sum((e) => (e.open.CRITICAL ?? 0) + (e.open.HIGH ?? 0)), secret: sum((e) => e.committed_secrets ?? 0),
  };
}

export const filterItems = (items, query) => {
  const words = query.trim().toLowerCase();
  return words ? items.filter((i) => `${i.ref} ${i.title}`.toLowerCase().includes(words)) : items;
};

const FEEDBACK = { ISSUE: "kendala", QUESTION: "pertanyaan", FEEDBACK: "feedback" };
const PLATFORM = { WEB: "FE Web", MOBILE: "Mobile" };

/** Yang menghambat FE lebih dulu. */
const openFeedback = (flows) => {
  const all = (flows ?? []).flatMap((f) => f.open.map((o) => ({ ...o, url: f.url })));
  return ["ISSUE", "QUESTION", "FEEDBACK"].flatMap((kind) => all.filter((o) => o.kind === kind))
    .map((o) => ({ url: o.url, text: `${FEEDBACK[o.kind]} ${PLATFORM[o.platform] ?? "FE"}, ${o.message.replace(/\s+/g, " ").trim()}` }));
};

export function tagteamNeeds(projects, tagteam) {
  return activeProjects(projects).filter((p) => p.tagteam).flatMap((p) => {
    const part = tagteam?.projects?.[p.tagteam];
    const need = (kind, text, ref) => ({ kind, text: `${p.name}: ${text}`, ref, action: "open" });
    const secret = overview(part).secret;
    return [
      ...(part?.mine?.data?.items ?? []).filter((i) => i.type === "maintenance" && i.priority === "URGENT").map((i) => need("urgent", `${i.ref} ${i.title}`, i.url)),
      ...(secret ? [need("secret", `${secret} secret ter-commit`, part.security.data.url)] : []),
      ...openFeedback(part?.feedback?.data?.flows).map((f) => need("feedback", f.text, f.url)),
      ...(part?.docs?.data?.flows ?? []).filter((f) => f.outdated).map((f) => need("docs", `docs outdated, ${f.title}`, f.url)),
    ];
  });
}

export function hours(sec) {
  if (sec === null || sec === undefined) return "-";
  const minutes = Math.floor(sec / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}j ${minutes % 60}m` : `${minutes}m`;
}

const SHORT_GAP = 5 * 60_000;

export function timeline(blocks) {
  if (!blocks?.length) return null;
  const list = blocks.map((b) => ({ from: Date.parse(b.from), to: Date.parse(b.to), category: b.category })).sort((a, b) => a.from - b.from);
  const from = list[0].from;
  const to = Math.max(...list.map((b) => b.to));
  const merged = [];
  for (const b of list) {
    const last = merged.at(-1);
    if (last?.category === b.category && b.from - last.to <= SHORT_GAP) last.to = Math.max(last.to, b.to);
    else merged.push(b);
  }
  const at = (time) => (time - from) / (to - from || 1);
  return { from, to, segments: merged.map((b) => ({ start: at(b.from), end: at(b.to), category: b.category })) };
}

export function prsToday(list, projects, dayStart) {
  if (!list) return null;
  const repos = new Set(activeProjects(projects).flatMap((p) => p.repos.map((r) => r.github?.toLowerCase())));
  const mine = list.filter((p) => repos.has(p.repository.nameWithOwner.toLowerCase()));
  return { created: mine.filter((p) => Date.parse(p.createdAt) >= dayStart).length, merged: mine.filter((p) => p.state === "merged" && Date.parse(p.closedAt) >= dayStart).length };
}

export function summaryText({ date, workSec, done, prs, tokens, cost }) {
  return [date, `Jam kerja: ${hours(workSec)}`, `Maintenance selesai: ${done.map(([name, n]) => `${name} ${n ?? "-"}`).join(", ") || "-"}`,
    `PR: ${prs ? `${prs.created} dibuat, ${prs.merged} merged` : "-"}`, `Token: ${tokens} (${cost})`].join("\n");
}

export function detailOf({ board = {}, detail = {} }) {
  const main = detail.story ?? detail.issue ?? detail.feature ?? detail[Object.keys(detail)[0]] ?? {};
  const isFeature = !detail.story && !detail.issue && Boolean(detail.feature);
  const section = (label, lines) => (lines.length ? [{ label, lines }] : []);
  const status = (value) => STATUS[value]?.[0] ?? value;
  const text = (value) => String(value ?? "").trim();
  return {
    title: main.title ?? board.title ?? "", status: board.status ?? main.status ?? null, priority: board.priority ?? main.priority ?? null,
    lines: [["assignee", board.assignee], ["feature", board.feature], ["environment", board.environment], ["tahap", isFeature ? main.currentStage : null]].filter(([, value]) => value),
    stages: detail.stages ?? [],
    sections: [
      ...section("Deskripsi", [text(detail.current?.body ?? main.body ?? main.summary)].filter(Boolean)),
      ...section("Acceptance criteria", (detail.current?.acceptanceCriteria ?? []).map((c, i) => `${i + 1}. ${c.text}`)),
      ...section("Story", isFeature ? (detail.stories ?? []).map((s) => `${s.ref} ${s.title} (${status(s.status)})`) : []),
      ...section("Komentar", (detail.comments ?? []).map((c) => `${c.createdBy?.name ?? c.author?.name ?? "-"}: ${text(c.body ?? c.text)}`)),
    ],
  };
}
