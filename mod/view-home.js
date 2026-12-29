import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { readShared } from "./look.js";
import { openOverlay, setShared } from "herdr";
import { hours, overview, prsToday, summaryText, timeline } from "./explorer.js";
import { projectState, refreshTagteam } from "./store.js";
import { badge, button, icon, palette, progress, spinner, tile } from "./ui.js";
import { ago, formatMoney, formatTokens, overviewRows, prsIncomplete, stamp, inFlight } from "./view-model.js";

const GAP = 10;
const CATEGORY = { TICKET: ["ticket", "accent"], PROJECT: ["project", "info"], MEETING: ["meeting", "warn"], CHAT: ["chat", "ok"], NO_TICKET: ["tanpa ticket", "dim"] };
const KIND = { agent: ["worker", "warn"], ci: ["pr", "err"], urgent: ["ticket", "err"], secret: ["shield", "err"], docs: ["doc", "warn"], feedback: ["doc", "accent"] };
const midnight = () => new Date().setHours(0, 0, 0, 0);
const jakartaDay = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const cell = (child) => div().flex_1().min_w(0).h_full().child(child);

export const refreshButton = () => (inFlight(readShared("reii.tagteamBusy")) ? spinner() : button("Refresh", { icon: "refresh", onClick: () => { refreshTagteam().catch(() => {}); } }));

function todayTile(view, projects) {
  const c = palette();
  const { today, log } = readShared("reii.tagteam")?.me ?? {};
  // Tagteam memakai hari Jakarta; angka kemarin jangan tampil sebagai hari ini.
  const me = today?.data?.day === jakartaDay() ? today.data : null;
  const totals = me?.totals;
  const line = me && log?.data?.day === me.day ? timeline(log.data.blocks) : null;
  const done = projects.filter((p) => p.tagteam).map((p) => [p.name, overview(readShared("reii.tagteam")?.projects?.[p.tagteam], jakartaDay()).done]);
  const mine = readShared("reii.prsToday");
  const prs = prsToday(mine?.at >= midnight() ? mine.data : null, projects, midnight());
  const tokens = readShared("reii.tokens")?.data;
  const copy = (cx) => {
    cx.write_to_clipboard(summaryText({ date: stamp(Date.now()).date, workSec: totals?.workSec, done, prs, tokens: formatTokens(tokens?.total), cost: formatMoney(tokens?.cost) }));
    view.copied = true;
    cx.timer.after(2000, (cx) => { view.copied = false; cx.notify(); });
  };
  const stat = (label, value) => v_flex().flex_none().gap(2).child(div().text_size(15).font_semibold().child(value)).child(div().text_size(11).text_color(c.dim).child(label));
  const queue = me ? Object.entries({ maintenance: "maintenance", pinned: "pin", continued: "lanjutan", suggested: "saran", waiting: "nunggu orang" }).filter(([key]) => me.queue?.[key]?.length).map(([key, label]) => `${me.queue[key].length} ${label}`) : [];
  const facts = [
    ["Antrean", me ? queue.join(", ") || "kosong" : "-"],
    ["Meeting", me ? me.meetings?.length ? `${me.meetings.length} (${hours(me.meetingLoad?.today?.sec)})` : "tidak ada" : "-"],
    ["Maintenance selesai", done.map(([name, n]) => `${name} ${n ?? "-"}`).join("  ") || "-"],
    ["PR hari ini", prs ? `${prs.created} dibuat, ${prs.merged} merged` : "-"],
  ];
  return tile({ id: "hari-ini", title: "Hari ini", icon: "clock",
    badge: me ? badge(me.dayOff ? me.dayOff.name : me.doing || me.running ? "Kerja" : "Belum mulai", me.dayOff ? "warn" : "ok") : null,
    right: h_flex().gap(8).items_center().child(div().text_color(c.dim).child(ago(today?.at, Date.now()))).child(button(view.copied ? "Tersalin" : "Salin", { icon: "copy", onClick: copy })).child(refreshButton()) },
    ...[readShared("reii.tagteam")?.error ?? today?.error].filter(Boolean).map((text) => view.note(`Refresh Tagteam gagal: ${text}`, "err")),
    !me && !today?.error && inFlight(readShared("reii.tagteamBusy")) ? view.loading("Mengambil data Tagteam") : v_flex().id("hari-isi").px(14).pb(10).gap(12).flex_1().min_h(0).overflow_y_scroll()
      .child(h_flex().flex_none().gap(24).items_end().child(v_flex().gap(2).child(div().text_size(24).font_semibold().text_color(c.accentText).child(hours(totals?.workSec))).child(div().text_size(11).text_color(c.dim).child("jam kerja")))
        .child(stat("fokus terlama", hours(totals?.longestFocusSec))).child(stat("lewat AI", hours(totals?.viaAiSec))).child(stat("interupsi", String(totals?.interruptions ?? "-"))))
      .when(line, (el) => el.child(v_flex().flex_none().gap(5)
        .child(h_flex().w_full().h(14).rounded(5).overflow_hidden().bg(c.hover).children(line.segments.flatMap((s, i) => [
          div().h_full().flex_basis(0).flex_grow(Math.max(0, s.start - (line.segments[i - 1]?.end ?? 0)) * 1000),
          div().h_full().flex_basis(0).flex_grow((s.end - s.start) * 1000).bg(c[CATEGORY[s.category]?.[1] ?? "muted"])])))
        .child(h_flex().gap(12).text_size(11).text_color(c.dim).child(stamp(line.from).time)
          .children([...new Set(line.segments.map((s) => s.category))].map((k) => h_flex().gap(5).items_center().child(div().size(7).rounded(2).bg(c[CATEGORY[k]?.[1] ?? "muted"])).child(CATEGORY[k]?.[0] ?? k)))
          .child(div().flex_1()).child(stamp(line.to).time))))
      .child(v_flex().flex_none().gap(5).children(facts.map(([label, value]) => h_flex().gap(10).child(div().w(150).flex_none().text_color(c.dim).child(label)).child(div().flex_1().min_w(0).truncate().child(value))))));
}

function tokensTile(view, projects) {
  const c = palette();
  const colors = Object.fromEntries(projects.map((p) => [p.id, p.color]));
  const { data, error, at } = readShared("reii.tokens") ?? {};
  const saved = readShared("reii.quota");
  const quota = saved && Date.now() - saved.at < 15 * 60_000 ? saved : null;
  const limit = (id, label, q) => h_flex().flex_none().gap(10).items_center().child(div().w(66).flex_none().text_color(c.muted).child(label))
    .child(progress(`kuota-${id}`, (q?.left ?? 0) / 100, !q ? c.dim : q.left <= 10 ? c.err : q.left <= 30 ? c.warn : c.ok, 120))
    .child(div().w(66).flex_none().font_semibold().child(q ? `sisa ${q.left}%` : "-")).child(div().flex_1().min_w(0).truncate().text_color(c.dim).child(q?.resets ? `reset ${q.resets}` : ""));
  return tile({ id: "token", title: "Token dan kuota", icon: "token", right: h_flex().gap(8).items_center().child(div().text_color(c.dim).child(ago(at, Date.now())))
    .child(button("Kredit API", { icon: "open", onClick: (cx) => cx.open_url("https://console.anthropic.com/settings/billing") })) },
    ...(error ? [view.note(`Gagal dibaca: ${error}`, "err")] : []),
    v_flex().id("token-isi").px(14).pb(10).gap(10).flex_1().min_h(0).overflow_y_scroll()
      .child(h_flex().gap(12).items_end().flex_none().child(div().text_size(24).font_semibold().child(formatTokens(data?.total)))
        .child(div().text_size(16).text_color(c.accentText).child(formatMoney(data?.cost ?? null))).child(div().text_size(11).text_color(c.dim).child("estimasi setara API")))
      .child(limit("sesi", "5 jam", quota?.data?.session)).child(limit("minggu", "1 minggu", quota?.data?.week))
      .children((quota?.data?.models ?? []).map((m) => limit(m.name, m.name, m)))
      .when(quota?.error, (el) => el.child(div().text_color(c.warn).child("Kuota gagal dibaca")))
      .children((data?.byProject ?? []).map((p) => h_flex().flex_none().gap(10).items_center().child(h_flex().w(104).flex_none().child(badge(p.name, colors[p.id])))
        .child(progress(p.id, p.tokens / data.total, colors[p.id], 82)).child(div().w(66).flex_none().text_color(c.muted).child(formatTokens(p.tokens))).child(div().text_color(c.muted).child(formatMoney(p.cost)))))
      .when(data?.unpriced.length, (el) => el.child(div().text_color(c.warn).child(`Harga belum ada: ${data.unpriced.join(", ")}`))));
}

function projectsTile(view, projects, prs) {
  const c = palette();
  const rows = overviewRows(projects, prs, readShared("reii.repos"));
  const tagteam = readShared("reii.tagteam");
  const COLUMNS = [["maintenance", "Maint.", "warn"], ["done", "Selesai", "ok"], ["bug", "Bug", "err"], ["security", "Security", "err"], ["secret", "Secret", "err"]];
  const col = (child, color = c.muted) => h_flex().flex_1().min_w(0).text_color(color).child(child);
  const number = (n, tone) => col(n && n !== "0" ? badge(String(n), tone) : String(n ?? "-"));
  return tile({ id: "semua", title: "Project", icon: "folder", right: button("Pilih project", { icon: "settings", onClick: () => openOverlay({ mod: "reii", kind: "dialog", width: 680, height: 620, props: { view: "projects" } }) }) },
    v_flex().id("semua-isi").px(8).pb(8).flex_1().min_h(0).overflow_y_scroll()
      .child(h_flex().flex_none().px(10).pb(4).gap(10).text_size(11).child(div().w(120).flex_none().text_color(c.dim).child("project")).children([...COLUMNS.map(([, label]) => label), "PR", "CI gagal"].map((label) => col(label, c.dim))).child(div().w(110).flex_none()))
      .children(rows.map((r, i) => {
        const part = tagteam?.projects?.[projects[i].tagteam];
        const seen = overview(part, jakartaDay());
        // Kolomnya diambil di waktu berbeda; yang tampil umur data tertua.
        const at = Math.min(...[part?.mine, part?.report, part?.security].map((p) => p?.at).filter(Boolean));
        const failed = r.missing ? "Folder tidak ada" : r.error ?? (!projects[i].tagteam ? "Tanpa Tagteam" : [part?.mine, part?.report, part?.security].find((p) => p?.error)?.error);
        return view.row(`ws-${r.id}`, false, h_flex().w(120).flex_none().child(badge(r.name, r.color)),
          ...COLUMNS.map(([key, , tone]) => number(seen[key], tone)), number(r.prOpen, "info"), number(r.ciFail, "err"),
          div().w(110).flex_none().truncate().text_color(failed ? c.warn : c.dim).child(failed ?? ago(Number.isFinite(at) ? at : r.at, Date.now())))
          .on_click((_e, cx) => { setShared("reii.ws", i + 1); cx.notify(); });
      }))
      .when(!rows.length, (el) => el.child(view.note(projectState().error ?? "Belum ada project. Klik Pilih project."))));
}

function needsTile(view, projects, prs, items, active) {
  const c = palette();
  const at = Math.min(view.picked["0:"] ?? 0, items.length - 1);
  const tagteam = readShared("reii.tagteam");
  const unsure = prsIncomplete(projects, prs) || projects.some((p) => p.tagteam && ["items", "security", "docs"].some((part) => !tagteam?.projects?.[p.tagteam]?.[part]?.data));
  return tile({ id: "butuh", title: "Butuh lu", icon: "bell", active, badge: items.length ? badge(String(items.length), "warn") : null },
    v_flex().id("butuh-isi").px(8).pb(8).flex_1().min_h(0).overflow_y_scroll()
      .children(items.map((item, i) => view.row(`butuh-${i}`, i === at, icon(KIND[item.kind]?.[0] ?? "bell", 14, c[KIND[item.kind]?.[1] ?? "warn"]), div().flex_1().min_w(0).truncate().child(item.text))
        .on_click((_e, cx) => { view.picked["0:"] = i; view.act(item, cx); cx.notify(); })))
      .when(unsure, (el) => el.child(view.note("Sebagian data belum kebaca, jadi belum pasti lengkap", "warn")))
      .when(!items.length && !unsure, (el) => el.child(view.note("Aman, nggak ada yang nunggu lu"))));
}

export function homePage(view, projects, prs, items, active) {
  return v_flex().size_full().min_h(0).gap(GAP)
    .child(h_flex().h(272).flex_none().gap(GAP).child(cell(todayTile(view, projects))).child(cell(tokensTile(view, projects))))
    .child(div().h(62 + Math.max(2, Math.min(7, projects.length)) * 37).flex_none().child(projectsTile(view, projects, prs)))
    .child(h_flex().flex_1().min_h(0).gap(GAP).child(cell(needsTile(view, projects, prs, items, active))).child(cell(view.serversTile(projects))));
}
