import { Background, PathBuilder, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { tint } from "./color.js";
import { look, palette } from "./look.js";

export { palette };
export const MONO = "JetBrains Mono";

export const icon = (name, size = 14, color = palette().muted) =>
  svg(`mods/reii/icons/${name}.svg`).size(size).flex_none().text_color(color);

const STEPS = ["▘", "▝", "▗", "▖"];

/** `frames` berjalan di native 4 kali per detik tanpa render ulang; `.spin()` menggambar jendela 30 kali per detik. */
export const spinner = (color = palette().accentText) => (look().motion
  ? div().w(14).flex_none().text_center().font_family(MONO).text_color(color).frames(STEPS, 250)
  : icon("hex", 14, color));

function gloss(height, top = palette().light ? "#ffffff99" : "#ffffff0d") {
  const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
  return globalThis.window.paint_path(rect, Background.linear_gradient(180, top, "#ffffff00")).absolute().top(0).left(0).w_full().h(height);
}

/** Kepala pane: ikon, nama tebal, keterangan redup, garis bawah. */
export function paneHead({ title, sub, icon: name, badge: tag, right, active }) {
  const c = palette();
  return h_flex().h(36).flex_none().min_w(0).px(12).gap(8).items_center().border_b(1).border_color(c.border).font_family(MONO).text_size(12)
    .when(name, (el) => el.child(icon(name, 14, active ? c.accentText : c.muted)))
    .child(div().min_w(0).truncate().font_semibold().text_color(c.fg).child(title))
    .when(tag, (el) => el.child(tag)).child(div().flex_1().min_w(0).truncate().text_color(c.dim).child(sub ?? ""))
    .when(right, (el) => el.child(div().flex_none().child(right)));
}

export function tile({ id, active, ...head }, ...children) {
  const c = palette();
  return v_flex().id(id).relative().size_full().min_h(0).overflow_hidden().rounded(8).border_1()
    .border_color(active ? c.accent : c.border).bg(c.surface).child(paneHead({ ...head, active }))
    .child(v_flex().flex_1().min_h(0).pt(8).children(children));
}

/** Gerak ala Hyprland: cepat, sedikit memantul. Elemennya butuh id supaya posisi lamanya diingat. */
export const glide = (el, ...properties) =>
  spring(el, { response: 300, damping: 0.82, epsilon: 0.5 }, properties);

/** Untuk bidang besar seperti halaman: lebih pelan dan tidak memantul. */
export const drift = (el, ...properties) => spring(el, { response: 420, damping: 1, epsilon: 0.5 }, properties);

const spring = (el, policy, properties) => properties.reduce((e, p) => e.spring(p, policy), el);

const CHAR = 7.2; // lebar satu huruf JetBrains Mono 12 px
const tabWidth = ({ label, count }) => Math.ceil(50 + label.length * CHAR + Math.max(0, (count ?? "").length - 1) * 7);

/** `name` harus unik di satu layar: posisi animasi diingat per id. */
export function tabs(name, items, activeId, onSelect) {
  const c = palette();
  const widths = items.map((item) => tabWidth(item));
  const at = items.findIndex((item) => item.id === activeId);
  const left = widths.slice(0, at).reduce((sum, w) => sum + w, 0);
  const lit = tint(c, items[at].color ?? c.accent);
  return h_flex().relative().h_full()
    .child(glide(div().id(`${name}-latar`).absolute().top(7).bottom(7).left(left).w(widths[at]).bg(lit.bg), "left", "width"))
    .children(items.map((item, i) => {
      const on = i === at;
      const t = tint(c, item.color ?? c.accent);
      return h_flex().id(`${name}-${item.id}`).relative().h_full().w(widths[i]).flex_none().px(8).gap(8).items_center().cursor_pointer()
        .font_family(MONO).text_size(12).text_color(on ? lit.fg : c.muted).hover((s) => s.text_color(c.fg))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => onSelect(item.id, cx))
        .child(h_flex().h(20).min_w(20).px(4).flex_none().items_center().justify_center().bg(t.bg).text_size(11).font_semibold().text_color(t.fg).child(item.count ?? String(i + 1)))
        .child(div().font_semibold().child(item.label));
    }))
    .child(glide(div().id(`${name}-garis`).absolute().bottom(5).left(left).w(widths[at]).h(2).bg(items[at].color ?? c.accent), "left", "width"));
}

/** Label berwarna; `tone` boleh nama warna palet atau hex. */
export function badge(text, tone = "muted") {
  const c = palette();
  const t = tint(c, c[tone] ?? tone);
  return div().flex_none().px(8).py(2).rounded(8).bg(t.bg).font_family(MONO).text_size(11).font_medium().text_color(t.fg).child(text);
}

/** Tombol keyboard, dengan tepi bawah tebal seperti keycap. */
export function keycap(text) {
  const c = palette();
  return div().flex_none().px(6).py(1).rounded(5).border_1().border_b(2).border_color(c.border).bg(c.raised)
    .font_family(MONO).text_size(11).font_semibold().text_color(c.fg).child(text);
}

export function button(label, { primary = false, danger = false, icon: name, onClick } = {}) {
  const c = palette();
  const ink = primary ? c.accentInk : danger ? tint(c, c.err).fg : c.fg;
  return h_flex().id(`btn-${label}`).relative().overflow_hidden().flex_none().h(30).px(14).gap(7).items_center().rounded(9)
    .bg(primary ? c.accent : danger ? tint(c, c.err).bg : c.raised).text_color(ink).when(!primary, (el) => el.border_1().border_color(c.border))
    .font_family(MONO).text_size(12).font_medium().cursor_pointer()
    .hover((s) => (primary || danger ? s.opacity(0.9) : s.bg(c.hover).border_color(c.accent))).active((s) => s.opacity(0.7))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => onClick?.(cx))
    .when(primary, (el) => el.child(gloss(15, "#ffffff26"))).when(name, (el) => el.child(icon(name, 13, ink))).child(label);
}

export function progress(id, fraction, color, width = 150) {
  const c = palette();
  const full = Math.max(0, Math.min(1, fraction)) * width;
  return div().relative().w(width).h(8).flex_none().rounded(4).overflow_hidden().bg(c.hover)
    .child(glide(div().id(`isi-${id}`).absolute().top(0).left(0).h_full().w(full).rounded(4).bg(color ?? c.accent), "width"));
}
