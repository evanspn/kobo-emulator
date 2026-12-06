// kobo-emulator panel for Herdr: shows the screen of the running emulated Kobo and the
// tail of its log. kobo-emu publishes each e-ink update to screen.png in this folder
// and labels its containers kobo-emu, which is how the panel finds them.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, home, window as win } from "herdr";

const SHOT = `${home()}/.config/herdr-app/mods/kobo-screen/screen.png`;

const W = 1264, H = 1680; // Libra Colour panel, portrait
const NOISE = /^\s*$/;

export default class KoboScreen extends View {
  init(_props, cx) {
    this.size = { width: 360, height: 800 };
    this.name = null;
    this.log = [];
    this.frameAt = null;
    this.busy = false;
    cx.timer.every(2000, (cx) => { if (win()?.visible !== false) this.refresh(cx); });
    this.refresh(cx);
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      const ps = await exec("docker", ["ps", "--filter", "label=kobo-emu", "--format", "{{.Names}}"], { timeout: 5000 }).catch(() => null);
      this.name = ps && ps.code === 0 ? (ps.stdout.trim().split("\n").filter(Boolean)[0] ?? null) : null;
      const st = await exec("sh", ["-c", 'stat -f %m "$1" 2>/dev/null || stat -c %Y "$1"', "sh", SHOT], { timeout: 3000 }).catch(() => null);
      this.frameAt = st && st.code === 0 && st.stdout.trim() ? Number(st.stdout.trim()) : null;
      if (this.name) {
        const lg = await exec("docker", ["logs", "--tail", "40", this.name], { timeout: 5000 }).catch(() => null);
        const text = lg ? `${lg.stdout ?? ""}${lg.stderr ?? ""}` : "";
        this.log = text.split("\n").filter((l) => !NOISE.test(l)).slice(-22);
      }
      cx.notify();
    });
  }

  stop(cx) {
    if (!this.name) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      await exec("docker", ["rm", "-f", this.name], { timeout: 20000 }).catch(() => null);
      this.busy = false;
      this.refresh(cx);
    });
  }

  render() {
    const t = theme();
    const pad = 12;
    const maxW = Math.max(120, this.size.width - pad * 2);
    const maxH = Math.max(160, this.size.height * 0.62);
    let sw = maxW, sh = (maxW * H) / W;
    if (sh > maxH) { sh = maxH; sw = (maxH * W) / H; }
    const age = this.frameAt ? Math.max(0, Math.round(Date.now() / 1000 - this.frameAt)) : null;

    const screen = this.frameAt
      ? image("mods/kobo-screen/screen.png").w(sw).h(sh).rounded(4)
      : v_flex().w(sw).h(sh).rounded(4).bg("#e8e6df").items_center().justify_center().gap(6).p(16)
          .child(div().text_color("#3a3a3a").text_size(14).child("No frame yet"))
          .child(div().text_color("#6b6b6b").text_size(11).text_center().child("Start a program with kobo-emu start"));

    return v_flex().id("root").size_full().bg(t.background).p(pad).gap(10)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .child(h_flex().gap(8).items_center()
        .child(div().size(8).rounded(4).bg(this.name ? "#6ee7b7" : t.dim))
        .child(v_flex().flex_1()
          .child(div().text_size(13).text_color(t.foreground).child("Kobo Libra Colour"))
          .child(div().text_size(11).text_color(t.muted)
            .child(`${this.name ? `${this.name} running` : "stopped"}${age !== null ? ` · frame ${age}s ago` : ""}`)))
        .when(!!this.name, (el) => el.child(div().id("kobo-stop").px(10).py(3).rounded(6).border_1().border_color(t.border)
          .text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.raised))
          .on_click((_e, cx) => this.stop(cx)).child(this.busy ? "Stopping…" : "Stop"))))
      .child(h_flex().justify_center().child(div().p(6).rounded(10).bg("#2a2a2e").child(screen)))
      .child(div().text_size(11).text_color(t.muted).child(this.name ? `docker logs ${this.name}` : "log"))
      .child(v_flex().id("kobo-log").flex_1().overflow_y_scroll().rounded(6).bg(t.surface).p(8).gap(1)
        .children(this.log.length
          ? this.log.map((l, i) => div().id(`l${i}`).text_size(10).text_color(t.muted).child(l.length > 160 ? l.slice(0, 160) + "…" : l))
          : [div().text_size(10).text_color(t.dim).child("No log yet.")]));
  }
}
