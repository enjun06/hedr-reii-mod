import { div, image, svg } from "gpui-kit";
import { look, palette } from "./look.js";

/** Gambar dibuat oleh scripts/avatar.py. Garis segi enam saat kerja sudah ada di animasinya. */
const MOODS = {
  idle: { art: "idle", tone: "dim" },
  working: { art: "work", tone: "accentText" },
  blocked: { art: "work", tone: "warn" },
  done: { art: "done", tone: "ok" },
};
const ARTS = ["idle", "work", "done"];

export const toneOf = (mood) => MOODS[mood].tone;

/** `moving` hanya menyalakan gerak yang berulang; ganti gambar tetap bergeser selama setting avatar nyala. */
export function avatar(mood, moving, size = 54) {
  const { art, tone } = MOODS[mood];
  const { motion } = look();
  const live = motion && moving;
  const picture = (file) => image(`mods/reii/avatar/${file}`).absolute().top(0).left(0).size_full();

  // Ganti gambar: yang lama mengecil ke tengah, yang baru muncul membesar dan sedikit memantul.
  const layer = (name) => {
    const on = name === art;
    const side = on ? size : 0;
    const box = div().id(`reii-${name}`).absolute().top((size - side) / 2).left((size - side) / 2).w(side).h(side).opacity(on ? 1 : 0)
      .child(picture(`${name}.png`))
      .when(on && live && mood !== "blocked", (el) => el.child(picture(`${name}.webp`)));
    if (!motion) return box;
    return ["top", "left", "width", "height"].reduce((el, p) => el.spring(p, { response: 420, damping: 0.55, epsilon: 0.3 }), box).transition("opacity", 180);
  };

  const line = svg("mods/reii/avatar/frame.svg").absolute().top(0).left(0).size(size).text_color(palette()[tone]);
  const stage = div().relative().flex_none().size(size).children(ARTS.map(layer))
    .when(mood !== "working" || !live, (el) => el.child(live && mood === "blocked" ? line.loop("opacity", { from: 0.3, to: 1, period: 800 }) : line));
  return live && mood === "blocked" ? stage.loop("left", { from: -1.5, to: 1.5, period: 240 }) : stage;
}
