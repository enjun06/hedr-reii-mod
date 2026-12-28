import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { SHORTCUTS } from "./shortcuts.js";
import { MONO, button, keycap, palette } from "./ui.js";

export class HelpView {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  render() {
    const c = palette();
    const group = ({ title, keys }) => v_flex().gap(7).child(div().text_color(c.accentText).font_semibold().child(title))
      .children(keys.map(([key, label]) => h_flex().gap(10).items_center().child(h_flex().w(112).flex_none().child(keycap(key))).child(div().flex_1().min_w(0).text_color(c.muted).child(label))));
    const column = (...groups) => v_flex().flex_1().min_w(0).gap(18).children(groups.map(group));
    return v_flex().id("bantuan").track_focus(this.handle).size_full().min_h(0).p(18).gap(16).rounded(12).bg(c.surface).font_family(MONO).text_size(12).text_color(c.fg)
      .child(h_flex().flex_none().items_center().child(div().flex_1().text_size(14).font_semibold().child("Semua shortcut"))
        .child(button("Tutup", { icon: "close", onClick: () => closeOverlay(props().overlay) })))
      .child(h_flex().id("bantuan-isi").flex_1().min_h(0).overflow_y_scroll().items_start().gap(24).child(column(SHORTCUTS[0], SHORTCUTS[2])).child(column(SHORTCUTS[1], SHORTCUTS[3])));
  }
}
