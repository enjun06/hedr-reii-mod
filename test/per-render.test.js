import { test } from "node:test";
import assert from "node:assert/strict";
import { byObject, perRender } from "../mod/per-render.js";

test("satu key dibaca sekali per render, lalu dibaca ulang di render berikutnya", () => {
  let reads = 0;
  const { read, start } = perRender((key) => { reads += 1; return key === "kosong" ? undefined : `${key}${reads}`; });
  assert.deepEqual([read("a"), read("a"), read("kosong"), read("kosong")], ["a1", "a1", undefined, undefined]);
  assert.equal(reads, 2);
  start();
  assert.equal(read("a"), "a3");
});

test("key besar dipertahankan antar-render sampai versinya berubah", () => {
  const store = { besar: "lama", "besar.v": 1 };
  let reads = 0;
  const { read, start } = perRender((key) => { if (key === "besar") reads += 1; return store[key]; }, ["besar"]);
  read("besar"); start(); read("besar");
  assert.equal(reads, 1);
  // Nilai ditulis lebih dulu, versinya menyusul.
  store.besar = "baru"; start(); assert.equal(read("besar"), "lama");
  store["besar.v"] = 2; start(); assert.equal(read("besar"), "baru");
});

test("key besar tanpa versi dibaca ulang tiap render", () => {
  let n = 0;
  const { read, start } = perRender((key) => (key === "besar" ? ++n : undefined), ["besar"]);
  read("besar"); start();
  assert.equal(read("besar"), 2);
});

test("byObject menghitung sekali per objek dan tetap jalan tanpa objek", () => {
  let n = 0;
  const f = byObject((list, extra) => { n += 1; return `${list?.length ?? "-"}${extra}`; });
  const a = [1];
  assert.deepEqual([f(a, "x"), f(a, "x"), f([1, 2], "x"), f(undefined, "x"), f(undefined, "x")], ["1x", "1x", "2x", "-x", "-x"]);
  assert.equal(n, 4);
});
