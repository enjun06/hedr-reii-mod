import { div } from "gpui-kit";
import { Input, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { readShared } from "./look.js";
import { changeItems, changeRows, diffRows } from "./changes.js";
import { tint } from "./color.js";
import { PRIORITY, SEVERITY, STATUS, detailOf, explorerTabs, filterItems } from "./explorer.js";
import { byObject } from "./per-render.js";
import { sortPrs } from "./prs.js";
import { runScript } from "./store.js";
import { badge, button, icon, palette, spinner, tabs, tile } from "./ui.js";
import { refreshButton } from "./view-home.js";
import { ago, overviewRows, projectPrs, inFlight } from "./view-model.js";

const GAP = 10;
const ROW = 38;
const CI = { pass: ["CI lolos", "ok"], fail: ["CI gagal", "err"], run: ["CI jalan", "warn"], none: ["tanpa CI", "muted"] };
const REVIEW = { approved: ["disetujui", "ok"], changes: ["minta perubahan", "warn"], waiting: ["nunggu review", "info"], none: ["belum ada review", "muted"] };
const FILE = { M: ["M", "warn"], A: ["A", "ok"], D: ["D", "err"], "?": ["baru", "ok"], U: ["konflik", "err"] };
const STAGE = { COMPLETED: "ok", DONE: "ok", IN_PROGRESS: "warn", ACTIVE: "warn" };
const ICON = { ticket: "ticket", security: "shield", docs: "doc" };

const tagteamTabs = byObject((part, key) => explorerTabs(key, part));

export const slotOf = (ws, tab) => `${ws}:${tab.id}${tab.open ? `:${tab.open.ref}` : ""}`;

/** Semua tab satu project beserta isinya. Dipakai layar, tombol j/k, dan h/l. */
export function projectTabs(project, prs, query, openRef) {
  const changes = (readShared("reii.changes") ?? {})[project.id];
  const [info] = overviewRows([project], prs, null);
  const list = [
    ...(project.tagteam ? tagteamTabs(readShared("reii.tagteam")?.projects?.[project.tagteam], project.tagteam) : []),
    { id: "pr", label: "PR", items: sortPrs(projectPrs(project, prs)).map((p) => ({ ...p, kind: "pr", ref: `#${p.number}` })), count: info.prOpen },
    { id: "ubah", label: "Perubahan", items: changeItems(changes?.data).map((f) => ({ ...f, ref: f.repo, title: f.path })), count: changes?.data ? changeItems(changes.data).length : null },
  ];
  // Feature yang dibuka menampilkan story-nya di tab yang sama.
  const open = openRef && list.find((t) => t.id === "feature")?.items.find((f) => f.ref === openRef);
  const shown = open ? list.map((t) => (t.id === "feature" ? { ...t, open, items: open.stories } : t)) : list;
  return query ? shown.map((t) => ({ ...t, items: filterItems(t.items, query) })) : shown;
}

/** Muat diff file terpilih; diff lama tetap tampil selama file-nya sama. */
function loadDiff(view, project, item, at, cx) {
  const key = item && `${item.id}|${at}`;
  if (!item || view.diff.key === key) return;
  view.diff = { ...(view.diff.id === item.id ? view.diff : { rows: null, error: null }), key, id: item.id };
  cx.timer.after(0, (cx) => cx.spawn(async (cx) => {
    const { data, error } = await runScript("changes", [project.id, item.repo, item.root, item.kind, item.path]);
    if (view.diff.key !== key) return;
    view.diff = { key, id: item.id, error, rows: data === null ? null : diffRows(data) };
    cx.notify();
  }));
}

const line = (c, label, value) => h_flex().flex_none().gap(10).child(div().w(90).flex_none().text_color(c.dim).child(label)).child(div().flex_1().min_w(0).child(value));
const flag = (entry) => (entry ? [badge(...entry)] : []);

function ticketDetail(view, item) {
  const c = palette();
  const cached = view.details[item.ref];
  const sent = view.sent[item.ref];
  const full = cached?.data ? detailOf(cached.data) : null;
  return v_flex().id(`detail-${item.ref}`).px(14).pb(14).gap(10).flex_1().min_h(0).overflow_y_scroll()
    .child(div().flex_none().text_size(15).font_semibold().child(full?.title || item.title))
    .child(h_flex().flex_none().gap(6).children([badge(item.ref, "accent"), ...flag(STATUS[full?.status ?? item.status]), ...flag(PRIORITY[full?.priority ?? item.priority])]))
    .children((full?.lines ?? [[item.stories ? "isi" : "assignee", item.meta], ["feature", item.raw.feature]].filter(([, value]) => value)).map(([label, value]) => line(c, label, value)))
    .when(full?.stages.length, (el) => el.child(h_flex().flex_none().gap(6).children(full.stages.map((s) => badge(s.stage, STAGE[s.status] ?? "muted")))))
    .child(h_flex().flex_none().gap(8).items_center().when(item.stories, (el) => el.child(button("Lihat story", { primary: true, icon: "ticket", onClick: (cx) => { view.openFeature(item); cx.notify(); } })))
      .when(!item.stories, (el) => el.child(sent?.busy ? h_flex().gap(8).child(spinner()).child("Mengirim") : button("Kerjain", { primary: true, icon: "terminal", onClick: (cx) => view.work(item, cx) })))
      .child(button("Buka di Tagteam", { icon: "open", onClick: (cx) => cx.open_url(item.url) }))
      .child(cached?.busy ? h_flex().gap(8).child(spinner()).child("Mengambil detail") : button(full ? "Ambil ulang" : "Detail lengkap", { icon: "refresh", onClick: (cx) => view.openTicket(item, cx, true) }))
      .when(cached?.at, (el) => el.child(div().text_color(c.dim).child(ago(cached.at, Date.now())))))
    .when(sent?.text, (el) => el.child(div().flex_none().text_color(sent.error ? c.err : c.ok).child(sent.text)))
    .when(cached?.error, (el) => el.child(div().text_color(c.err).child(cached.error)))
    .children((full?.sections ?? []).map((s) => v_flex().flex_none().gap(4).child(div().pt(4).font_semibold().text_color(c.accentText).child(s.label))
      .children(s.lines.flatMap((text) => text.split("\n")).map((text) => div().w_full().min_h(8).child(text)))));
}

function securityDetail(item) {
  const c = palette();
  const f = item.raw;
  return v_flex().id(`detail-${f.id}`).px(14).pb(14).gap(10).flex_1().min_h(0).overflow_y_scroll()
    .child(div().flex_none().text_size(15).font_semibold().child(f.title)).child(h_flex().flex_none().gap(6).children([...flag(SEVERITY[f.severity]), badge(f.environment ?? "production")]))
    .children([["repo", f.repo], ["library", f.library && `${f.library} ${f.installed}`], ["aman di", f.fixed_in], ["file", f.file], ["ticket", f.ticket]].filter(([, value]) => typeof value === "string" && value).map(([label, value]) => line(c, label, value)))
    .child(div().w_full().child(f.effect ?? ""))
    .children((f.fix_steps ?? []).map((s, i) => v_flex().flex_none().gap(3).child(`${i + 1}. ${s.do}`).when(s.code, (el) => el.child(div().px(8).py(4).rounded(6).bg(c.bg).text_color(c.accentText).child(s.code)))));
}

function docsDetail(item) {
  const c = palette();
  const f = item.raw;
  return v_flex().id(`detail-${f.id}`).px(14).pb(14).gap(10).flex_1().min_h(0).overflow_y_scroll()
    .child(div().flex_none().text_size(15).font_semibold().child(f.title))
    .child(h_flex().flex_none().gap(6).children([badge(f.published ? "terbit" : "draft", f.published ? "ok" : "muted"), ...(f.outdated ? [badge("outdated", "warn")] : []), ...(f.has_draft ? [badge("ada draft AI", "info")] : [])]))
    .children([["modul", f.module], ["langkah", String(f.steps)], ["checklist", String(f.checklist)], ["feedback", `${f.open_feedback} terbuka`], ...(f.integration ?? []).map((i) => [i.platform, `${i.done} dari ${i.total}`])].filter(([, value]) => value).map(([label, value]) => line(c, label, value)))
    .child(h_flex().flex_none().child(button("Buka di Tagteam", { primary: true, icon: "open", onClick: (cx) => cx.open_url(item.url) })));
}

function prDetail(pr) {
  const c = palette();
  return v_flex().id("detail-pr").px(14).pb(14).gap(10).flex_1().min_h(0).overflow_y_scroll()
    .child(div().text_size(15).font_semibold().child(pr.title))
    .child(h_flex().gap(6).children([badge(...CI[pr.ci]), badge(...REVIEW[pr.review]), ...(pr.draft ? [badge("draft")] : []), ...(pr.mine ? [badge("punya lu", "accent")] : [])]))
    .child(line(c, "repo", pr.repo)).child(line(c, "nomor", `#${pr.number}`)).child(line(c, "berubah", ago(pr.updatedAt, Date.now())))
    .child(h_flex().child(button("Buka di GitHub", { primary: true, icon: "open", onClick: (cx) => cx.open_url(pr.url) })));
}

const amount = (c, f) => h_flex().flex_none().gap(6).when(f.add !== null, (el) => el.child(div().text_color(c.ok).child(`+${f.add}`)).child(div().text_color(c.err).child(`-${f.del}`)));

function diffTile(view, item) {
  const c = palette();
  const { rows, error } = view.diff.id === item?.id ? view.diff : { rows: null, error: null };
  const tone = { add: tint(c, c.ok), del: tint(c, c.err), hunk: tint(c, c.info), same: { bg: c.surface, fg: c.fg } };
  const mark = { add: "+", del: "-", hunk: "", same: " " };
  const draw = (r) => h_flex().h(20).w_full().overflow_hidden().whitespace_nowrap().bg(tone[r.kind].bg).text_color(tone[r.kind].fg)
    .child(div().w(52).pr(10).flex_none().text_right().text_color(c.muted).child(r.line === null ? "" : String(r.line)))
    .child(div().w(16).flex_none().child(mark[r.kind])).child(div().flex_none().child(r.text.replaceAll("\t", "  ")));
  return tile({ id: "diff", title: item ? item.path.split("/").at(-1) : "Diff", icon: "diff", right: item ? amount(c, item) : null },
    !item ? view.note("Pilih file di kiri") : error ? view.note(`Gagal dibaca: ${error}`, "err") : !rows ? view.loading("Membaca diff") : !rows.length ? view.note("Nggak ada isi yang berubah")
      : div().flex_1().min_h(0).child(v_virtual_list(`diff-${item.id}`, rows.length, 20, (i) => String(i), ({ start, end }) => rows.slice(start, end).map(draw)).size_full()));
}

/** Isi satu baris daftar menurut jenisnya. */
function cells(c, item) {
  const title = (text) => div().flex_1().min_w(0).truncate().child(text);
  if (item.kind === "pr") return [icon("pr", 14, item.mine ? c.accentText : c.muted), div().flex_none().text_color(c.dim).child(item.ref), title(item.title), badge(...CI[item.ci])];
  if (item.kind === "security") return [badge(...(SEVERITY[item.severity] ?? SEVERITY.UNKNOWN)), title(item.title), div().flex_none().text_color(c.dim).child(item.meta)];
  if (item.kind === "docs") return [icon("doc", 14), title(item.title), badge(item.meta, item.meta === "outdated" ? "warn" : item.meta === "terbit" ? "ok" : "muted")];
  if (item.kind === "ticket") return [div().flex_none().text_color(c.dim).child(item.ref), title(item.title), ...flag(PRIORITY[item.priority]), ...(item.status ? flag(STATUS[item.status]) : [badge(item.meta)])];
  return [badge(...(FILE[item.status] ?? [item.status, "muted"])), title(item.path), amount(c, item)];
}

export function projectPage(view, project, prs, all, ws, active) {
  const c = palette();
  const tab = all.find((t) => t.id === view.tabId(ws, all));
  const slot = slotOf(ws, tab);
  const picked = Math.min(view.picked[slot] ?? 0, tab.items.length - 1);
  const item = tab.items[picked];
  const query = view.query[ws];
  const changes = (readShared("reii.changes") ?? {})[project.id];
  const isChange = tab.id === "ubah";
  if (isChange && ws === view.ws) loadDiff(view, project, item, changes?.at, view.cx);

  const [info] = overviewRows([project], prs, readShared("reii.repos"));
  const states = project.repos.filter((r) => r.github).map((r) => ({ name: r.name, ...prs[r.github] }));
  const failed = tab.id === "pr" ? states.filter((s) => s.error).map((s) => `${s.name}: ${s.error}`) : isChange ? [changes?.error].filter(Boolean) : [readShared("reii.tagteam")?.error ?? tab.error].filter(Boolean);
  const at = tab.id === "pr" ? info.at : isChange ? changes?.at : tab.at;
  // Baris perubahan punya judul repo dan kelompok; tab lain satu baris per item.
  const rows = isChange && !query ? changeRows(changes?.data) : tab.items.map((entry, index) => ({ type: "file", index, file: entry }));
  const draw = (r, i) => (r.type === "file" ? view.row(`${slot}-${r.index}`, r.index === picked, ...cells(c, isChange ? tab.items[r.index] : r.file))
    : h_flex().id(`judul-${i}`).h(36).px(10).gap(8).items_center().text_color(r.type === "error" ? c.warn : c.dim)
      .child(r.type === "repo" ? div().flex_none().font_semibold().text_color(c.fg).child(r.repo) : div().truncate().child(r.text))
      .when(r.type === "repo", (el) => el.child(badge(r.branch ?? "-", project.color))));
  view.rowOf[slot] = (index) => rows.findIndex((r) => r.type === "file" && r.index === index);

  const waiting = tab.count === null && !failed.length;
  const empty = query ? "Nggak ada yang cocok" : tab.id === "pr" && !states.length ? "Project ini belum punya repo GitHub" : isChange ? "Belum ada perubahan" : `Nggak ada ${tab.label} terbuka`;
  const cut = tab.id === "security" && !query && tab.count > tab.items.length;
  const list = tile({ id: `daftar-${slot}`, title: tab.open?.title ?? tab.label, sub: tab.open?.ref ?? project.name, icon: isChange ? "diff" : tab.id === "pr" ? "pr" : ICON[tab.id] ?? (tab.id === "security" ? "shield" : "ticket"), active, badge: badge(tab.count === null ? "-" : String(tab.open ? tab.items.length : tab.count)),
    right: h_flex().gap(8).items_center().when(tab.open, (el) => el.child(button("Kembali", { onClick: (cx) => { view.openFeature(null); cx.notify(); } }))).when(!tab.open, (el) => el.child(div().text_color(c.dim).child(ago(at, Date.now()))))
      .child(Input.new(view.search).h(28).w(130).px(8).rounded(8).border_1().border_color(query ? c.accent : c.border).bg(c.bg).text_size(12).text_color(c.fg)) },
  ...(info.missing ? [view.note("Folder tidak ada", "warn")] : []), ...failed.map((text) => view.note(`Gagal dibaca: ${text}`, "warn")),
  rows.length ? div().px(8).pb(8).flex_1().min_h(0).child(v_virtual_list(`isi-${slot}`, rows.length, ROW, (i) => String(i), ({ start, end }) => rows.slice(start, end).map((r, i) => draw(r, start + i))).track_scroll(view.scrolls[ws % 10]).size_full()
    // Baris di dalam daftar virtual tidak boleh punya on_click sendiri.
    .on_item_click((key, cx) => { const hit = rows[Number(key)]; if (hit?.type === "file") { view.picked[slot] = hit.index; cx.notify(); } }))
    : failed.length ? view.note("-") : waiting ? (isChange || tab.id === "pr" || inFlight(readShared("reii.tagteamBusy")) ? view.loading("Mengambil data") : view.note("Belum diambil. Klik Refresh.")) : view.note(empty),
  ...(cut ? [view.note(`${tab.items.length} paling parah dari ${tab.count}. Sisanya di Tagteam.`)] : []));

  const detail = isChange ? diffTile(view, item) : tile({ id: `detail-${slot}`, title: "Detail", icon: "info" },
    !item ? view.note("Pilih baris di kiri") : item.kind === "pr" ? prDetail(item) : item.kind === "security" ? securityDetail(item) : item.kind === "docs" ? docsDetail(item) : ticketDetail(view, item));

  const servers = (readShared("reii.servers")?.data ?? []).filter((s) => s.project === project.id).length;
  return v_flex().size_full().min_h(0).gap(GAP)
    .child(h_flex().h(36).flex_none().gap(GAP).items_center()
      .child(div().id("tab-project").flex_1().min_w(0).h_full().overflow_x_scroll()
        .child(tabs(`sub-${project.id}`, all.map((t) => ({ id: t.id, label: t.label, count: t.count === null ? "-" : String(t.count), color: project.color })), tab.id, (id, cx) => { view.openTab(ws, id); cx.notify(); })))
      .when(view.shell[project.id]?.error, (el) => el.child(div().id("shell-gagal").flex_none().tooltip(view.shell[project.id].error).child(badge("Terminal gagal dibuka", "err"))))
      .when(project.repos.length, (el) => el.child(view.shell[project.id]?.busy ? spinner() : button("Terminal", { icon: "terminal", onClick: (cx) => view.openShell(project, cx) })))
      .child(project.tagteam ? refreshButton() : badge("Belum terhubung ke Tagteam", "warn")))
    .child(h_flex().flex_1().min_h(0).gap(GAP).child(div().w_1_2().h_full().min_w(0).child(list)).child(div().flex_1().min_w(0).h_full().child(detail)))
    .child(div().h(58 + Math.min(4, Math.max(1, servers)) * 40).flex_none().child(view.serversTile([project], project)));
}
