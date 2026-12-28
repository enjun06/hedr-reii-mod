import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, checking, nextCommand, notify, openOverlay, run, setShared, settings, shared, terminals, window as frame } from "herdr";
import { look, setLook, writeTheme } from "./look.js";
import { askClose, movePane, restorePanes, showOverview, shownProject, splitPane, tidyPanes, zoomPane } from "./panes.js";
import { loadProjects, projectState, refreshAll, refreshStale, refreshTagteam } from "./store.js";
import { tint } from "./color.js";
import { MONO, badge, icon, palette, spinner, tabs } from "./ui.js";
import { activeProjects, dayPart, formatTokens, stamp } from "./view-model.js";
import { workerRows } from "./workers.js";

export const openWorkspace = (n) => {
  if (n > activeProjects(projectState().projects).length) return;
  setShared("reii.ws", n);
  showOverview();
};

/** Project yang terminalnya tampil, atau project di halaman yang sedang dibuka. */
const terminalProject = () => {
  const { projects } = projectState();
  const shown = shownProject();
  return shown ? projects.find((p) => p.id === shown) : activeProjects(projects)[(shared("reii.ws") ?? 0) - 1];
};

const split = (dir) => async (cx) => {
  const project = terminalProject();
  if (!project?.repos.length) return;
  const { error } = await splitPane(cx, project, dir);
  if (error) notify({ title: "Terminal gagal dibuka", body: error, level: "error" });
};

const COMMANDS = {
  theme: () => setLook({ mode: look().mode === "dark" ? "light" : "dark" }),
  settings: () => openOverlay({ mod: "reii", kind: "dialog", width: 560, props: { view: "settings" } }),
  projects: () => openOverlay({ mod: "reii", kind: "dialog", width: 680, height: 620, props: { view: "projects" } }),
  worker: () => setShared("reii.workerOpen", !shared("reii.workerOpen")),
  refresh: refreshAll,
  help: () => openOverlay({ mod: "reii", kind: "dialog", width: 760, height: 540, props: { view: "help" } }),
  splitRight: split("right"), splitLeft: split("left"), splitDown: split("down"), splitUp: split("up"),
  closePane: (cx) => askClose(cx),
  zoomPane: (cx) => zoomPane(cx),
  // Di luar area split, kanan dan kiri ditangani layar utama.
  right: (cx) => movePane(cx, "right"), left: (cx) => movePane(cx, "left"),
  up: (cx) => movePane(cx, "up") || run("agent.prev"), down: (cx) => movePane(cx, "down") || run("agent.next"),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`ws${n}`, () => openWorkspace(n - 1)])),
};

export class BarView {
  init(_props, cx) {
    this.width = 1600;
    writeTheme();
    if (!checking()) restorePanes();
    cx.spawn(async () => { await loadProjects(); refreshStale(); await refreshTagteam({ onlyStale: true }); });
    cx.timer.every(20_000, (cx) => { if (frame()?.visible) { refreshStale(); cx.notify(); } });
    cx.spawn(async (cx) => { for (;;) { COMMANDS[await nextCommand()]?.(cx); cx.notify(); } });
  }

  render(cx) {
    cx.timer.after(0, tidyPanes);
    const c = palette();
    const w = frame();
    const names = activeProjects(projectState().projects);
    const short = (label) => (this.width < 1100 ? label.slice(0, 4) : label);
    const items = [{ id: 0, label: "Beranda" }, ...names.map((p, i) => ({ id: i + 1, label: short(p.name), color: p.color }))];
    const now = stamp(Date.now());
    const part = dayPart(new Date().getHours());
    const day = tint(c, c[part.tone]);
    const workers = workerRows(terminals(), projectState().projects, Date.now());
    const working = workers.filter((w) => w.state === "kerja").length;
    const shown = agents();
    const blocked = [...shown.filter((a) => a.status === "blocked").map((a) => ({ address: a.address, command: "agent.focus" })),
      ...workers.filter((w) => w.state === "butuh" && !shown.some((a) => a.address === w.address)).map((w) => ({ address: w.address, command: "terminal.peek" }))];
    const tokens = shared("reii.tokens")?.data?.total;
    const press = (id, tip, onClick, ...inner) => h_flex().id(id).h(28).px(8).gap(6).flex_none().items_center().rounded(8).cursor_pointer().active((s) => s.opacity(0.7))
      .hover((s) => s.bg(c.hover)).tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { onClick(); cx.notify(); }).children(inner);
    const caption = (name, command, tip) => press(`win-${name}`, tip, () => run(command), svg(`mods/tabs/win-${name}.svg`).size(16).text_color(c.muted));

    return h_flex().id("bar").size_full().min_w(0).gap(10).pl(8).pr(8).items_center().bg(c.bg).border_b(1).border_color(c.border)
      .font_family(MONO).text_size(12).text_color(c.muted)
      .on_size_change(({ width }, cx) => { this.width = width / (settings().zoom || 1); cx.notify(); })
      .child(div().id("bar-tabs").flex_1().min_w(0).h_full().overflow_x_scroll()
        .child(tabs("tab", items, Math.min(shared("reii.ws") ?? 0, names.length), openWorkspace)))
      .child(h_flex().flex_none().gap(8).h(28).px(10).rounded(9).items_center().bg(day.bg).text_color(day.fg)
        .child(icon(part.icon, 15, day.fg)).child(div().font_semibold().child(part.label))
        )
      .child(h_flex().flex_none().gap(8).h(28).px(10).rounded(9).items_center().border_1().border_color(c.border).bg(c.surface)
        .child(icon("calendar", 14)).when(this.width >= 1250, (el) => el.child(div().text_color(c.fg).child(now.date)))
        .child(div().font_semibold().text_color(c.accentText).child(now.time)))
      .child(h_flex().flex_1().min_w(0).justify_end().gap(4).items_center()
        .child(press("worker", "Worker (Alt+W)", COMMANDS.worker, working ? spinner() : icon("worker"), `${working} jalan`))
        .when(blocked.length, (el) => el.child(press("needs-you", "Buka agent yang menunggu",
          () => run(blocked[0].command, { terminal: blocked[0].address }), badge(`${blocked.length} NEEDS YOU`, "warn"))))
        .child(h_flex().px(8).gap(6).flex_none().items_center().child(icon("token")).child(formatTokens(tokens)))
        .child(press("theme", "Ganti light atau dark (Alt+T)", COMMANDS.theme, icon(c.light ? "moon" : "sun")))
        .child(press("settings", "Setting tampilan", COMMANDS.settings, icon("settings")))
        .when(w?.buttons, (el) => el.child(caption("min", "window.minimize", "Minimize"))
          .child(caption(w.maximized ? "restore" : "max", "window.maximize", w.maximized ? "Restore" : "Maximize"))
          .child(caption("close", "window.close", "Tutup jendela"))));
  }
}
