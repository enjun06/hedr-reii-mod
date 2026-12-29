/** Lama avatar merayakan pekerjaan yang selesai, sebelum kembali santai. */
export const CHEER = 5000;
/** Lama avatar bergerak setelah suasananya berubah, sebelum diam. */
export const MOVE = 2500;

/**
 * Suasana avatar dari status agent. Herdr langsung melapor "idle" kalau panenya sedang dilihat, jadi "selesai"
 * dibaca dari perpindahan working ke idle atau done, bukan dari status "done" saja.
 * `last` adalah hasil panggilan sebelumnya: { address, status, cheer, mood, since }; `cheer` = kapan mulai merayakan,
 * `since` = kapan suasananya berubah, null kalau belum pernah berubah sejak panel dibuka.
 */
export function nextMood(last, address, status, now) {
  const calm = status === "idle" || status === "done";
  const same = last?.address === address;
  const cheer = !calm || !same ? null : last.status === "working" ? now : last.cheer !== null && now - last.cheer < CHEER ? last.cheer : null;
  const mood = cheer !== null ? "done" : calm || !status ? "idle" : status;
  return { address, status, cheer, mood, since: last && last.mood !== mood ? now : last?.since ?? null };
}

export const moving = ({ since }, now) => since !== null && now - since < MOVE;
