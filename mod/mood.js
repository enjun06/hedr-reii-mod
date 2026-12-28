/** Lama avatar merayakan pekerjaan yang selesai, sebelum kembali santai. */
export const CHEER = 5000;

/**
 * Suasana avatar dari status agent. Herdr langsung melapor "idle" kalau panenya sedang dilihat, jadi "selesai"
 * dibaca dari perpindahan working ke idle atau done, bukan dari status "done" saja.
 * `last` adalah hasil panggilan sebelumnya: { address, status, cheer }; `cheer` = kapan mulai merayakan.
 */
export function nextMood(last, address, status, now) {
  const calm = status === "idle" || status === "done";
  const same = last?.address === address;
  const cheer = !calm || !same ? null : last.status === "working" ? now : last.cheer !== null && now - last.cheer < CHEER ? last.cheer : null;
  return { address, status, cheer, mood: cheer !== null ? "done" : calm || !status ? "idle" : status };
}
