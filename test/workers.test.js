import { test } from "node:test";
import assert from "node:assert/strict";
import { needsYou } from "../mod/view-model.js";
import { workerRows } from "../mod/workers.js";

const projects = [{ id: "toko", name: "TOKO", color: "#6db6f2", repos: [] }];
const worker = (address, status, over = {}) => ({ address, status, state: "live", labels: { "reii.worker": "1", "reii.task": `TOKO-M-${address}`, "reii.project": "toko", "reii.repo": "toko-api", "reii.started": "1000" }, ...over });

test("yang butuh jawaban paling atas; yang selesai, terminal biasa, dan yang mati tidak ikut", () => {
  const rows = workerRows([worker("t1", "idle"), worker("t2", "working"), worker("t3", undefined), worker("t4", "blocked"), worker("t5", "done"),
    worker("t6", "working", { state: "finished" }), { address: "t7", status: "working", state: "live" }, { address: "t8", state: "live", labels: { where: "x" } }], projects, 721_000);
  assert.deepEqual(rows.map((w) => [w.address, w.state]), [["t4", "butuh"], ["t2", "kerja"], ["t3", "mulai"]]);
  assert.deepEqual(rows[0], { address: "t4", task: "TOKO-M-t4", repo: "toko-api", project: "TOKO", color: "#6db6f2", state: "butuh", seconds: 720 });
});

test("project yang sudah dihapus dan label yang kurang tetap tampil", () => {
  const [row] = workerRows([worker("t1", "working", { labels: { "reii.worker": "1", "reii.project": "lama" } })], projects, 1000);
  assert.deepEqual([row.project, row.task, row.color, row.seconds], ["lama", "-", null, null]);
});

test("worker yang sudah punya pane tidak muncul dua kali di Butuh lu", () => {
  const workers = workerRows([worker("t1", "blocked"), worker("t2", "blocked"), worker("t3", "working")], projects, 0);
  const items = needsYou({ prs: {}, projects: [], workers, agents: [{ address: "t1", status: "blocked", title: "Kerja" }] });
  assert.deepEqual(items.map((i) => [i.ref, i.action]), [["t1", "focus"], ["t2", "peek"]]);
});
