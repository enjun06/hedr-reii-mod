import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LOOK, PRESETS, contrast, derivePalette, parseHex, readLook, terminalTheme, tint } from "../mod/color.js";

const TEXT = ["fg", "muted", "dim", "accentText", "ok", "warn", "err", "info"];
const BACK = ["bg", "surface", "raised", "hover"];

function readable(c) {
  for (const text of TEXT) for (const back of BACK) {
    assert.ok(contrast(c[text], c[back]) >= 4.5, `${text} ${c[text]} di ${back} ${c[back]}: ${contrast(c[text], c[back]).toFixed(2)}`);
  }
  assert.ok(contrast(c.accentInk, c.accent) >= 4.5, "accentInk di accent");
}

test("contrast hitam putih 21", () => assert.equal(Math.round(contrast("#000000", "#ffffff")), 21));

for (const [name, preset] of Object.entries(PRESETS)) for (const mode of ["dark", "light"]) {
  test(`${name} ${mode} terbaca`, () => {
    const c = derivePalette(preset[mode]);
    readable(c);
    assert.equal(c.light, mode === "light");
  });
}

test("warna pilihan user tidak diubah walau sulit dibaca", () => {
  const c = derivePalette({ base: "#777777", accent: "#787878" });
  assert.equal(c.bg, "#777777");
  assert.equal(c.accent, "#787878");
});

for (const base of ["#000000", "#ffffff", "#777777", "#ff0000", "#0000ff", "#00ff00", "#808000"]) {
  test(`base ${base} tetap terbaca`, () => readable(derivePalette({ base, accent: base })));
}

test("latar turunan dibedakan dari base", () => {
  const c = derivePalette(PRESETS.lime.dark);
  assert.equal(new Set([c.bg, c.surface, c.raised, c.hover, c.border]).size, 5);
});

test("hex", () => {
  assert.equal(parseHex("C6F24E"), "#c6f24e");
  assert.equal(parseHex(" #abc "), "#aabbcc");
  assert.equal(parseHex("#12345"), null);
  assert.equal(parseHex("merah"), null);
  assert.equal(parseHex(""), null);
});

test("latar light lebih terang dari base, seperti kartu di mockup", () => {
  const c = derivePalette(PRESETS.lime.light);
  assert.ok(contrast(c.surface, "#000000") > contrast(c.bg, "#000000"));
});

test("tema terminal lengkap dan valid", () => {
  for (const mode of ["dark", "light"]) {
    const t = terminalTheme(derivePalette(PRESETS.lime[mode]));
    assert.equal(t.ansi.length, 16);
    for (const hex of [t.background, t.foreground, t.selection, ...t.ansi, ...Object.values(t.colors)]) assert.equal(parseHex(hex), hex);
  }
});

test("look yang rusak kembali ke default, yang benar dipertahankan", () => {
  assert.deepEqual(readLook(null), DEFAULT_LOOK);
  const look = readLook({ mode: "light", preset: "hilang", dark: { base: "merah", accent: "#abc" }, motion: false });
  assert.equal(look.mode, "light");
  assert.equal(look.motion, false);
  assert.deepEqual(look.dark, { base: DEFAULT_LOOK.dark.base, accent: "#aabbcc" });
  assert.deepEqual(look.light, DEFAULT_LOOK.light);
});

test("teks berwarna di atas latar senada tetap terbaca", () => {
  for (const preset of Object.values(PRESETS)) for (const mode of ["dark", "light"]) {
    const c = derivePalette(preset[mode]);
    for (const color of [c.accent, c.ok, c.warn, c.err, c.info, c.muted, "#6db6f2", "#e8926b", "#93c48a", "#d79ae0", "#e3bd6c"]) {
      const t = tint(c, color);
      assert.ok(contrast(t.fg, t.bg) >= 4.5, `${color} ${mode}`);
      assert.notEqual(t.bg, c.surface);
    }
  }
});

test("warna yang sama tidak dihitung ulang: dipanggil ratusan kali per render", () => {
  const c = derivePalette(PRESETS.laut.dark);
  assert.equal(tint(c, "#6db6f2"), tint(c, "#6db6f2"));
  assert.notEqual(tint(c, "#6db6f2").bg, tint(derivePalette(PRESETS.laut.light), "#6db6f2").bg);
});
