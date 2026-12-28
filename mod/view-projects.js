import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { ROOT } from "./paths.js";
import { projectRows, toggleRepo, toggleRow } from "./projects.js";
import { loadProjects, projectState, runScript, saveProjects } from "./store.js";
import { MONO, badge, button, icon, palette, spinner } from "./ui.js";

export class ProjectsView {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    loadProjects();
    cx.spawn(async (cx) => {
      this.scan = await runScript("repos", [ROOT.slice(0, ROOT.lastIndexOf("/"))]);
      cx.notify();
    });
  }

  save(change, cx) {
    cx.spawn(async (cx) => {
      this.error = await saveProjects(change).then(() => null, (e) => `Gagal menyimpan: ${e?.message ?? e}`);
      cx.notify();
    });
  }

  render() {
    const c = palette();
    const { projects, error } = projectState();
    const problem = error ?? this.error ?? this.scan?.error;
    const box = (on) => h_flex().size(16).flex_none().items_center().justify_center().rounded(3).border_1()
      .border_color(on ? c.accent : c.dim).when(on, (el) => el.bg(c.accent).child(icon("check", 12, c.accentInk)));
    const repo = (row, i) => (r, n) => h_flex().id(`repo-${i}-${n}`).ml(26).px(6).py(3).gap(10).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(c.hover))
      .on_click((_e, cx) => this.save((projects) => toggleRepo(projects, row, r.path), cx)).child(box(r.enabled))
      .child(div().w(190).flex_none().truncate().text_color(r.enabled ? c.fg : c.muted).child(r.name))
      .child(div().w(100).flex_none().truncate().text_color(c.muted).child(r.base))
      .child(div().flex_1().truncate().text_color(r.warning ? c.warn : c.dim).child(r.warning ? `! ${r.warning}` : r.github ?? "bukan GitHub"));
    const row = (r, i) => v_flex().flex_none().px(10).py(6).gap(1)
      .child(h_flex().id(`project-${i}`).px(6).py(4).rounded(6).cursor_pointer().hover((s) => s.bg(c.hover))
        .on_click((_e, cx) => this.save((projects) => toggleRow(projects, r), cx)).gap(10).items_center().child(box(r.enabled)).child(div().font_semibold().child(r.name))
        .child(badge(r.enabled ? "dipantau" : "tidak dipantau", r.enabled ? "ok" : "muted")))
      .children(r.repos.map(repo(r, i)));

    return v_flex().id("projects").track_focus(this.handle).size_full().min_h(0).p(18).gap(12).rounded(12).bg(c.surface)
      .font_family(MONO).text_size(12).text_color(c.fg)
      .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); } })
      .child(div().flex_none().text_size(14).font_semibold().child("Pilih project dan repo"))
      .when(problem, (el) => el.child(div().flex_none().text_color(c.err).child(problem)))
      .when(!this.scan, (el) => el.child(h_flex().gap(8).text_color(c.muted).child(spinner()).child("Mencari repo")))
      // Config rusak: jangan tawarkan centang, supaya file user tidak tertimpa.
      .child(v_flex().id("daftar").flex_1().min_h(0).overflow_y_scroll()
        .children(this.scan?.data && !error ? projectRows(projects, this.scan.data).map(row) : []))
      .child(h_flex().flex_none().justify_end().child(button("Selesai", { primary: true, onClick: () => closeOverlay(props().overlay) })));
  }
}
