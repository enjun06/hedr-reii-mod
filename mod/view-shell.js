import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props, run, shared } from "herdr";
import { showOverview } from "./panes.js";
import { projectState } from "./store.js";
import { badge, button, icon, palette, MONO } from "./ui.js";

/** Kepala area split satu project. */
export class ShellView {
  render() {
    const c = palette();
    const project = projectState().projects.find((p) => p.id === props()?.project);
    const ask = shared("reii.closeAsk");
    return h_flex().size_full().min_w(0).px(10).gap(8).items_center().bg(c.surface).border_1().border_color(c.border).font_family(MONO).text_size(12)
      .child(icon("terminal")).child(div().flex_1().min_w(0).truncate().font_semibold().text_color(c.fg).child(`Terminal ${project?.name ?? ""}`))
      .when(ask, (el) => el.child(badge(`${ask.program} masih jalan. Alt+Q lagi buat matiin`, "warn")))
      .child(button("Split", { icon: "terminal", onClick: () => run("reii.splitRight") }))
      .child(button("Kembali", { icon: "close", onClick: showOverview }));
  }
}
