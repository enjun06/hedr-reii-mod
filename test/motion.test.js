import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Modul Herdr hanya ada di dalam aplikasinya; elemen tiruan mencatat semua panggilan, termasuk milik anaknya.
const STUB = `
const calls = [];
const element = () => new Proxy({}, { get: (_t, name) => (...args) => {
  calls.push([name, ...args]);
  if (name === "when" && args[0]) args[1](element());
  return element();
} });
const make = (name) => (...args) => { calls.push([name, ...args]); return element(); };
export const div = make("div"), image = make("image"), svg = make("svg"), h_flex = make("div"), v_flex = make("div");
export const Background = {}, PathBuilder = {};
export const shared = (key) => (key === "reii.look" ? globalThis.savedLook : undefined);
export const appHome = () => "", checking = () => true, setShared = () => {};
export const take = () => calls.splice(0);
`;
const url = `data:text/javascript,${encodeURIComponent(STUB)}`;
registerHooks({ resolve: (name, context, next) => (["gpui-kit", "gpui-base", "herdr"].includes(name) ? { url, shortCircuit: true } : next(name, context)) });

const { div, take } = await import(url);
const { syncLook } = await import("../mod/look.js");
const { glide, spinner } = await import("../mod/ui.js");
const { avatar } = await import("../mod/avatar.js");

function calls(motion, draw) {
  globalThis.savedLook = { motion };
  syncLook();
  take();
  draw();
  return take();
}
const has = (list, name) => list.some(([n]) => n === name);
const files = (list, end) => list.filter(([n, file]) => n === "image" && file.endsWith(end)).length;

test("setting avatar & spinner tidak mematikan transisi", () => {
  for (const motion of [true, false]) assert.ok(has(calls(motion, () => glide(div(), "left")), "spring"));
});

test("spinner 4 langkah per detik saat nyala, ikon diam saat mati", () => {
  const on = calls(true, () => spinner());
  const [, steps, ms] = on.find(([n]) => n === "frames");
  assert.deepEqual([steps.length, ms, has(on, "spin")], [4, 250, false]);
  const off = calls(false, () => spinner());
  assert.deepEqual([has(off, "svg"), has(off, "frames"), has(off, "spin")], [true, false, false]);
});

test("avatar hanya memakai gerak berulang selama bergerak dan setting nyala", () => {
  for (const mood of ["idle", "working", "done", "blocked"]) {
    const repeats = (motion, moving) => { const list = calls(motion, () => avatar(mood, moving)); return files(list, ".webp") > 0 || has(list, "loop"); };
    assert.deepEqual([repeats(true, true), repeats(true, false), repeats(false, true)], [true, false, false], mood);
    assert.equal(files(calls(true, () => avatar(mood, false)), ".png"), 3);
  }
});
