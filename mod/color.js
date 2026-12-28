export const PRESETS = {
  lime: { dark: { base: "#0f1112", accent: "#c6f24e" }, light: { base: "#ebe5da", accent: "#5c7a0a" } },
  tanah: { dark: { base: "#171412", accent: "#e8926b" }, light: { base: "#ebe5da", accent: "#a8452a" } },
  laut: { dark: { base: "#10151b", accent: "#6db6f2" }, light: { base: "#e9e6df", accent: "#1f5f96" } },
  anggur: { dark: { base: "#161318", accent: "#d79ae0" }, light: { base: "#ebe4e0", accent: "#83377f" } },
};

export const DEFAULT_LOOK = { mode: "dark", preset: "lime", ...PRESETS.lime, motion: true };

const READABLE = 4.5;

export function parseHex(text) {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text).trim())?.[1].toLowerCase();
  if (!hex) return null;
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`;
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function mix(from, to, amount) {
  const b = channels(to);
  return `#${channels(from).map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex) {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

export function derivePalette({ base, accent }) {
  const light = contrast(base, "#000000") > contrast(base, "#ffffff");
  const ink = light ? "#000000" : "#ffffff";
  const steps = light ? { surface: 0.62, raised: 0.4, hover: 0.2 } : { surface: 0.035, raised: 0.065, hover: 0.1 };
  const back = { bg: base };
  for (const [name, amount] of Object.entries(steps)) {
    const shifted = mix(base, "#ffffff", amount);
    back[name] = contrast(ink, shifted) >= READABLE ? shifted : base;
  }
  // Geser ke hitam atau putih sampai terbaca di semua latar; ink sendiri selalu lolos.
  const readable = (color) => {
    for (let i = 0; i <= 50; i++) {
      const shifted = mix(color, ink, i / 50);
      if (Object.values(back).every((b) => contrast(shifted, b) >= READABLE)) return shifted;
    }
    return ink;
  };
  const tone = light
    ? { ok: "#33713f", warn: "#8a5a08", err: "#b02a2a", info: "#2b5f9e" }
    : { ok: "#93c48a", warn: "#e3bd6c", err: "#f07f7a", info: "#83b3dc" };
  return {
    ...back,
    border: mix(base, ink, light ? 0.16 : 0.15),
    fg: readable(mix(base, ink, light ? 0.82 : 0.88)),
    muted: readable(mix(base, ink, 0.62)),
    dim: readable(mix(base, ink, 0.48)),
    accent,
    accentText: readable(accent),
    accentInk: contrast("#000000", accent) > contrast("#ffffff", accent) ? "#000000" : "#ffffff",
    ok: readable(tone.ok), warn: readable(tone.warn), err: readable(tone.err), info: readable(tone.info),
    light,
  };
}

const tints = new Map();

/** Latar tipis senada dengan warna, plus versi teksnya yang tetap terbaca. */
export function tint(c, color) {
  const key = c.surface + color;
  if (!tints.has(key)) tints.set(key, computeTint(c, color));
  return tints.get(key);
}

function computeTint(c, color) {
  const bg = mix(c.surface, color, c.light ? 0.16 : 0.2);
  const ink = c.light ? "#000000" : "#ffffff";
  for (let i = 0; i < 50; i++) {
    const fg = mix(color, ink, i / 50);
    if (contrast(fg, bg) >= READABLE) return { bg, fg };
  }
  return { bg, fg: ink };
}

export function readLook(saved) {
  const pair = (mode) => ({
    base: parseHex(saved?.[mode]?.base) ?? DEFAULT_LOOK[mode].base,
    accent: parseHex(saved?.[mode]?.accent) ?? DEFAULT_LOOK[mode].accent,
  });
  return {
    mode: saved?.mode === "light" ? "light" : "dark",
    preset: PRESETS[saved?.preset] || saved?.preset === "custom" ? saved.preset : DEFAULT_LOOK.preset,
    dark: pair("dark"),
    light: pair("light"),
    motion: saved?.motion !== false,
  };
}

export function terminalTheme(c) {
  const violet = c.light ? "#7b4690" : "#c9a0d0";
  const cyan = c.light ? "#1f6b70" : "#7cc4c4";
  const hues = [c.err, c.ok, c.warn, c.info, violet, cyan];
  return {
    background: c.surface, foreground: c.fg, selection: mix(c.surface, c.accent, 0.3), cursor: c.accentText,
    ansi: [c.light ? c.fg : c.border, ...hues, c.light ? c.border : c.muted, c.dim, ...hues, c.light ? c.surface : c.fg],
    colors: {
      background: c.surface, surface: c.surface, canvas: c.bg, chrome: c.bg, popover: c.surface, raised: c.raised, hover: c.hover,
      border: c.border, foreground: c.fg, muted: c.muted, dim: c.dim, accent: c.accent, accent_foreground: c.accentInk,
    },
  };
}
