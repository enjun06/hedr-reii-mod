import { div } from "gpui-kit";
import { InputState, VirtualListScrollHandle, h_flex, v_flex } from "gpui-base";
import { readShared } from "./look.js";
import { agents, nextCommand, run, setShared, settings, terminals } from "herdr";
import { hours, tagteamNeeds } from "./explorer.js";
import { focusReii, openPanes } from "./panes.js";
import { askCoordinator, loadTicket, projectState, refreshAll, refreshChanges, stopServer } from "./store.js";
import { MONO, badge, button, drift, glide, icon, palette, spinner, tile } from "./ui.js";
import { projectPage, projectTabs, slotOf } from "./view-explorer.js";
import { homePage } from "./view-home.js";
import { activeProjects, ago, needsYou } from "./view-model.js";
import { workerRows } from "./workers.js";

const GAP = 10;
const WORKER_HEIGHT = 220;
const WORKER_STATE = { butuh: ["butuh lu", "warn"], kerja: ["kerja", "ok"], mulai: ["mulai", "info"] };

export class MainView {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.picked = {}; // baris terpilih per workspace dan tab
    this.tab = {}; // tab terbuka per workspace
    this.feature = {}; // feature yang dibuka per workspace
    this.sent = {}; // ticket yang sudah dikirim ke coordinator
    this.query = {}; // pencarian per workspace
    this.details = {}; // detail ticket yang sudah diambil
    this.scrolls = Array.from({ length: 10 }, () => VirtualListScrollHandle.new()); // satu per workspace, tidak boleh dibuat saat render
    this.rowOf = {};
    this.tabs = [];
    this.search = InputState.new({ placeholder: "/ cari" });
    this.search.on("change", (_e, cx) => { this.query[this.ws] = this.search.value(); this.picked[this.slot()] = 0; cx.notify(); });
    this.diff = { key: null, rows: null, error: null };
    this.stop = null; // server yang sedang ditanya atau dimatikan
    this.shell = {}; // terminal kosong yang sedang dibuka per project
    this.stopWorker = null; // alamat worker yang menunggu klik kedua
    cx.spawn(async (cx) => { for (;;) {
      const command = await nextCommand();
      if (command === "focus" || command === "right") this.handle.focus();
      else if (command === "left") focusReii();
      else if (command === "tab") this.moveTab(1);
      cx.notify();
    } });
  }

  act(item, cx) {
    if (!item || item.kind === "committed" || item.kind === "uncommitted") return;
    if (item.action === "focus") run("agent.focus", { terminal: item.ref });
    else if (item.action === "peek") run("terminal.peek", { terminal: item.ref });
    else if (item.stories) this.openFeature(item);
    else if (item.kind === "ticket") this.openTicket(item, cx);
    else cx.open_url(item.url ?? item.ref);
  }

  /** Detail diambil lewat Claude, jadi hanya atas permintaan dan disimpan selama layar terbuka. */
  openTicket(item, cx, again = false) {
    const old = this.details[item.ref];
    if (old?.busy || (old?.data && !again)) return;
    this.details[item.ref] = { ...old, busy: true, error: null };
    cx.notify();
    cx.spawn(async (cx) => {
      const next = await loadTicket(item.ref);
      this.details[item.ref] = next.data ? next : { ...old, busy: false, error: next.error ?? "Detail tidak bisa diambil" };
      cx.notify();
    });
  }

  tabId(ws, tabs) {
    return tabs.some((t) => t.id === this.tab[ws]) ? this.tab[ws] : tabs[0].id;
  }

  slot() {
    const id = this.ws && this.tabId(this.ws, this.tabs);
    return id ? slotOf(this.ws, this.tabs.find((t) => t.id === id)) : `${this.ws}:`;
  }

  moveTab(step) {
    if (!this.ws) return;
    const at = this.tabs.findIndex((t) => t.id === this.tabId(this.ws, this.tabs));
    this.openTab(this.ws, this.tabs[(at + step + this.tabs.length) % this.tabs.length].id);
  }

  /** null kembali ke daftar feature; pilihan lama di sana masih diingat. */
  openFeature(item) {
    this.feature[this.ws] = item?.ref ?? null;
    this.query[this.ws] = "";
    this.search.set_value("");
    this.scrolls[this.ws % 10].scroll_to_item(item ? 0 : this.picked[`${this.ws}:feature`] ?? 0);
  }

  work(item, cx) {
    const project = activeProjects(projectState().projects)[this.ws - 1];
    if (!project || item?.kind !== "ticket" || item.stories || this.sent[item.ref]?.busy) return;
    this.sent[item.ref] = { busy: true };
    cx.notify();
    cx.spawn(async (cx) => {
      const { terminal, error } = await askCoordinator(item.ref, project.id);
      this.sent[item.ref] = error ? { error: true, text: `Gagal dikirim: ${error}` } : { text: "Terkirim. reii nyusun rencana, lalu nunggu persetujuan lu." };
      if (terminal) run("agent.focus", { terminal });
      cx.notify();
    });
  }

  openShell(project, cx) {
    if (this.shell[project.id]?.busy) return;
    this.shell[project.id] = { busy: true };
    cx.notify();
    cx.spawn(async (cx) => {
      this.shell[project.id] = await openPanes(cx, project);
      cx.notify();
    });
  }

  openTab(ws, id) {
    this.tab[ws] = id;
    this.feature[ws] = null;
    this.scrolls[ws % 10].scroll_to_item(0);
  }

  async askStop(server, cx) {
    const ask = { pid: server.pid, step: "ask", error: null };
    if (this.stop?.pid !== server.pid || this.stop.step !== "ask") {
      if (this.stop?.step === "run") return;
      this.stop = ask;
      cx.timer.after(4000, (cx) => { if (this.stop === ask) { this.stop = null; cx.notify(); } });
      cx.notify();
      return;
    }
    this.stop = { pid: server.pid, step: "run", error: null };
    cx.notify();
    cx.spawn(async (cx) => {
      const error = await stopServer(server);
      this.stop = error ? { pid: server.pid, step: "done", error } : null;
      cx.notify();
    });
  }

  key(e, cx) {
    if (!this.handle.is_focused()) { // sedang mengetik di kotak cari
      if (e.key !== "escape" && e.key !== "enter") return;
      if (e.key === "escape") { this.search.set_value(""); this.query[this.ws] = ""; }
      this.handle.focus();
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const last = Math.max(0, this.items.length - 1);
    const slot = this.slot();
    const at = Math.min(last, this.picked[slot] ?? 0);
    const pick = (index) => {
      this.picked[slot] = index;
      const row = this.rowOf[slot]?.(index) ?? -1;
      if (row >= 0) this.scrolls[this.ws % 10].scroll_to_item(row);
    };
    if (e.key === "j" || e.key === "down") pick(Math.min(last, at + 1));
    else if (e.key === "k" || e.key === "up") pick(Math.max(0, at - 1));
    else if (e.key === "l" || e.key === "tab" || e.key === "right") this.moveTab(1);
    else if (e.key === "h" || e.key === "left") this.moveTab(-1);
    else if ((e.key === "escape" || e.key === "backspace") && this.feature[this.ws]) this.openFeature(null);
    else if (e.key === "c") this.work(this.items[at], cx);
    else if (e.key === "t") { const project = activeProjects(projectState().projects)[this.ws - 1]; if (project?.repos.length) this.openShell(project, cx); }
    else if (e.key === "?" || e.key_char === "?") run("reii.help");
    else if (e.key === "enter") this.act(this.items[at], cx);
    else if ((e.key === "/" || e.key_char === "/") && this.ws) this.search.focus();
    else if (e.key === "r") refreshAll();
    else if (e.key === ":" || e.key_char === ":") run("app.palette");
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  row(id, on, ...inner) {
    const c = palette();
    return h_flex().id(id).flex_none().min_w(0).min_h(36).px(10).gap(10).items_center().rounded(9).border_1().cursor_pointer().active((s) => s.opacity(0.75))
      .border_color(on ? c.accent : c.surface).bg(on ? c.hover : c.surface).hover((s) => s.bg(c.hover)).children(inner);
  }

  note(text, tone = "muted") {
    return div().px(12).py(10).text_color(palette()[tone]).child(text);
  }

  loading(text) {
    return h_flex().px(12).py(10).gap(8).text_color(palette().muted).child(spinner()).child(text);
  }

  serverRow(s, showProject) {
    const c = palette();
    const stop = this.stop?.pid === s.pid ? this.stop : null;
    const port = (n) => h_flex().id(`port-${n}`).flex_none().when(s.kind === "web", (el) => el.cursor_pointer().tooltip(`Buka localhost:${n}`).active((e) => e.opacity(0.7))
      .on_click((_e, cx) => cx.open_url(`http://localhost:${n}`))).child(badge(`:${n}`, s.kind === "web" ? "accent" : "muted"));
    return v_flex().id(`server-${s.pid}`).flex_none()
      .child(h_flex().min_h(38).px(10).gap(10).items_center().rounded(9).hover((el) => el.bg(c.hover))
        .child(div().size(8).flex_none().rounded(4).bg(c.ok)).child(icon(s.kind === "db" ? "database" : "server", 14))
        .child(div().flex_1().min_w(0).truncate().font_medium().child(s.repo ?? s.name))
        .when(s.repo, (el) => el.child(badge(s.name, "info")).when(s.script && showProject !== "ringkas", (e) => e.child(div().flex_none().text_color(c.muted).child(s.script))))
        .children(s.ports.slice(0, 3).map(port))
        .when(s.mixed, (el) => el.child(div().id("campur").tooltip("Perintah ini juga menjalankan database, agent, atau project lain. Hentikan dari terminalnya.").child(badge("gabungan", "warn"))))
        .when(s.stoppable, (el) => el.child(stop?.step === "run" ? spinner()
          : button(stop?.step === "ask" ? "Yakin stop?" : "Stop", { danger: stop?.step === "ask", icon: "stop", onClick: (cx) => this.askStop(s, cx) }))))
      .when(stop?.error, (el) => el.child(this.note(stop.error, "err")));
  }

  /** Beranda: semua server per project. Halaman project: hanya miliknya. */
  serversTile(projects, only) {
    const c = palette();
    const { data, error, at } = readShared("reii.servers") ?? {};
    const list = only ? data?.filter((s) => s.project === only.id) : data;
    const groups = only ? [{ rows: list ?? [] }] : [...projects.map((p) => ({ name: p.name, color: p.color, rows: (list ?? []).filter((s) => s.project === p.id) })),
      { name: "Lainnya", rows: (list ?? []).filter((s) => !projects.some((p) => p.id === s.project)) }];
    return tile({ id: "server", title: only ? `Server ${only.name}` : "Server lokal", icon: "server", badge: list ? badge(`${list.length} jalan`, list.length ? "ok" : "muted") : null, right: div().text_color(c.dim).child(ago(at, Date.now())) },
      ...(error ? [this.note(`Gagal dibaca: ${error}`, "err")] : []),
      !list ? (error ? this.note("-") : this.loading("Mencari server")) : v_flex().id("server-isi").px(8).pb(8).gap(4).flex_1().min_h(0).overflow_y_scroll()
        .children(groups.filter((g) => g.rows.length).map((g) => v_flex().flex_none().when(g.name, (el) => el.child(h_flex().px(10).pt(4).child(badge(g.name, g.color))))
          .children(g.rows.map((s) => this.serverRow(s, only ? "lengkap" : "ringkas")))))
        .when(!list.length, (el) => el.child(this.note("Belum ada server yang jalan"))));
  }

  /** Klik kedua mematikan terminalnya saja; worktree dan branch tetap ada. */
  askStopWorker(address, cx) {
    if (this.stopWorker === address) {
      this.stopWorker = null;
      run("terminal.kill", { terminal: address });
    } else {
      this.stopWorker = address;
      cx.timer.after(4000, (cx) => { if (this.stopWorker === address) { this.stopWorker = null; cx.notify(); } });
    }
    cx.notify();
  }

  workerRow(w) {
    const c = palette();
    const [label, tone] = WORKER_STATE[w.state];
    const ask = this.stopWorker === w.address;
    return h_flex().id(`worker-${w.address}`).flex_none().min_w(0).min_h(38).px(10).gap(10).items_center().rounded(9).hover((el) => el.bg(c.hover))
      .child(w.state === "kerja" ? spinner() : div().size(8).flex_none().rounded(4).bg(c[tone]))
      .child(div().flex_none().font_medium().child(w.task)).child(badge(w.project, w.color ?? "muted"))
      .child(div().flex_1().min_w(0).truncate().text_color(c.muted).child(w.repo))
      .child(badge(label, tone)).child(div().flex_none().text_color(c.dim).child(hours(w.seconds)))
      .child(button("Buka", { icon: "terminal", onClick: () => run("terminal.peek", { terminal: w.address }) }))
      .child(button(ask ? "Yakin stop?" : "Stop", { danger: ask, icon: "stop", onClick: (cx) => this.askStopWorker(w.address, cx) }));
  }

  workerTile(rows) {
    const count = (state) => rows.filter((w) => w.state === state).length;
    const waiting = count("butuh");
    return tile({ id: "worker", title: "Worker", icon: "worker", badge: badge(waiting ? `${waiting} butuh lu` : `${count("kerja")} jalan`, waiting ? "warn" : count("kerja") ? "ok" : "muted") },
      rows.length ? v_flex().id("worker-isi").px(8).pb(8).gap(4).flex_1().min_h(0).overflow_y_scroll().children(rows.map((w) => this.workerRow(w)))
        : this.note("Tidak ada worker yang jalan. Pilih ticket lalu Kerjain, atau minta langsung ke reii."));
  }

  /** Semua workspace berjajar di satu strip; pindah workspace menggeser strip itu. */
  strip(projects, prs, focused) {
    const { width, height } = this.size;
    const worker = readShared("reii.workerOpen") ? WORKER_HEIGHT : 0;
    const pageHeight = height - (worker && worker + GAP);
    const workers = workerRows(terminals(), projectState().projects, Date.now());
    const home = [...needsYou({ prs, agents: agents(), projects, workers }), ...tagteamNeeds(projects, readShared("reii.tagteam"))];
    this.tabs = this.ws ? projectTabs(projects[this.ws - 1], prs, this.query[this.ws], this.feature[this.ws]) : [];
    this.items = this.ws ? this.tabs.find((t) => t.id === this.tabId(this.ws, this.tabs)).items : home;
    // Halaman yang tidak terlihat dan tidak dilewati saat bergeser tidak digambar.
    const visible = (i) => i >= Math.min(this.ws, this.from) && i <= Math.max(this.ws, this.from);
    const pages = [null, ...projects].map((project, i) => glide(div().id(`halaman-${i}`).absolute().top(0).left(i * (width + GAP)).w(width).h(pageHeight), "left", "width", "height")
      .children(!visible(i) ? [] : [!project ? homePage(this, projects, prs, home, focused)
        : projectPage(this, project, prs, i === this.ws ? this.tabs : projectTabs(project, prs, this.query[i], this.feature[i]), i, focused)]));
    return [
      drift(div().id("strip").absolute().top(0).left(-this.ws * (width + GAP)).w(width).h_full(), "left").children(pages),
      drift(div().id("panel-worker").absolute().left(0).w(width).h(WORKER_HEIGHT).top(worker ? height - worker : height + GAP), "top", "width").child(this.workerTile(workers)),
    ];
  }

  render(cx) {
    this.cx = cx;
    const projects = activeProjects(projectState().projects);
    this.ws = Math.min(readShared("reii.ws") ?? 0, projects.length);
    if (this.ws !== this.seen) {
      this.from = this.seen ?? this.ws;
      cx.timer.after(0, () => this.search.set_value(this.query[this.ws] ?? ""));
      this.seen = this.ws;
      const to = this.ws;
      cx.timer.after(0, () => refreshChanges().catch(() => {}));
      cx.timer.after(600, (cx) => { if (this.ws === to) { this.from = to; cx.notify(); } });
    }
    const focused = this.handle.is_focused();
    if (focused !== this.focused) { this.focused = focused; cx.timer.after(0, () => setShared("reii.mainFocus", focused)); }
    return div().id("layar").relative().overflow_hidden().track_focus(this.handle).size_full().min_h(0).font_family(MONO).text_size(12).text_color(palette().fg)
      .on_size_change(({ width, height }, cx) => {
        const zoom = settings().zoom || 1;
        this.size = { width: width / zoom, height: height / zoom };
        cx.notify();
      })
      .on_mouse_down("left", (_e, cx) => { this.handle.focus(); cx.notify(); }).on_key_down((e, cx) => this.key(e, cx))
      .children(this.size ? this.strip(projects, readShared("reii.prs") ?? {}, focused) : []);
  }
}
