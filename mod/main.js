import { View } from "gpui-kit";
import { props } from "herdr";
import { syncLook } from "./look.js";
import { BarView } from "./view-bar.js";
import { HeadView } from "./view-head.js";
import { HelpView } from "./view-help.js";
import { FootView } from "./view-foot.js";
import { MainView } from "./view-main.js";
import { ProjectsView } from "./view-projects.js";
import { SettingsView } from "./view-settings.js";
import { ShellView } from "./view-shell.js";

const VIEWS = { bar: BarView, main: MainView, foot: FootView, head: HeadView, settings: SettingsView, projects: ProjectsView, shell: ShellView, help: HelpView };

// Bukan entity terpisah: hanya view terluar yang digambar ulang saat data bersama berubah.
export default class Reii extends View {
  init(_props, cx) {
    this.view = new (VIEWS[props()?.view] ?? MainView)();
    this.view.init?.(_props, cx);
  }
  render(cx) {
    syncLook();
    return this.view.render(cx);
  }
}
