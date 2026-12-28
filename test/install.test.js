import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { install, mergeKeys, removeKeys, removeOld } from "../scripts/install.mjs";
import { uninstall } from "../scripts/uninstall.mjs";

const KEYS = { global: { "alt-1": "space.select:1" }, terminal: { "ctrl-v": "terminal.paste_image" } };

async function fakeHome(keys) {
  const home = await mkdtemp(join(tmpdir(), "rapier-home-"));
  await mkdir(join(home, "mods/files"), { recursive: true });
  await mkdir(join(home, "layouts"));
  await writeFile(join(home, "mods/files/main.js"), "asli");
  await writeFile(join(home, "layouts/main.json"), "{}");
  await writeFile(join(home, "keys.json"), keys);
  return home;
}

async function fakeSource() {
  const source = await mkdtemp(join(tmpdir(), "rapier-src-"));
  for (const d of ["mod/icons", "layouts", "config"]) await mkdir(join(source, d), { recursive: true });
  await writeFile(join(source, "mod/main.js"), "mod");
  await writeFile(join(source, "mod/icons/a.svg"), "<svg/>");
  await writeFile(join(source, "layouts/reii.json"), "{}");
  await writeFile(join(source, "config/projects.json"), '{"projects":[]}');
  return source;
}

test("menambah bagian Rapier tanpa mengubah tombol lain", () => {
  const after = JSON.parse(mergeKeys(JSON.stringify(KEYS)));
  assert.deepEqual(after.global, KEYS.global);
  assert.deepEqual(after.terminal, KEYS.terminal);
  assert.equal(after["layout:reii"]["alt-c"], "layout.toggle:coordinator");
  assert.equal(after["layout:reii"]["alt-w"], "reii.worker");
  assert.equal(after["layout:reii"]["alt-t"], "reii.theme");
  assert.equal(after["layout:reii"]["alt-1"], "reii.ws1");
  assert.equal(after["layout:reii"]["alt-9"], "reii.ws9");
});

test("tombol Rapier yang sudah diubah user dipertahankan", () => {
  const after = JSON.parse(mergeKeys(JSON.stringify({ "layout:reii": { "alt-c": "app.help" } })));
  assert.equal(after["layout:reii"]["alt-c"], "app.help");
  assert.equal(after["layout:reii"]["alt-w"], "reii.worker");
});

test("removeKeys hanya membuang bagian Rapier", () => {
  assert.deepEqual(JSON.parse(removeKeys(mergeKeys(JSON.stringify(KEYS)))), KEYS);
});

test("keys.json rusak: install gagal dan tidak ada file berubah", async () => {
  const home = await fakeHome("{ rusak");
  await assert.rejects(install({ source: await fakeSource(), home }), /keys\.json/);
  assert.equal(await readFile(join(home, "keys.json"), "utf8"), "{ rusak");
  assert.equal(existsSync(join(home, "mods/reii")), false);
});

test("install lalu uninstall mengembalikan home seperti semula", async () => {
  const home = await fakeHome(JSON.stringify(KEYS));
  const source = await fakeSource();
  const { backup } = await install({ source, home });
  assert.deepEqual(JSON.parse(await readFile(backup, "utf8")), KEYS);
  assert.equal(await readFile(join(home, "mods/reii/icons/a.svg"), "utf8"), "<svg/>");
  assert.equal(resolve(JSON.parse((await readFile(join(home, "mods/reii/paths.js"), "utf8")).match(/ROOT = (".*")/)[1])), resolve(source));
  assert.equal(existsSync(join(source, "state/projects.json")), true);
  assert.equal(JSON.parse(await readFile(join(home, "themes/reii.json"), "utf8")).ansi.length, 16);

  await mkdir(join(home, "layouts/.state"));
  await writeFile(join(home, "layouts/.state/reii.json"), "{}");
  await uninstall({ home });
  assert.deepEqual(JSON.parse(await readFile(join(home, "keys.json"), "utf8")), KEYS);
  assert.deepEqual(await readdir(join(home, "mods")), ["files"]);
  assert.deepEqual(await readdir(join(home, "layouts")), [".state", "main.json"]);
  assert.deepEqual(await readdir(join(home, "layouts/.state")), []);
  assert.deepEqual(await readdir(join(home, "themes")), []);
  assert.equal(await readFile(join(home, "mods/files/main.js"), "utf8"), "asli");
});

test("install ulang mempertahankan project user dan tidak menambah cadangan", async () => {
  const home = await fakeHome(JSON.stringify(KEYS));
  const source = await fakeSource();
  await install({ source, home });
  await writeFile(join(source, "state/projects.json"), "punya user");
  await writeFile(join(home, "themes/reii.json"), "warna user");
  assert.equal((await install({ source, home })).backup, null);
  assert.equal(await readFile(join(source, "state/projects.json"), "utf8"), "punya user");
  assert.equal(await readFile(join(home, "themes/reii.json"), "utf8"), "warna user");
});

test("uninstall mengembalikan keys.json persis seperti sebelum install", async () => {
  const original = '{ "global": {"alt-1":"space.select:1"} }\r\n';
  const home = await fakeHome(original);
  await install({ source: await fakeSource(), home });
  await uninstall({ home });
  assert.equal(await readFile(join(home, "keys.json"), "utf8"), original);
});

test("uninstall mencadangkan tombol yang diubah user", async () => {
  const home = await fakeHome(JSON.stringify(KEYS));
  await install({ source: await fakeSource(), home });
  const edited = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  edited["layout:reii"]["ctrl-x"] = "app.help";
  edited.global["alt-2"] = "space.select:2";
  await writeFile(join(home, "keys.json"), JSON.stringify(edited));
  const { backup } = await uninstall({ home });
  assert.deepEqual(JSON.parse(await readFile(backup, "utf8")), edited);
  assert.equal(JSON.parse(await readFile(join(home, "keys.json"), "utf8")).global["alt-2"], "space.select:2");
});

test("pindah dari nama lama: tombol user ikut, file lama hilang, lepasnya tetap persis semula", async () => {
  const original = '{ "global": {"alt-1":"space.select:1"} }\n';
  const home = await fakeHome(original);
  await writeFile(join(home, "keys.json.rapier-backup-1"), original);
  await writeFile(join(home, "keys.json"), JSON.stringify({ ...JSON.parse(original), "layout:rapier": { "alt-w": "rapier.worker", "alt-q": "rapier.refresh", "alt-h": "app.help" } }));
  await mkdir(join(home, "mods/rapier"));
  await mkdir(join(home, "themes"));
  for (const f of ["layouts/rapier.json", "themes/rapier.json"]) await writeFile(join(home, f), "{}");
  await install({ source: await fakeSource(), home });
  await removeOld(home);
  const keys = JSON.parse(await readFile(join(home, "keys.json"), "utf8"));
  assert.equal(keys["layout:rapier"], undefined);
  assert.deepEqual([keys["layout:reii"]["alt-w"], keys["layout:reii"]["alt-q"], keys["layout:reii"]["alt-h"]], ["reii.worker", "reii.refresh", "app.help"]);
  assert.deepEqual(await readdir(join(home, "mods")), ["files", "reii"]);
  assert.deepEqual((await readdir(join(home, "layouts"))).sort(), ["main.json", "reii.json"]);
  assert.deepEqual(await readdir(join(home, "themes")), ["reii.json"]);
});
