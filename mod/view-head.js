import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, focused, home, panes, terminals } from "herdr";
import { avatar, toneOf } from "./avatar.js";
import { hours } from "./explorer.js";
import { palette } from "./look.js";
import { CHEER, nextMood } from "./mood.js";
import { MONO } from "./ui.js";

const SAY = { working: "lagi kerja", blocked: "butuh lu", done: "selesai!", idle: "siap" };

/** Kepala panel reii: avatar, status, dan folder agent yang sedang tampil. */
export class HeadView {
  render(cx) {
    const c = palette();
    const address = focused()?.agent;
    // `agents()` hanya berisi agent yang punya pane; coordinator yang dijalankan tombol Kerjain ada di `terminals()`.
    const agent = agents().find((a) => a.address === address) ?? terminals().find((t) => t.address === address && t.status) ?? agents().find((a) => a.focused);
    const before = this.last?.cheer ?? null;
    this.last = nextMood(this.last, agent?.address, agent?.status, Date.now());
    const { mood, cheer } = this.last;
    if (cheer !== null && cheer !== before) cx.timer.after(CHEER + 20, (cx) => cx.notify());
    const cwd = (panes().find((p) => p.terminal === agent?.address)?.cwd ?? terminals().find((t) => t.address === agent?.address)?.cwd ?? "").replaceAll("\\", "/");
    const base = home().replaceAll("\\", "/");
    const since = agent?.status === "working" && agent.since ? ` ${hours((Date.now() - agent.since) / 1000)}` : "";
    return h_flex().size_full().min_w(0).px(10).gap(10).items_center().bg(c.surface).border_b(1).border_color(c.border).font_family(MONO).text_size(12)
      .child(avatar(mood))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(8).items_center().child(div().text_size(15).font_semibold().text_color(c.fg).child("reii"))
          .child(div().min_w(0).truncate().text_color(c[toneOf(mood)]).child(agent ? SAY[mood] + since : "belum jalan")))
        .child(div().min_w(0).truncate().text_size(11).text_color(c.dim).child(cwd.startsWith(base) ? `~${cwd.slice(base.length)}` : cwd)));
  }
}
