import { test } from "node:test";
import assert from "node:assert/strict";
import { insert, leaves, neighbor, prune, remove, row, slide, toggleZoom, unzoom } from "../mod/tiles.js";

const of = (...terminals) => row("tiles-toko", terminals);
/** Bentuk ringkas: baris [..], kolom {..}, dengan bobot. */
const shape = (n) => (n.content ? `${n.content.terminal}:${n.size.weight}` : `${n.type}${n.size ? `:${n.size.weight}` : ""}(${n.children.map(shape).join(" ")})`);

test("split searah membagi dua bobot pane asal, pane lain tidak bergeser", () => {
  assert.equal(shape(insert(of("t1", "t2"), "t1", "t3", "right")), "row(t1:0.5 t3:0.5 t2:1)");
  assert.equal(shape(insert(of("t1", "t2"), "t2", "t3", "left")), "row(t1:1 t3:0.5 t2:0.5)");
});

test("split beda arah membungkus pane asal; satu-satunya pane mengubah arah wadahnya", () => {
  const nested = insert(of("t1", "t2"), "t2", "t3", "down");
  assert.equal(shape(nested), "row(t1:1 column:1(t2:1 t3:1))");
  assert.equal(shape(insert(nested, "t3", "t4", "up")), "row(t1:1 column:1(t2:1 t4:0.5 t3:0.5))");
  assert.equal(shape(insert(of("t1"), "t1", "t2", "up")), "column(t2:0.5 t1:0.5)");
});

test("pane asal yang sudah hilang diganti pane terakhir; area kosong langsung terisi", () => {
  assert.equal(shape(insert(of("t1", "t2"), "t9", "t3", "right")), "row(t1:1 t2:0.5 t3:0.5)");
  assert.equal(shape(insert(of(), null, "t1", "right")), "row(t1:1)");
});

test("pane yang ditutup memberi ruangnya ke tetangga, wadah berisi satu dibuka", () => {
  const nested = insert(of("t1", "t2"), "t2", "t3", "down");
  assert.equal(shape(remove(nested, "t3")), "row(t1:1 t2:1)");
  assert.equal(shape(remove(nested, "t1")), "row(column:2(t2:1 t3:1))");
  assert.equal(shape(remove(of("t1", "t2", "t3"), "t1")), "row(t2:2 t3:1)");
  assert.deepEqual(leaves(remove(of("t1"), "t1")), []);
});

test("terminal mati dibuang; daftar terminal yang belum terbaca tidak menghapus apa pun", () => {
  const tree = of("t1", "t2", "t3");
  assert.deepEqual(leaves(prune(tree, [{ address: "t1", state: "live" }, { address: "t2", state: "finished" }])), ["t1"]);
  assert.equal(prune(tree, []), tree);
  const live = ["t1", "t2", "t3"].map((address) => ({ address, state: "live" }));
  assert.equal(prune(tree, live), tree);
});

test("pindah ke pane yang benar-benar bersebelahan", () => {
  const grid = insert(insert(of("t1", "t2"), "t1", "t3", "down"), "t2", "t4", "down"); // t1 t2 / t3 t4
  assert.equal(neighbor(grid, "t1", "right"), "t2");
  assert.equal(neighbor(grid, "t3", "right"), "t4");
  assert.equal(neighbor(grid, "t4", "up"), "t2");
  assert.equal(neighbor(grid, "t4", "left"), "t3");
  assert.equal(neighbor(grid, "t1", "left"), null);
  assert.equal(neighbor(grid, "t9", "left"), null);
});

test("besarkan menyembunyikan pane lain, tekan lagi mengembalikan; split dan tutup juga", () => {
  const nested = insert(of("t1", "t2"), "t2", "t3", "down");
  const zoomed = toggleZoom(nested, "t3");
  const hidden = (n) => (n.hidden ? [n.id] : (n.children ?? []).flatMap(hidden));
  assert.deepEqual(hidden(zoomed), ["pane-t1", "pane-t2"]);
  assert.deepEqual(toggleZoom(zoomed, "t3"), nested);
  assert.deepEqual(unzoom(zoomed), nested);
  assert.deepEqual(hidden(insert(zoomed, "t3", "t4", "right")), []);
  assert.deepEqual(hidden(remove(zoomed, "t3")), []);
});

test("animasi hanya menukar ruang dua pane yang bersebelahan", () => {
  const tree = insert(of("t1", "t2"), "t1", "t3", "right");
  const { self, partner, total } = slide(tree, "t3");
  assert.deepEqual([self, partner, total], ["pane-t3", "pane-t1", 1]);
  assert.equal(slide(insert(of("t1", "t2"), "t2", "t3", "left"), "t3", true).partner, "pane-t2");
  assert.equal(slide(of("t1"), "t1"), null);
});
