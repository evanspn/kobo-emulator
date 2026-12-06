// kobo-emulator panel for Herdr: shows the screen of an emulated Kobo, its log, and
// controls for it. kobo-emu publishes each e-ink update to screen.png in this folder
// and labels its containers kobo-emu, which is how the panel finds them.
// Clicking the screen taps the device there; click-dragging swipes. Taps, swipes and the
// buttons run the repo's kobo-emu, whose path herdr/install.sh writes to kobo-emu.path here.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, readTextFile, theme, home, window as win } from "herdr";

const DIR = `${home()}/.config/herdr-app/mods/kobo-screen`;
const SHOT = `${DIR}/screen.png`;
const CLI_PATH = `${DIR}/kobo-emu.path`;
const HINT = "To control the device, run herdr/install.sh from your kobo-emulator checkout";

const W = 1264, H = 1680; // Libra Colour panel, portrait
const NOISE = /^\s*$/;
const SLOP = 10;       // display px: a press that moves less than this is a tap
const NOTE_MS = 8000;  // how long a finished action's result stays in the status line

// A point in the displayed image (box w x h, origin top left) to a portrait screen pixel.
function toScreen(x, y, w, h) {
  const c = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  return [c((x / w) * W, W - 1), c((y / h) * H, H - 1)];
}

// Where a pointer event falls in the element it was registered on, or null.
function localPoint(e) {
  if (e.local_position) return e.local_position;
  if (e.bounds) return { x: e.position.x - e.bounds.x, y: e.position.y - e.bounds.y };
  return null;
}

const lastLine = (r) => {
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").filter(Boolean);
  return out[out.length - 1] ?? (r.code === 0 ? "done" : `failed (${r.code})`);
};
const stamp = () => new Date().toISOString().replace(/\..*/, "").replace(/[-:]/g, "").replace("T", "-");
const failed = (err) => ({ code: -1, stdout: "", stderr: String(err) });

export default class KoboScreen extends View {
  init(_props, cx) {
    this.size = { width: 360, height: 800 };
    this.devices = [];    // [{ name, state: "running" | "exited" | "stopped" | ..., detail, restartable }]
    this.selected = null; // the device the panel shows and controls
    this.log = [];
    this.exit = null;     // container state line when it is not running (debug)
    this.frameAt = null;
    this.cli = null;      // absolute path of kobo-emu, from kobo-emu.path
    this.press = null;    // { x, y, w, h } of a press on the screen, in display px
    this.note = null;     // { text, at, live } for the status line
    this.inFlight = false;
    this.queued = null;   // at most one gesture waiting behind the one in flight
    this.action = null;   // label of a running button action ("Restarting…")
    this.debug = false;
    cx.timer.every(2000, (cx) => { if (win()?.visible !== false) this.refresh(cx); });
    this.refresh(cx);
  }

  get device() { return this.devices.find((d) => d.name === this.selected) ?? null; }
  get running() { return this.device?.state === "running"; }

  setNote(text, live = false) { this.note = { text, at: Date.now(), live }; }

  async listDevices() {
    if (this.cli) {
      const r = await exec(this.cli, ["ls"], { timeout: 8000 }).catch(() => null);
      if (r && r.code === 0) {
        return r.stdout.split("\n").filter(Boolean).map((l) => {
          const [name, state, detail, restart] = l.split("\t");
          return { name, state, detail: detail ?? "", restartable: restart === "restartable" };
        });
      }
    }
    const ps = await exec("docker", ["ps", "-a", "--filter", "label=kobo-emu", "--format", "{{.Names}}\t{{.State}}\t{{.Status}}"], { timeout: 5000 }).catch(() => null);
    return ps && ps.code === 0
      ? ps.stdout.trim().split("\n").filter(Boolean).map((l) => { const [name, state, detail] = l.split("\t"); return { name, state, detail: detail ?? "" }; })
      : [];
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      const p = await readTextFile(CLI_PATH).catch(() => null);
      this.cli = p && p.trim() ? p.trim() : null;
      this.devices = await this.listDevices();
      if (!this.device) this.selected = (this.devices.find((d) => d.state === "running") ?? this.devices[0])?.name ?? null;
      const st = await exec("sh", ["-c", 'stat -f %m "$1" 2>/dev/null || stat -c %Y "$1"', "sh", SHOT], { timeout: 3000 }).catch(() => null);
      this.frameAt = st && st.code === 0 && st.stdout.trim() ? Number(st.stdout.trim()) : null;
      const name = this.selected, dev = this.device;
      this.log = []; this.exit = null;
      if (name && dev && dev.state !== "stopped") {
        const lg = await exec("docker", ["logs", "--tail", this.debug ? "300" : "40", name], { timeout: 5000 }).catch(() => null);
        const text = lg ? `${lg.stdout ?? ""}${lg.stderr ?? ""}` : "";
        const lines = text.split("\n");
        this.log = this.debug ? lines.slice(-300) : lines.filter((l) => !NOISE.test(l)).slice(-22);
        const m = [...text.matchAll(/\[kobo-emu\] program exited with status (\d+)/g)].pop();
        dev.status = m ? Number(m[1]) : null;
        if (this.debug && dev.state !== "running") {
          const ins = await exec("docker", ["inspect", "-f", "{{.State.Status}} · exit code {{.State.ExitCode}} · finished {{.State.FinishedAt}}", name], { timeout: 5000 }).catch(() => null);
          this.exit = ins && ins.code === 0 ? ins.stdout.trim() : dev.detail;
        }
      }
      cx.notify();
    });
  }

  // A button action: one at a time, never on the UI thread.
  act(label, work, cx) {
    if (this.action) return;
    this.action = label;
    cx.notify();
    cx.spawn(async (cx) => {
      const text = await work().catch((err) => `${label.replace("…", "")}: ${err}`);
      this.action = null;
      if (text) this.setNote(text);
      this.refresh(cx);
    });
  }

  stop(cx) {
    const name = this.selected;
    if (!name) return;
    this.act("Stopping…", async () => {
      const r = this.cli
        ? await exec(this.cli, ["stop", "--name", name], { timeout: 30000 }).catch(failed)
        : await exec("docker", ["rm", "-f", name], { timeout: 20000 }).catch(failed);
      return `stop ${name}: ${r.code === 0 ? "stopped" : lastLine(r)}`;
    }, cx);
  }

  restart(cx) {
    const name = this.selected;
    if (!name || !this.cli) return;
    this.act(this.running ? "Restarting…" : "Starting…", async () => {
      this.setNote(`${this.running ? "restarting" : "starting"} ${name}…`, true);
      const r = await exec(this.cli, ["restart", "--name", name], { timeout: 200000 }).catch(failed);
      return `${name}: ${lastLine(r)}`;
    }, cx);
  }

  screenshot(cx) {
    const name = this.selected;
    if (!name || !this.cli) return;
    const dir = `${this.cli.replace(/\/[^/]*$/, "")}/.build/shots`;
    const file = `${name}-${stamp()}.png`;
    this.act("Saving…", async () => {
      await exec("mkdir", ["-p", dir], { timeout: 5000 });
      const r = await exec(this.cli, ["shot", "--name", name, `${dir}/${file}`], { timeout: 30000 }).catch(failed);
      return r.code === 0 ? `saved .build/shots/${file}` : `shot: ${lastLine(r)}`;
    }, cx);
  }

  frameInfo(cx) {
    const name = this.selected;
    if (!name || !this.cli) return;
    this.act("Frame…", async () => {
      const r = await exec(this.cli, ["frame", "--name", name], { timeout: 10000 }).catch(failed);
      return `${name}: frame ${lastLine(r)}`;
    }, cx);
  }

  // Press and release on the screen image, in its own coordinates.
  pressed(e) {
    const pt = localPoint(e);
    const b = e.bounds;
    if (!pt || !b || pt.x < 0 || pt.y < 0 || pt.x > b.width || pt.y > b.height) return;
    this.press = { x: pt.x, y: pt.y, w: b.width, h: b.height };
  }

  released(e, cx) {
    const p = this.press;
    this.press = null;
    if (!p) return;
    const pt = localPoint(e) ?? p;
    const [x1, y1] = toScreen(p.x, p.y, p.w, p.h);
    const moved = Math.hypot(pt.x - p.x, pt.y - p.y) >= SLOP;
    const args = moved ? ["swipe", ...[x1, y1, ...toScreen(pt.x, pt.y, p.w, p.h)].map(String)] : ["tap", String(x1), String(y1)];
    this.gesture(args, cx);
  }

  gesture(args, cx) {
    if (!this.running || this.action) return;
    if (!this.cli) { cx.notify(); return; }
    if (this.inFlight) { this.queued = args; return; }
    this.inFlight = true;
    const name = this.selected, cli = this.cli;
    const [cmd, ...xy] = args;
    this.setNote(`${cmd} ${cmd === "tap" ? xy.join(",") : `${xy[0]},${xy[1]} → ${xy[2]},${xy[3]}`}…`, true);
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec(cli, [cmd, "--name", name, ...xy], { timeout: 45000 }).catch(failed);
      this.setNote(`${cmd}: ${lastLine(r)}`);
      this.inFlight = false;
      const next = this.queued;
      this.queued = null;
      cx.notify();
      if (next) this.gesture(next, cx);
    });
  }

  render() {
    const t = theme();
    const pad = 12;
    const dev = this.device, name = this.selected, running = this.running;
    const multi = this.devices.filter((d) => d.state === "running").length > 1;
    const maxW = Math.max(120, this.size.width - pad * 2);
    const maxH = Math.max(160, this.size.height * (this.debug ? 0.45 : 0.62));
    let sw = maxW, sh = (maxW * H) / W;
    if (sh > maxH) { sh = maxH; sw = (maxH * W) / H; }
    const age = this.frameAt ? Math.max(0, Math.round(Date.now() / 1000 - this.frameAt)) : null;

    const btn = (id, label, on, enabled = true) => div().id(id).px(8).py(2).rounded(6).border_1().border_color(t.border)
      .text_size(11).text_color(enabled ? t.foreground : t.dim)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.raised)).on_click((_e, cx) => on(cx)))
      .child(label);
    const ready = !!this.cli && !this.action;

    // screen.png is shared: while another device runs, it is not this one's last frame.
    const othersRun = !running && this.devices.some((d) => d.state === "running");
    const screen = othersRun
      ? v_flex().w(sw).h(sh).rounded(4).bg("#e8e6df").items_center().justify_center().gap(6).p(16)
          .child(div().text_color(dead ? "#b91c1c" : "#3a3a3a").text_size(14).child(stateText))
          .child(div().text_color("#6b6b6b").text_size(11).text_center()
            .child(dev?.restartable ? "Restart runs it again with the same program and options." : "Start it with kobo-emu start."))
      : this.frameAt
      ? div().id("kobo-touch").w(sw).h(sh).when(running && !!this.cli, (el) => el.cursor_crosshair())
          .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed(e); })
          .on_window_mouse_up("left", (e, cx) => this.released(e, cx))
          .child(image("mods/kobo-screen/screen.png").w(sw).h(sh).rounded(4).when(!running, (el) => el.opacity(0.3)))
      : v_flex().w(sw).h(sh).rounded(4).bg("#e8e6df").items_center().justify_center().gap(6).p(16)
          .child(div().text_color("#3a3a3a").text_size(14).child("No frame yet"))
          .child(div().text_color("#6b6b6b").text_size(11).text_center().child("Start a program with kobo-emu start"));

    const dead = !!dev && !running && dev.state !== "stopped"; // exited/dead: still a container
    const stateText = !name ? "no device"
      : running ? `${name} running` : dev?.state === "stopped" ? `${name} stopped`
      : `${name} ${dev?.state ?? "gone"}${dev?.status != null ? ` (status ${dev.status})` : ""}`;
    const note = this.action ? (this.note?.live ? this.note.text : this.action)
      : this.note && (this.note.live || Date.now() - this.note.at < NOTE_MS) ? this.note.text : null;
    const status = !this.cli && name ? HINT : note;

    return v_flex().id("root").size_full().bg(t.background).p(pad).gap(8)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .child(h_flex().gap(8).items_center()
        .child(div().size(8).rounded(4).bg(running ? "#6ee7b7" : dead ? "#f87171" : t.dim))
        .child(v_flex().flex_1()
          .child(div().text_size(13).text_color(t.foreground).child("Kobo Libra Colour"))
          .child(div().text_size(11).text_color(dead ? "#f87171" : t.muted)
            .child(`${stateText}${age !== null && running ? ` · frame ${age}s ago` : ""}`))))
      .when(this.devices.length > 1, (el) => el.child(h_flex().gap(4).flex_wrap()
        .children(this.devices.map((d) => div().id(`dev-${d.name}`).px(6).py(1).rounded(5).text_size(11).cursor_pointer()
          .bg(d.name === name ? t.raised : t.surface).text_color(d.name === name ? t.foreground : t.muted)
          .on_click((_e, cx) => { this.selected = d.name; this.refresh(cx); })
          .child(`${d.state === "running" ? "● " : "○ "}${d.name}`)))))
      .when(!!name, (el) => el.child(h_flex().gap(4).flex_wrap()
        .when(running, (el) => el.child(btn("kobo-stop", this.action === "Stopping…" ? "Stopping…" : "Stop", (cx) => this.stop(cx), !this.action)))
        .when(!!this.cli && !!dev?.restartable, (el) => el.child(btn("kobo-restart",
          this.action === "Restarting…" || this.action === "Starting…" ? this.action : running || dead ? "Restart" : "Start",
          (cx) => this.restart(cx), ready)))
        .when(running, (el) => el.child(btn("kobo-shot", "Screenshot", (cx) => this.screenshot(cx), ready)))
        .child(btn("kobo-debug", this.debug ? "Debug ▾" : "Debug ▸", (cx) => { this.debug = !this.debug; this.refresh(cx); }))
        .when(this.debug, (el) => el.child(btn("kobo-frame", "Frame #", (cx) => this.frameInfo(cx), ready)))))
      .when(!running && !othersRun && !!name && !!this.frameAt, (el) => el.child(div().text_size(11).text_center()
        .text_color(dead ? "#f87171" : t.muted)
        .child(`${name} is not running: the dimmed screen is its last frame${dev?.restartable ? ". Restart to run it again." : "."}`)))
      .child(h_flex().justify_center().child(div().p(6).rounded(10).bg("#2a2a2e").child(screen)))
      .when(!!status, (el) => el.child(div().text_size(11).text_center()
        .text_color(status === HINT ? t.foreground : t.muted).child(status)))
      .when(multi, (el) => el.child(div().text_size(10).text_center().text_color(t.dim)
        .child("Several devices run: the image shows whichever drew last; taps and buttons go to the selected one.")))
      .child(div().text_size(11).text_color(t.muted).child(name ? `docker logs ${name}${this.debug ? " (debug, unfiltered)" : ""}` : "log"))
      .when(this.debug && !!this.exit, (el) => el.child(div().text_size(11).text_color(t.foreground).child(this.exit)))
      .child(v_flex().id("kobo-log").flex_1().overflow_y_scroll().rounded(6).bg(t.surface).p(8).gap(1)
        .children(this.log.length
          ? this.log.map((l, i) => div().id(`l${i}`).text_size(10).text_color(t.muted)
              .child(this.debug ? (l || " ") : l.length > 160 ? l.slice(0, 160) + "…" : l))
          : [div().text_size(10).text_color(t.dim).child("No log yet.")]));
  }
}
