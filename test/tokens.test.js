import { test } from "node:test";
import assert from "node:assert/strict";
import { readUsage, summarize } from "../mod/tokens.js";

const DAY = new Date(2026, 0, 15).getTime();
const NEXT = new Date(2026, 0, 16).getTime();
const M = 1_000_000;

function row({ id = "m1", at = DAY, model = "palsu", cwd = "D:/K/satu", ...usage } = {}) {
  return JSON.stringify({
    type: "assistant", timestamp: new Date(at).toISOString(), cwd, requestId: `r-${id}`,
    message: { id, model, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...usage } },
  });
}
const read = (...lines) => readUsage(lines, DAY, NEXT);
const PRICES = { perMillion: { palsu: { input: 1, output: 2, cacheRead: 3, cacheWrite5m: 4, cacheWrite1h: 5 } } };
const P = [{ id: "satu", name: "Satu", repos: [{ name: "satu", path: "D:/K/satu", base: "main" }] }];

test("pesan yang tertulis dua kali dihitung sekali, nilai terakhir dipakai", () => {
  const usages = read(row({ output_tokens: 5 }), row({ output_tokens: 40 }));
  assert.deepEqual(usages.map((u) => u.output), [40]);
});

test("baris rusak dan setengah tertulis dilewati", () => {
  const usages = read("", "null", '{"usage":', '{"usage":1}', row({ output_tokens: 7 }), row({ id: "m2", output_tokens: 9 }).slice(0, -20));
  assert.deepEqual(usages.map((u) => u.output), [7]);
});

test("hanya hari ini waktu lokal", () => {
  const usages = read(...[DAY - 1000, DAY, NEXT - 1, NEXT].map((at, i) => row({ id: `m${i}`, at, output_tokens: i + 1 })));
  assert.deepEqual(usages.map((u) => u.output), [2, 3]);
});

test("cache 5 menit dan 1 jam dihargai terpisah", () => {
  const s = summarize(read(row({
    input_tokens: M, output_tokens: M, cache_read_input_tokens: M, cache_creation_input_tokens: 2 * M,
    cache_creation: { ephemeral_5m_input_tokens: M, ephemeral_1h_input_tokens: M },
  })), P, PRICES);
  assert.equal(s.total, 5 * M);
  assert.equal(s.cost, 15);
});

test("tanpa rincian, cache write dianggap 5 menit", () => {
  assert.equal(summarize(read(row({ cache_creation_input_tokens: M })), P, PRICES).cost, 4);
});

test("prompt panjang memakai harga di atas batas", () => {
  const prices = { perMillion: { palsu: { ...PRICES.perMillion.palsu, over: { tokens: 100, input: 10, output: 20, cacheRead: 30, cacheWrite5m: 40, cacheWrite1h: 50 } } } };
  const cost = (usage) => summarize(read(row(usage)), P, prices).cost;
  assert.equal(cost({ input_tokens: 100 }), 100 / M);
  assert.equal(cost({ input_tokens: 60, cache_read_input_tokens: 41 }), (600 + 1230) / M);
});

test("fast mode dikali pengalinya, tanpa pengali dianggap belum ada harga", () => {
  const usage = read(row({ output_tokens: M, speed: "fast" }));
  assert.equal(summarize(usage, P, { perMillion: { palsu: { ...PRICES.perMillion.palsu, fast: 2 } } }).cost, 4);
  assert.deepEqual(summarize(usage, P, PRICES).unpriced, ["palsu (fast)"]);
});

test("model tanpa harga: token ikut, cost null, namanya di unpriced", () => {
  const s = summarize(read(row({ output_tokens: 10 }), row({ id: "m2", model: "baru", output_tokens: 5, cwd: "D:/K/lain" })), P, PRICES);
  assert.equal(s.total, 15);
  assert.equal(s.cost, null);
  assert.deepEqual(s.unpriced, ["baru"]);
  assert.deepEqual(s.byProject.map((p) => [p.id, p.tokens, p.cost]), [["satu", 10, 20 / M], ["other", 5, null]]);
});

test("folder di luar project masuk Lainnya, sesi di folder induk masuk reii", () => {
  const at = (id, cwd) => row({ id, cwd, output_tokens: 1 });
  const s = summarize(read(at("a", "D:\\K"), at("b", "d:/k/coordinator/test"), at("c", "D:/K/lain"), at("d", "D:/K/satu/src")), P, PRICES, "D:/K");
  assert.deepEqual(Object.fromEntries(s.byProject.map((p) => [p.name, p.tokens])), { reii: 2, Lainnya: 1, Satu: 1 });
});
