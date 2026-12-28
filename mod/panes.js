import { agents, appHome, exec, focused, readTextFile, run, setShared, shared, terminals } from "herdr";
import { look } from "./look.js";
import { projectShells, runningProgram } from "./shells.js";
import { newShell } from "./store.js";
import { insert, leaves, neighbor, prune, remove, row, slide, toggleZoom, unzoom } from "./tiles.js";

const PREFIX = "term-";
const SLIDE_MS = 220;
const SLIVER = 0.04; // bagian ruang saat pane baru mulai masuk atau hampir hilang
const last = {}; // pane yang terakhir dipakai per project

const born = {}; // kapan pane baru dibuat

/** Terminal yang baru dibuat belum langsung ada di `terminals()`; tanpa ini panenya dikira sudah mati. */
const known = () => {
  const all = terminals();
  for (const t of all) delete born[t.address];
  const fresh = Object.keys(born).filter((t) => Date.now() - born[t] < 5000);
  return all.length ? [...all, ...fresh.map((address) => ({ address, state: "live" }))] : all;
};

/** Terminal baru untuk project ini. */
async function spawn(project) {
  const result = await newShell(project);
  if (result.terminal) born[result.terminal] = Date.now();
  return result;
}

const wait = (cx, ms) => new Promise((done) => cx.timer.after(ms, done));
const find = (node, id) => (node.id === id ? node : (node.children ?? []).map((child) => find(child, id)).find(Boolean));

// Herdr hanya meneruskan data sampai 16 tingkat ke mod, jadi susunannya disimpan sebagai teks dan `layout()` tidak dipakai.
const saved = () => JSON.parse(shared("reii.panes") ?? '{"shown":null,"trees":{}}');
const treeOf = (project) => saved().trees[project] ?? null;

/** Project yang area terminalnya sedang tampil, atau null. */
export const shownProject = () => saved().shown;

/** Terminal yang memegang keyboard di area split, atau null. */
export function focusedPane() {
  const { shown, trees } = saved();
  const terminal = focused()?.terminal;
  return shown && leaves(trees[shown]).includes(terminal) ? terminal : null;
}

export function focusReii() {
  const terminal = focused()?.agent ?? agents()[0]?.address;
  if (terminal) run("agent.focus", { terminal });
}

/** Layout di disk, ditambah lebar dan buka-tutup panel yang diubah user lewat klik. */
async function baseLayout() {
  const read = async (path) => JSON.parse((await readTextFile(`${appHome()}/layouts/${path}`)) ?? "{}");
  const [root, clicks] = await Promise.all([read("reii.json"), read(".state/reii.json")]);
  const merge = (node) => ({ ...node, ...clicks.nodes?.[node.id], ...(node.children ? { children: node.children.map(merge) } : {}) });
  return merge(root);
}

const area = ([project, tree]) => ({ id: PREFIX + project, type: "column", gap: 8, children: [
  { id: `kepala-${project}`, type: "block", size: { px: 36 }, content: { mod: "reii", props: { view: "shell", project } } }, tree] });

/** Pohon tanpa pane berarti area project itu dibuang. */
async function save(changes, show) {
  const state = saved();
  const trees = Object.fromEntries(Object.entries({ ...state.trees, ...changes }).filter(([, tree]) => leaves(tree).length));
  const wanted = show ?? state.shown;
  const shown = trees[wanted] ? wanted : null;
  const root = await baseLayout();
  const right = find(root, "right");
  right.children = [right.children.find((n) => n.id === "overview"), ...Object.entries(trees).map(area)];
  right.active = shown ? PREFIX + shown : "overview";
  try {
    run("layout.set", { layout: root });
  } catch { // terlalu dalam untuk argumen mod; lewat CLI tidak dibatasi
    const { code, stdout, stderr } = await exec("herdr-app", ["do", "layout.set", JSON.stringify({ layout: root })], { timeout: 5000 });
    if (code !== 0) throw new Error((stdout + stderr).trim().slice(0, 300));
  }
  setShared("reii.panes", JSON.stringify({ shown, trees }));
}

/** Memasang lagi susunan terakhir, misalnya setelah layout ditimpa installer. */
export function restorePanes() {
  // Mod yang dimuat ulang meninggalkan perintah yang tidak akan pernah selesai; antrean lama jangan ditunggu.
  queue = Promise.resolve();
  busy = 0;
  if (Object.keys(saved().trees).length) enqueue(() => save({}));
}

/** Animasi dan mengetik di terminal berjalan bersamaan, jadi ukurannya digeser sedikit demi sedikit, bukan digambar ulang. */
async function animate(cx, pair, from, to) {
  const start = Date.now();
  for (let k = 0; k < 1;) {
    await wait(cx, 12);
    k = Math.min(1, (Date.now() - start) / SLIDE_MS);
    const share = from + (to - from) * (1 - (1 - k) ** 4);
    run("layout.resize", { id: pair.self, weight: pair.total * share });
    run("layout.resize", { id: pair.partner, weight: pair.total * (1 - share) });
  }
}

const withWeights = (node, weights) => ({ ...node, ...(weights[node.id] ? { size: { weight: weights[node.id] } } : {}),
  ...(node.children ? { children: node.children.map((child) => withWeights(child, weights)) } : {}) });

const focusPane = (project, terminal) => { last[project] = terminal; run("pane.focus", { terminal }); };

export function showOverview() {
  const state = saved();
  if (!state.shown) return;
  run("layout.select", { stack: "right", child: "overview" });
  setShared("reii.panes", JSON.stringify({ ...state, shown: null }));
  run("reii.focus");
}

/** Bobot akhir setelah animasi; layarnya sudah benar, jadi layout tidak dipasang ulang. */
const remember = (project, tree) => { const state = saved(); setShared("reii.panes", JSON.stringify({ ...state, trees: { ...state.trees, [project]: tree } })); };

async function open(cx, project) {
  let list = projectShells(terminals(), project.id);
  if (!list.length) {
    const { terminal, error } = await spawn(project);
    if (error) return { error };
    list = [terminal];
  }
  const old = treeOf(project.id);
  let tree = old ? prune(old, known()) : row(`susunan-${project.id}`, list);
  for (const terminal of list) if (!leaves(tree).includes(terminal)) tree = insert(tree, null, terminal, "right");
  await save({ [project.id]: tree }, project.id);
  await wait(cx, 30);
  focusPane(project.id, leaves(tree).includes(last[project.id]) ? last[project.id] : leaves(tree)[0]);
  return {};
}

async function split(cx, project, dir) {
  if (shownProject() !== project.id) return open(cx, project);
  const at = focusedPane() ?? last[project.id];
  const { terminal, error } = await spawn(project);
  if (error) return { error };
  const tree = insert(treeOf(project.id) ?? row(`susunan-${project.id}`, []), at, terminal, dir);
  const pair = look().motion ? slide(tree, terminal, dir === "left" || dir === "up") : null;
  await save({ [project.id]: pair ? withWeights(tree, { [pair.self]: pair.total * SLIVER, [pair.partner]: pair.total * (1 - SLIVER) }) : tree });
  await wait(cx, 16);
  focusPane(project.id, terminal);
  if (pair) {
    await animate(cx, pair, SLIVER, pair.size / pair.total);
    remember(project.id, tree);
  }
  return {};
}

async function close(cx, terminal) {
  const project = shownProject();
  const tree = unzoom(treeOf(project));
  const pair = look().motion ? slide(tree, terminal) : null;
  if (pair) {
    if (JSON.stringify(tree) !== JSON.stringify(treeOf(project))) { await save({ [project]: tree }); await wait(cx, 16); }
    await animate(cx, pair, pair.size / pair.total, SLIVER);
  }
  const heir = pair && leaves(find(tree, pair.partner)).at(-1);
  const rest = remove(treeOf(project), terminal);
  await save({ [project]: rest });
  await wait(cx, 16);
  if (leaves(rest).length) focusPane(project, heir ?? leaves(rest)[0]);
  else run("reii.focus");
  run("terminal.kill", { terminal });
  await wait(cx, 16); // fokus baru terbaca setelah layar digambar
}

/** Tekanan pertama hanya bertanya kalau ada program yang ikut mati. Pane dipilih saat gilirannya, supaya tekanan cepat menutup pane berikutnya. */
export const askClose = (cx) => enqueue(async () => {
  const terminal = focusedPane();
  if (!terminal) return;
  const program = runningProgram(terminals().find((t) => t.address === terminal));
  if (program && shared("reii.closeAsk")?.terminal !== terminal) {
    setShared("reii.closeAsk", { terminal, program });
    cx.timer.after(4000, () => { if (shared("reii.closeAsk")?.terminal === terminal) setShared("reii.closeAsk", null); });
    return;
  }
  setShared("reii.closeAsk", null);
  await close(cx, terminal);
});

export function zoomPane(cx) {
  const terminal = focusedPane();
  if (terminal) return enqueue(() => save({ [shownProject()]: toggleZoom(treeOf(shownProject()), terminal) }));
}

/** `false` kalau area split tidak tampil, supaya layar lain memakai tombolnya. */
export function movePane(cx, dir) {
  const project = shownProject();
  if (!project) return false;
  const tree = treeOf(project);
  const at = focusedPane();
  if (!at) { if (dir === "right") focusPane(project, leaves(tree).includes(last[project]) ? last[project] : leaves(tree)[0]); return true; }
  last[project] = at;
  const next = neighbor(tree, at, dir);
  if (next) {
    if (JSON.stringify(unzoom(tree)) === JSON.stringify(tree)) focusPane(project, next);
    else enqueue(async () => { await save({ [project]: unzoom(tree) }); await wait(cx, 16); focusPane(project, next); });
  } else if (dir === "left") focusReii();
  return true;
}

// Perintah berurutan: tombol yang ditekan cepat tidak boleh mengubah pohon yang sama bersamaan.
let queue = Promise.resolve();
let busy = 0;
function enqueue(job) {
  busy += 1;
  const result = queue.then(job).catch((e) => { console.log("reii panes:", e.stack ?? e); return { error: String(e.message ?? e) }; });
  queue = result.finally(() => { busy = Math.max(0, busy - 1); });
  return result;
}

export const openPanes = (cx, project) => enqueue(() => open(cx, project));
export const splitPane = (cx, project, dir) => enqueue(() => split(cx, project, dir));

let typing = null; // pane terakhir yang memegang keyboard, dan kapan ditinggalkan

/** Pane yang shell-nya keluar sendiri (`exit`) dibuang dari susunan. */
export function tidyPanes(cx) {
  const now = focusedPane();
  if (now) typing = { terminal: now, left: null };
  else if (typing) typing.left ??= Date.now();
  if (busy) return;
  const { shown: project, trees } = saved();
  const all = known();
  const changed = Object.fromEntries(Object.entries(trees).map(([id, tree]) => [id, prune(tree, all)]).filter(([id, tree]) => tree !== trees[id]));
  if (!Object.keys(changed).length) return;
  // Begitu shell keluar, Herdr langsung memindahkan keyboard ke reii. Kembalikan hanya kalau tadi memang mengetik di pane itu.
  const lost = changed[project] && typing && !leaves(changed[project]).includes(typing.terminal) && Date.now() - (typing.left ?? Date.now()) < 1500;
  enqueue(async () => {
    await save(changed);
    await wait(cx, 16);
    if (!lost) return;
    if (leaves(changed[project]).length) focusPane(project, leaves(changed[project]).at(-1));
    else run("reii.focus");
  });
}
