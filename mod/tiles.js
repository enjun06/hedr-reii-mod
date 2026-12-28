/** Susunan pane terminal satu project, sebagai node layout Herdr. Semua fungsi mengembalikan pohon baru. */
const AXIS = { right: "row", left: "row", down: "column", up: "column" };
const GAP = 8;

const weight = (node) => node.size?.weight ?? 1;
const sized = (node, w) => ({ ...node, size: { weight: w } });
const isLeaf = (node, terminal) => node.content?.terminal === terminal;

const leaf = (terminal, w = 1) => ({
  id: `pane-${terminal}`, type: "block", size: { weight: w }, content: { terminal }, background: "background",
  border: { width: 1, color: "border" }, focus: { border: { width: 1, color: "accent" } },
});

export const row = (id, terminals) => ({ id, type: "row", gap: GAP, resizable: false, children: terminals.map((t) => leaf(t)) });

export const leaves = (node) => (node.content ? [node.content.terminal] : node.children.flatMap(leaves));

export function unzoom(node) {
  const { hidden, ...rest } = node;
  return rest.children ? { ...rest, children: rest.children.map(unzoom) } : rest;
}

/** Pane baru mengambil separuh ruang pane `at`, di sisi `dir`. */
export function insert(root, at, terminal, dir) {
  const all = leaves(root);
  if (!all.length) return { ...root, children: [leaf(terminal)] };
  const target = all.includes(at) ? at : all.at(-1);
  const pair = (node, w) => (dir === "left" || dir === "up" ? [leaf(terminal, w), sized(node, w)] : [sized(node, w), leaf(terminal, w)]);
  const visit = (node) => {
    if (node.content) return node;
    const i = node.children.findIndex((child) => isLeaf(child, target));
    if (i < 0) return { ...node, children: node.children.map(visit) };
    const child = node.children[i];
    const same = node.type === AXIS[dir] || node.children.length === 1;
    const next = same ? pair(child, weight(child) / 2)
      : [{ id: `split-${terminal}`, type: AXIS[dir], gap: GAP, resizable: false, size: { weight: weight(child) }, children: pair(child, 1) }];
    return { ...node, type: same ? AXIS[dir] : node.type, children: node.children.toSpliced(i, 1, ...next) };
  };
  return visit(unzoom(root));
}

/** Ruangnya diambil pane sebelumnya, atau sesudahnya kalau dia yang pertama. */
export function remove(root, terminal) {
  const visit = (node) => {
    if (node.content) return node;
    const i = node.children.findIndex((child) => isLeaf(child, terminal));
    if (i < 0) return { ...node, children: node.children.map((child) => {
      const next = visit(child);
      return next.children?.length === 1 ? sized(next.children[0], weight(next)) : next;
    }) };
    const heir = i > 0 ? i - 1 : 1;
    const freed = weight(node.children[i]);
    return { ...node, children: node.children.map((child, at) => (at === heir ? sized(child, weight(child) + freed) : child)).toSpliced(i, 1) };
  };
  return visit(unzoom(root));
}

/** Daftar kosong berarti Herdr belum selesai membaca terminal, bukan semuanya mati. */
export function prune(root, terminals) {
  if (!terminals.length) return root;
  const live = new Set(terminals.filter((t) => t.state === "live").map((t) => t.address));
  return leaves(root).filter((t) => !live.has(t)).reduce(remove, root);
}

function rects(node, x = 0, y = 0, w = 1, h = 1) {
  if (node.content) return [{ terminal: node.content.terminal, x, y, w, h }];
  const total = node.children.reduce((sum, child) => sum + weight(child), 0);
  let at = 0;
  return node.children.flatMap((child) => {
    const share = weight(child) / total;
    const box = node.type === "row" ? rects(child, x + at * w, y, share * w, h) : rects(child, x, y + at * h, w, share * h);
    at += share;
    return box;
  });
}

/** Pane di sisi `dir` yang paling panjang bersentuhan, atau null di tepi. */
export function neighbor(root, terminal, dir) {
  const all = rects(root);
  const me = all.find((r) => r.terminal === terminal);
  if (!me) return null;
  const flat = AXIS[dir] === "row";
  const overlap = (r) => (flat ? Math.min(me.y + me.h, r.y + r.h) - Math.max(me.y, r.y) : Math.min(me.x + me.w, r.x + r.w) - Math.max(me.x, r.x));
  const gap = { right: (r) => r.x - me.x - me.w, left: (r) => me.x - r.x - r.w, down: (r) => r.y - me.y - me.h, up: (r) => me.y - r.y - r.h }[dir];
  return all.filter((r) => Math.abs(gap(r)) < 1e-6 && overlap(r) > 1e-6).sort((a, b) => overlap(b) - overlap(a))[0]?.terminal ?? null;
}

const anyHidden = (node) => !!node.hidden || (node.children ?? []).some(anyHidden);

export function toggleZoom(root, terminal) {
  if (anyHidden(root)) return unzoom(root);
  const visit = (node) => (node.content ? node : { ...node, children: node.children.map((child) => (leaves(child).includes(terminal) ? visit(child) : { ...child, hidden: true })) });
  return visit(root);
}

/** Dua node yang bertukar ruang saat pane masuk atau keluar. `before`: pane baru ada di kiri atau atas asalnya. */
export function slide(node, terminal, before = false) {
  if (node.content) return null;
  const i = node.children.findIndex((child) => isLeaf(child, terminal));
  if (i < 0) return node.children.map((child) => slide(child, terminal, before)).find(Boolean) ?? null;
  const partner = (before ? node.children[i + 1] : node.children[i - 1]) ?? node.children[i + 1];
  return partner ? { self: node.children[i].id, partner: partner.id, total: weight(node.children[i]) + weight(partner), size: weight(node.children[i]) } : null;
}
