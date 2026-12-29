import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { closeOverlay, layout, props, run, theme } from "herdr";
import { DEFAULT_LOOK, PRESETS, parseHex } from "./color.js";
import { look, setLook, writeTheme } from "./look.js";
import { MONO, button, icon, palette } from "./ui.js";

const FIELDS = { base: "Warna dasar", accent: "Warna aksen" };

export class SettingsView {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.bad = {};
    this.inputs = {};
    for (const field of Object.keys(FIELDS)) {
      const input = InputState.new({ value: look()[look().mode][field] });
      input.on("change", (_e, cx) => this.edit(field, input.value(), cx));
      this.inputs[field] = input;
    }
    this.mode = look().mode;
    this.handle.focus();
  }

  fill(cx) {
    const l = look();
    this.mode = l.mode;
    this.bad = {};
    for (const [field, input] of Object.entries(this.inputs)) input.set_value(l[l.mode][field]);
    cx.notify();
  }

  edit(field, text, cx) {
    const l = look();
    const hex = parseHex(text);
    this.bad[field] = !hex;
    if (hex && hex !== l[l.mode][field]) setLook({ preset: "custom", [l.mode]: { ...l[l.mode], [field]: hex } });
    cx.notify();
  }

  apply(change, cx) {
    setLook(change);
    this.fill(cx);
  }

  render(cx) {
    const c = palette();
    const l = look();
    // Mode juga bisa diganti lewat alt-t saat dialog terbuka.
    if (this.mode !== l.mode) { this.mode = l.mode; cx.timer.after(0, (cx) => this.fill(cx)); }
    const choice = (id, on, change, ...inner) => h_flex().id(id).h(30).px(10).gap(7).items_center().rounded(9).border_1()
      .border_color(on ? c.accent : c.border).bg(on ? c.hover : c.raised).text_color(on ? c.fg : c.muted).cursor_pointer()
      .hover((s) => s.bg(c.hover)).on_click((_e, cx) => this.apply(change, cx)).children(inner);
    const row = (label, ...inner) => h_flex().gap(8).items_center()
      .child(div().w(120).flex_none().text_color(c.muted).child(label)).children(inner);
    const dot = (color) => div().size(12).flex_none().rounded(3).border_1().border_color(c.border).bg(color);

    return v_flex().id("settings").track_focus(this.handle).w_full().min_h(0).p(18).gap(14).rounded(12).bg(c.surface)
      .font_family(MONO).text_size(12).text_color(c.fg)
      .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); } })
      .child(h_flex().items_center().child(div().flex_1().text_size(14).font_semibold().child("Setting tampilan"))
        .child(div().id("tutup").cursor_pointer().tooltip("Tutup").on_click(() => closeOverlay(props().overlay)).child(icon("close"))))
      .child(row("Mode",
        choice("mode-dark", l.mode === "dark", { mode: "dark" }, icon("moon"), "Dark"),
        choice("mode-light", l.mode === "light", { mode: "light" }, icon("sun"), "Light")))
      .child(row("Palet", ...Object.entries(PRESETS).map(([name, p]) =>
        choice(`palet-${name}`, l.preset === name, { preset: name, ...p }, dot(p[l.mode].base), dot(p[l.mode].accent), name))))
      .children(Object.entries(FIELDS).map(([field, label]) => v_flex().gap(4)
        .child(row(label, dot(l[l.mode][field]), Input.new(this.inputs[field]).h(30).w(130).px(8).rounded(8).border_1()
          .border_color(this.bad[field] ? c.err : c.border).bg(c.bg).text_size(12).text_color(c.fg)))
        .when(this.bad[field], (el) => el.child(div().pl(128).text_color(c.err).child("Kode warna belum benar, contoh #c6f24e")))))
      .child(row("Avatar & spinner",
        choice("motion-on", l.motion, { motion: true }, "Nyala"), choice("motion-off", !l.motion, { motion: false }, "Mati")))
      .when(theme().background !== c.surface, (el) => el.child(h_flex().gap(10).items_center()
        .child(div().flex_1().text_color(c.warn).child("Tema terminal sedang diatur dari Herdr"))
        .child(button("Pakai tema Reii", { onClick: () => { writeTheme(); run("layout.set", { layout: { ...layout(), theme: { light: "reii", dark: "reii" } } }); } }))))
      .child(h_flex().justify_end().gap(8)
        .child(button("Kembali ke default", { onClick: (cx) => this.apply(DEFAULT_LOOK, cx) }))
        .child(button("Selesai", { primary: true, onClick: () => closeOverlay(props().overlay) })));
  }
}
