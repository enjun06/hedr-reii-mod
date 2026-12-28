import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUsage } from "../mod/quota.js";

test("sisa kuota sesi, mingguan, dan per model", () => {
  const text = "You are currently using your subscription\n\nCurrent session: 10% used · 1h 51m of 5h · resets Jan 15, 6:30pm (Asia/Bangkok)\nCurrent week (all models): 14% used · day 5 of 7 · resets Jan 17, 7pm (Asia/Bangkok)\nCurrent week (Fable): 1% used · resets Jan 17, 7pm (Asia/Bangkok)\n  72%  Check which models";
  assert.deepEqual(parseUsage(text), {
    session: { left: 90, resets: "Jan 15, 6:30pm" }, week: { left: 86, resets: "Jan 17, 7pm" }, models: [{ name: "Fable", left: 99, resets: "Jan 17, 7pm" }],
  });
});

test("format tidak dikenal jadi null, bukan angka salah", () => {
  assert.equal(parseUsage("API usage billing"), null);
  assert.equal(parseUsage(""), null);
  assert.equal(parseUsage("Current session: 10% used").week, null);
});

test("lebih dari 100% dianggap habis", () => assert.equal(parseUsage("Current session: 104% used · resets x").session.left, 0));
