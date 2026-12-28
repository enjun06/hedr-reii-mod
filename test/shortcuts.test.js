import { test } from "node:test";
import assert from "node:assert/strict";
import { SHORTCUTS, footKeys } from "../mod/shortcuts.js";
import { KEYS } from "../scripts/install.mjs";

test("baris bawah paling banyak 4 tombol di semua area", () => {
  for (const area of ["reii", "home", "project", "terminal"]) {
    const keys = footKeys(area, 5);
    assert.ok(keys.length >= 3 && keys.length <= 4, area);
  }
  assert.deepEqual(footKeys("terminal", 5).map(([key]) => key), ["Alt+\\", "Alt+Q", "Alt+Z", "Alt+panah"]);
  assert.ok(footKeys("home", 3).some(([key]) => key === "Alt+1-3"));
});

test("tombol pane yang ditampilkan benar-benar terpasang", () => {
  assert.equal(KEYS["alt-\\"], "reii.splitRight");
  assert.equal(KEYS["alt--"], "reii.splitDown");
  assert.equal(KEYS["alt-shift-\\"], "reii.splitLeft");
  assert.equal(KEYS["alt-shift--"], "reii.splitUp");
  assert.equal(KEYS["alt-q"], "reii.closePane");
  assert.equal(KEYS["alt-z"], "reii.zoomPane");
  assert.equal(KEYS["ctrl-?"], "reii.help");
  const shown = SHORTCUTS.flatMap((group) => group.keys.map(([key]) => key));
  assert.equal(new Set(SHORTCUTS.map((g) => g.title)).size, SHORTCUTS.length);
  for (const key of ["Alt+\\", "Alt+Q", "Alt+Z", "Alt+panah"]) assert.ok(shown.includes(key), key);
});
