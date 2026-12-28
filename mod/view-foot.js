import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, shared } from "herdr";
import { focusedPane, shownProject } from "./panes.js";
import { footKeys } from "./shortcuts.js";
import { projectState } from "./store.js";
import { MONO, keycap, palette } from "./ui.js";
import { activeProjects } from "./view-model.js";

const area = () => {
  if (shownProject()) return focusedPane() ? "terminal" : "reii";
  return shared("reii.mainFocus") ? (shared("reii.ws") ? "project" : "home") : "reii";
};

export class FootView {
  render() {
    const c = palette();
    const hint = ([key, label]) => h_flex().flex_none().gap(6).items_center().child(keycap(key)).child(label);
    return h_flex().size_full().px(12).gap(16).items_center().overflow_hidden().bg(c.bg).font_family(MONO).text_size(11).text_color(c.muted)
      .children(footKeys(area(), Math.min(9, activeProjects(projectState().projects).length + 1)).map(hint))
      .child(div().flex_1())
      .child(div().id("semua-shortcut").flex_none().cursor_pointer().hover((s) => s.text_color(c.fg)).on_click(() => run("reii.help")).child(hint(["Ctrl+?", "semua shortcut"])));
  }
}
