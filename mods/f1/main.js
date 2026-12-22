import { View, div, image } from "gpui-kit"
import { h_flex, v_flex } from "gpui-base"
import {
  agents,
  checking,
  focused,
  nextCommand,
  panes,
  props,
  run,
  settings,
  spaces,
  shared,
  setShared,
  theme,
  window,
} from "herdr"
import { assignDrivers, teams, drivers, clock, sectors, raceStatus } from "./race.js"

import { advance, pilot, lapText, sectorText, weather, radio } from "./simulation.js"
import { tracks } from "./tracks.js"
const compactHeight = 36
const mapThreshold = 85
function toggleSidebar(height) {
  const key = "f1.height." + shared("layout")
  const compact = height < mapThreshold
  if (!compact) setShared(key, Math.round(height))
  run("layout.resize", { id: "f1-race", px: compact ? (shared(key) ?? 192) : compactHeight })
}

const telemetryMs = 250
const seatKey = "f1.drivers.2026"
const selection = "f1.circuit.2025"
const current = () => tracks.find((t) => t.id === shared(selection)) ?? tracks[1]
const keyFor = (t) => "f1.timing.v1." + t.id
const records = (t) => shared(keyFor(t)) ?? []
function changeTrack(track) {
  const old = current()
  if (old.id === track.id) return
  const now = Date.now(),
    list = agents()
  const stopped = advance(old, records(old), list, now, true)
  if (stopped.changed) setShared(keyFor(old), stopped.records)
  setShared(selection, track.id)
  const started = advance(track, records(track), list, now)
  if (started.changed) setShared(keyFor(track), started.records)
}
function step(n) {
  const index = tracks.indexOf(current())
  changeTrack(tracks[(index + n + tracks.length) % tracks.length])
}
// F1 Live Timing primary, carbonBlack and lightBlack.
const red = "#e10600",
  carbon = "#15151e",
  panelGray = "#38383f"
const ink = "#ffffff",
  muted = "#b9b9bc",
  green = "#47e48d",
  black = "#09090e"
const tones = { working: green, blocked: "#ffce00", idle: muted, done: "#cf8bff" }
const body = "Titillium Web"
const display = "Orbitron"
const label = (s, c = ink, size = 12) =>
  div().flex_none().font_family(body).text_size(size).text_color(c).child(String(s))
const heading = (s, c, size) => label(s, c, size).font_family(display).font_weight(700)
const brand = (size) =>
  heading("F1", ink, size)
    .font_weight(700)
    .bg(red)
    .px(size * 0.48)
    .rounded(3)
const spacer = () => div().flex_1()
const dot = (color, d = 7) => div().flex_none().size(d).bg(color).rounded_full()
const focus = (a) => run("agent.focus", { terminal: a.address })
function openRace() {
  const pane = panes().find((p) => p.mod === "f1")
  const space = pane && spaces().find((s) => s.tabs.some((t) => t.id === pane.tab))
  if (!space) return run("tab.new", { name: "F1 Race", mod: "f1", props: { full: true } })
  if (!space.active) run("space.select", { id: space.id })
  if (space.tabs.find((t) => t.id === pane.tab).settled) run("tab.unsettle", { id: pane.tab })
  run("tab.select", { id: pane.tab })
}

function circuit(data, w, full, track, leader, fastest) {
  const scale = w / 800
  const map = div()
    .relative()
    .flex_none()
    .w(w)
    .h(w * 0.425)
    .rounded(9)
    .overflow_hidden()
    .bg(black)
    .child(image("mods/f1/maps/" + track.id + ".svg").size_full())

  if (full && w > 490) {
    const panel = v_flex()
      .absolute()
      .left(590 * scale)
      .top(10 * scale)
      .w(202 * scale)
      .gap(4 * scale)
    const line = (txt, c = muted, size = 12) => label(txt, c, Math.max(9, size * scale))
    panel
      .child(
        div()
          .w(162 * scale)
          .h(3)
          .bg(red),
      )
      .child(
        line(
          "2025   /   R" +
            String(track.round).padStart(2, "0") +
            "   " +
            (track.session === "race" ? "正赛" : "排位赛"),
        ),
      )
      .child(
        line(track.driver + "   " + track.lap.toFixed(3) + " s", ink, 16)
          .font_family(display)
          .font_weight(700),
      )
      .child(line(track.km.toFixed(3) + " km   ·   参考圈"))
    if (leader) {
      const { telemetry: v, plan } = leader.frame
      panel.child(
        line(leader.tag + "   " + v.speed + " km/h   G" + v.gear, leader.color, 15).font_bold(),
      )
      for (const [name, value, c] of [
        ["油门", v.throttle, green],
        ["刹车", v.brake, red],
      ]) {
        panel.child(line(name + "   " + value + "%", ink)).child(
          div()
            .w(162 * scale)
            .h(5)
            .bg(panelGray)
            .rounded(2)
            .child(
              div()
                .h(5)
                .w((162 * scale * value) / 100)
                .bg(c)
                .rounded(2),
            ),
        )
      }
      if (w >= 610) {
        panel
          .child(line(plan.compound + "  " + v.tyre + "°C    磨损 " + plan.wear + "%", ink))
          .child(line("刹车 " + v.brakeTemp + "°C    引擎 " + v.engine + "°C", ink))
          .child(line(leader.team.name + "  /  " + plan.name, ink))
      }
    } else {
      const transit = data.find((a) => a.approaching)
      panel.child(
        line(
          transit ? transit.tag + "  /  " + transit.state : "等待 Agent 运行",
          transit?.color ?? muted,
        ),
      )
      if (transit) panel.child(line(transit.speed + " km/h", ink, 15))
    }
    if (w > 640) panel.child(line("© OpenStreetMap contributors", muted, 10))
    map.child(panel)
  } else if (!full && w > 155) {
    map
      .child(
        heading(fastest ? "BEST" : track.driver, fastest ? tones.done : ink, 10)
          .absolute()
          .left(602 * scale)
          .top(64 * scale),
      )
      .child(
        label(fastest ? lapText(fastest.best.time) : track.lap.toFixed(3) + "s", ink, 11)
          .font_semibold()
          .absolute()
          .left(602 * scale)
          .top(125 * scale),
      )
  }
  map.child(
    div()
      .absolute()
      .left(12 * scale)
      .top(291 * scale)
      .h(1)
      .w(772 * scale)
      .bg(panelGray),
  )
  // The lower strip magnifies the same lane. Each terminal owns a stall
  // even while racing, so a neighbour leaving never shifts parked cars.
  const px = (x, y, w, h, color) =>
    div()
      .absolute()
      .left(x * scale)
      .top(y * scale)
      .w(w * scale)
      .h(h * scale)
      .bg(color)
  map.child(px(0, 284, 800, 55, "#16171e")).child(px(39, 287, 722, 14, "#343743"))
  for (let x = 44; x < 752; x += 21) map.child(px(x, 293, 10, 1.6, "#83848c"))
  for (const [name, x, c] of [
    ["IN", 8, tones.done],
    ["OUT", 764, green],
  ]) {
    map.child(px(x, 300, 28, 2, c))
    if (full)
      map.child(
        heading(name, c, Math.max(7, 9 * scale))
          .absolute()
          .left(x * scale)
          .top(285 * scale),
      )
  }
  for (const a of data) {
    const x = a.bay[0],
      w = a.stride
    map
      .child(px(x - w / 2 + 1, 304, w - 2, 34, "#292b33"))
      .child(px(x - w / 2 + 1, 304, w - 2, 2.5, a.color))
    if (full && w > 34)
      map.child(
        heading(a.tag, muted, Math.max(7, 9 * scale))
          .absolute()
          .left((x - a.tag.length * 3.5) * scale)
          .top(313 * scale),
      )
    if (a.garage && a.phase !== "parked") {
      const d = full ? 9 : 4
      map.child(
        dot(a.color, d)
          .absolute()
          .left(a.xy[0] * scale - d / 2)
          .top(a.xy[1] * scale - d / 2),
      )
    }
  }
  if (full && w > 570)
    map.child(
      heading("PIT", muted, 10 * scale)
        .absolute()
        .left(10 * scale)
        .top(312 * scale),
    )
  const carSize = full ? Math.min(31, 30 * scale) : Math.max(5, 23 * scale)
  for (const a of data.slice().reverse()) {
    const size = a.garage ? Math.min(carSize, scale * (a.stride - 2)) : carSize
    const [x, y] = a.garage ?? a.xy
    const car = h_flex()
      .id("car-" + track.id + a.address + (a.garage ? "-bay" : "-map"))
      .absolute()
      .left(x * scale - size / 2)
      .top(y * scale - size / 2)
      .size(size)
      .rounded_full()
      .justify_center()
      .items_center()
      .bg(a.color)
      .border_1()
      .border_color(black)
    if (a.racing || a.approaching || a.status === "idle") {
      const policy = { duration: telemetryMs, easing: "linear" }
      if (full) car.transition("left", policy).transition("top", policy)
    }
    if (a.status === "idle" && a.phase === "parked") car.opacity(0.75)
    if (a.status === "blocked" || a.state === "BOXING") {
      const c = a.status === "blocked" ? tones.blocked : tones.done,
        flag = full ? 14 : 7
      car.child(
        div()
          .absolute()
          .size(size + (full ? 7 : 4))
          .rounded_full()
          .border(full ? 2 : 1)
          .border_color(c),
      )
      if (a.status === "blocked") {
        const marker = div()
          .absolute()
          .id("yellow-" + a.address)
          .left(size * 0.82)
          .top(y * scale > size + flag ? -flag : size * 0.7)
          .w(flag + 2)
          .h(flag + 4)
          .loop("opacity", { from: 0.35, to: 1, period: 1050 })
          .child(
            div()
              .absolute()
              .w(full ? 2 : 1)
              .h(flag + 4)
              .bg(c),
          )
          .child(
            div()
              .absolute()
              .w(flag)
              .h(flag * 0.65)
              .bg(c),
          )
        car.child(marker)
      }
    }
    if (a.racing) {
      car.child(
        div()
          .absolute()
          .size(size + 6)
          .rounded_full()
          .border(2)
          .border_color(a.frame.telemetry.event ? red : a.color),
      )
    }
    if (full) {
      if (size >= 15)
        car.child(
          heading(
            a.tag,
            a.team.lightText ? ink : black,
            Math.min(9, size * (a.tag.length > 3 ? 0.235 : 0.3)),
          ),
        )
      car
        .cursor_pointer()
        .tooltip(a.team.name + " · " + a.address + " · " + a.space_name + " · " + a.state)
        .on_click(() => focus(a))
    }
    map.child(car)
  }
  return map
}

export default class Race extends View {
  init(_, cx) {
    this.full = !!props()?.full
    if (!checking())
      cx.spawn(async (cx) => {
        for (;;) {
          const cmd = await nextCommand()
          if (this.full) {
            if (cmd === "records") {
              this.history = !this.history
              this.picking = false
              cx.notify()
            }
            if (cmd === "pick") this.toggleTracks(cx)
            continue
          }
          if (cmd === "fold") toggleSidebar(this.height)
          if (cmd === "show") openRace()
          if (cmd === "next") step(1)
          if (cmd === "prev") step(-1)
        }
      })
    this.width = this.full ? 920 : 268
    this.height = this.full ? 720 : 192
    // Update elapsed time only in a visible dashboard. GPUI interpolates positions.
    if (!checking())
      cx.timer.every(this.full ? telemetryMs : 500, (cx) => {
        if (!this.full && this.pendingSeats) {
          setShared(seatKey, this.pendingSeats)
          this.pendingSeats = null
        }
        if (!this.full && this.pending) {
          const pending = this.pending
          this.pending = null
          if (current().id === pending.id) setShared(keyFor(pending), pending.records)
        }
        if (!window()?.visible || !this.ticking || this.picking) return
        if (this.full && focused()?.tab !== this.tab) return
        const now = Date.now()
        if (!this.running && now - this.lastSample < 1000) return
        this.lastSample = now
        cx.notify()
      })
  }
  board(track, cars, w, assignments, active) {
    const board = v_flex().id("lap-board").flex_1().w_full().gap(6).overflow_y_scrollbar()
    const sorted = cars
      .slice()
      .sort((a, b) => (a.best?.time ?? Infinity) - (b.best?.time ?? Infinity))
    const fields = (name, lap, color) =>
      h_flex()
        .w_full()
        .gap(10)
        .items_center()
        .flex_wrap()
        .child(label(name, muted, 12).w(78))
        .child(label(lapText(lap?.time), color, 14).w(72).font_semibold())
        .children(
          sectors.map((c, i) =>
            label("S" + (i + 1) + "  " + sectorText(lap?.splits?.[i]), c, 12).w(85),
          ),
        )
        .when(w > 650 && !!lap?.number, (el) =>
          el.child(
            label(
              "L" + lap.number + "  " + lap.sky + "  " + (lap.incident ?? ""),
              lap.incident ? red : muted,
            ),
          ),
        )
    board.child(
      div()
        .text_size(13)
        .text_color(muted)
        .child(
          "按个人最快圈排名 · 分段最佳可来自不同圈 · 事故圈不计入纪录 · 点击车手展开最近 10 圈",
        ),
    )
    if (!cars.length) board.child(label("等待 Agent 上赛道", ink))
    for (const [i, c] of sorted.entries()) {
      const a = active.find((a) => a.address === c.id),
        team = teams[assignments.get(c.id)?.team],
        p = pilot(c.id, assignments.get(c.id) ?? null)
      const card = v_flex().flex_none().w_full().gap(4).p(10).bg(black).rounded(6)
      const top = h_flex()
        .w_full()
        .id("record-" + c.id)
        .items_center()
        .gap(10)
        .cursor_pointer()
        .on_click((_, cx) => {
          this.detail = this.detail === c.id ? null : c.id
          cx.notify()
        })
        .when(!!team && w > 610, (el) =>
          el
            .child(div().w(4).h(18).bg(team.color))
            .child(label(team.name, ink, 13).w(112).font_semibold()),
        )
        .child(heading(c.best ? "P" + (i + 1) : "—", tones.done, 13))
        .child(
          label(
            (a?.tag ?? team?.code ?? c.id.toUpperCase()) + "   " + p.fullName + "  /  " + p.style,
            ink,
            14,
          ).font_semibold(),
        )
        .child(
          div()
            .flex_1()
            .truncate()
            .text_color(muted)
            .text_size(13)
            .child(a?.space_name ?? "离线"),
        )
        .child(label(c.count + " 圈   " + (this.detail === c.id ? "▴" : "▾"), muted))
      card
        .child(top)
        .child(fields("最快圈", c.best, tones.done))
        .child(fields("分段最佳", { splits: c.pb }, green))
      if (this.detail === c.id)
        for (const lap of c.recent ?? [])
          card.child(fields(lap.incident ? "无效圈" : "第 " + lap.number + " 圈", lap, ink))
      else if (c.last) card.child(fields(c.last.incident ? "无效圈" : "上一圈", c.last, ink))
      board.child(card)
    }
    return board
  }
  toggleTracks(cx) {
    this.picking = !this.picking
    cx.notify()
  }
  render() {
    const track = current()
    const now = Date.now()
    const time = this.full && now - this.lastSample < telemetryMs ? this.lastSample : now
    const roster = agents()
    // Keep short observed stints even when both status changes occur
    // between two writes to Herdr's shared storage.
    if (this.pending && this.pending.id !== track.id) this.pending = null
    const saved = this.pendingSeats ?? shared(seatKey) ?? []
    const assignments = assignDrivers(
      roster,
      saved,
      saved.length ? [] : (shared("f1.teams.2025") ?? []),
    )
    if (
      !this.full &&
      (saved.length !== assignments.size ||
        saved.some(([address, seat]) => seat !== assignments.get(address)))
    )
      this.pendingSeats = Array.from(assignments)
    const session = advance(
      track,
      this.pending?.records ?? records(track),
      roster,
      time,
      false,
      assignments,
    )
    if (!this.full && session.changed) this.pending = { id: track.id, records: session.records }
    const data = drivers(roster, time, track, session.frames, assignments)
    for (const a of data) {
      a.frame = session.frames.get(a.address)
      a.racing = a.status === "working" && a.phase === "track" && a.seconds !== null && !!a.frame
    }
    const leader =
      data.find((a) => a.racing && a.address === this.follow) ?? data.find((a) => a.racing)
    const fastest = session.records
      .filter((c) => c.best)
      .sort((a, b) => a.best.time - b.best.time)[0]
    const bestTag =
      fastest &&
      (data.find((a) => a.address === fastest.id)?.tag ??
        teams[assignments.get(fastest.id)?.team]?.code ??
        fastest.id.toUpperCase())
    const conditions = weather(track, time)

    const launching = data.some((a) => a.state === "PIT OUT" || a.state === "OUT LAP")
    const active = data.filter(
      (a) => a.state === "ON TRACK" || a.state === "PIT OUT" || a.state === "OUT LAP",
    ).length
    const t = theme()
    const w = this.width,
      h = this.height
    const root = v_flex()
      .id("race")
      .font_family(body)
      .size_full()
      .overflow_hidden()
      .on_size_change((size, cx) => {
        const zoom = settings().zoom || 1
        this.width = size.width / zoom
        this.height = size.height / zoom
        cx.notify()
      })
    this.running = active > 0 || data.some((a) => a.approaching)
    this.ticking = this.full ? data.length > 0 : this.running
    if (!this.full) {
      root
        .cursor_pointer()
        .on_click(openRace)
        .hover((s) => s.bg(t.hover))
        .px(12)
        .py(7)
        .gap(5)
      const compact = h < mapThreshold
      const fold = h_flex()
        .id("f1-fold")
        .size(22)
        .rounded(4)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .hover((s) => s.bg(t.border))
        .tooltip(compact ? "展开赛道" : "折叠赛道")
        .on_click((event) => {
          event.stop_propagation()
          toggleSidebar(this.height)
        })
        .child(label(compact ? "▸" : "▾", t.foreground, 15))
      if (w < 160) {
        root.px(2).items_center()
        if (w < 90) return root.child(fold)
        return root.child(
          h_flex()
            .items_center()
            .gap(4)
            .child(fold)
            .child(brand(12))
            .child(label(active, t.foreground)),
        )
      }
      const width = Math.max(1, Math.min(w - 24, (h - 68) / 0.425))
      const first =
        data.find((a) => a.status === "blocked") ??
        data.find((a) => a.status === "done") ??
        leader ??
        data[0]
      root.child(
        h_flex()
          .w_full()
          .items_center()
          .gap(6)
          .child(fold)
          .child(brand(13))
          .child(label(track.name, t.foreground, 13).font_semibold())
          .child(spacer())
          .child(dot(active ? green : t.dim))
          .child(
            label(
              active +
                (w > 254 ? (launching ? " RUNNING" : " ON TRACK") : "") +
                (w >= 210 ? " / " + data.length : ""),
              t.muted,
              11,
            ),
          )
          .child(label("↗", t.muted, 14)),
      )
      if (compact) return root
      root.child(
        h_flex()
          .w_full()
          .justify_center()
          .child(circuit(data, width, false, track, leader, fastest)),
      )
      const foot = h_flex().w_full().items_center().gap(6)
      if (first)
        foot
          .child(dot(first.color))
          .child(
            div()
              .flex_1()
              .truncate()
              .text_color(t.muted)
              .text_size(11)
              .child(first.tag + " · " + first.space_name),
          )
          .child(label(first.racing ? clock(first.seconds) : first.state, tones[first.status], 11))
      else foot.child(label("No agents", t.dim))
      return root.child(foot)
    }
    this.tab = props()?.tab ?? panes().find((p) => p.mod === "f1")?.tab
    const wide = w > 730
    const timing = w > 870
    const width = Math.max(1, Math.min(w - 40, (h * 0.42) / 0.425, 1050))
    root.bg(carbon).px(18).pb(12).gap(9).child(div().w_full().h(4).flex_none().bg(red))
    const button = (key, text, click, selected = false) =>
      h_flex()
        .id(key)
        .h(28)
        .px(9)
        .items_center()
        .justify_center()
        .rounded(5)
        .bg(selected ? "#340f14" : key === "select" ? red : "#25252d")
        .border(1)
        .border_color(selected || key === "select" ? red : panelGray)
        .cursor_pointer()
        .hover((s) => s.bg("#505057"))
        .on_click(click)
        .child(label(text, ink, 13).font_semibold())
    const head = h_flex()
      .w_full()
      .items_center()
      .gap(9)
      .child(brand(21))
      .when(w > 965, (el) => el.child(heading("LIVE TIMING", ink, 17)))
      .child(button("prev", "‹", () => step(-1)))
      .child(
        button("select", track.name + "  ▾", (_, cx) => {
          this.toggleTracks(cx)
        }),
      )
      .child(button("next", "›", () => step(1)))
      .child(
        button(
          "history",
          this.history ? "返回赛道" : "圈速榜",
          (_, cx) => {
            this.history = !this.history
            this.picking = false
            cx.notify()
          },
          this.history,
        ),
      )
      .child(spacer())
    if (w > 825)
      for (const status of ["working", "blocked", "done", "idle"])
        head
          .child(dot(tones[status]))
          .child(
            label(
              (status === "working"
                ? active
                : data.filter((a) => a.state === raceStatus[status]).length) +
                " " +
                (status === "working" && launching ? "RUNNING" : raceStatus[status]),
              ink,
              12,
            ).font_semibold(),
          )
    root.child(head)
    if (this.picking) {
      const grid = v_flex().id("tracks").w_full().flex_1().gap(7).overflow_y_scrollbar()
      const n = Math.max(1, Math.min(6, Math.floor((w - 40) / 144)))
      for (let i = 0; i < tracks.length; i += n) {
        grid.child(
          h_flex()
            .w_full()
            .gap(7)
            .flex_none()
            .children(
              tracks.slice(i, i + n).map((t) =>
                button(
                  t.id,
                  String(t.round).padStart(2, "0") + "  " + t.name,
                  (_, cx) => {
                    this.picking = false
                    changeTrack(t)
                    cx.notify()
                  },
                  t === track,
                )
                  .w((w - 40) / n - 7)
                  .h(102)
                  .flex_col()
                  .gap(3)
                  .child(
                    image("mods/f1/maps/" + t.id + ".svg")
                      .w(134)
                      .h(57)
                      .relative()
                      .left(16),
                  ),
              ),
            ),
        )
      }
      return root.child(grid)
    }
    const info = h_flex()
      .w_full()
      .gap(10)
      .items_center()
      .child(heading("SIM", red, 11))
      .child(
        label(
          conditions.sky + "   气温 " + conditions.air + "°C   赛道 " + conditions.road + "°C",
          ink,
          13,
        ),
      )
      .child(spacer())
    if (w > 510)
      info.child(
        label(
          "赛道最快   " + (fastest ? bestTag + "    " + lapText(fastest.best.time) : "—"),
          tones.done,
          14,
        ).font_semibold(),
      )
    root.child(info)
    if (this.history) return root.child(this.board(track, session.records, w, assignments, data))
    root.child(
      h_flex()
        .w_full()
        .justify_center()
        .bg(black)
        .rounded(8)
        .child(circuit(data, width, true, track, leader, fastest)),
    )
    const available = (a) => a.frame && (a.racing || a.approaching || a.status === "blocked")
    const speaker =
      data.find((a) => a.address === this.follow && available(a)) ?? leader ?? data.find(available)
    if (speaker) {
      const f = speaker.frame,
        v = f.telemetry
      root.child(
        h_flex()
          .w_full()
          .items_center()
          .gap(9)
          .child(
            heading(
              "TR",
              (speaker.racing && v.event) || speaker.status === "blocked" ? red : green,
              12,
            ),
          )
          .child(label(speaker.tag, speaker.color).font_bold())
          .child(div().flex_1().truncate().text_size(13).text_color(ink).child(radio(f, speaker)))
          .when(w > 700, (el) =>
            el.child(
              label(
                speaker.racing
                  ? "本圈 " +
                      f.plan.climate.sky +
                      "   S" +
                      (v.sector + 1) +
                      "   " +
                      lapText(f.elapsed)
                  : speaker.state,
                muted,
                13,
              ),
            ),
          ),
      )
    }
    if (leader && width < 610) {
      const { plan: p, telemetry: v } = leader.frame
      root.child(
        div()
          .text_color(muted)
          .text_size(12)
          .child(
            leader.team.name +
              " · " +
              p.name +
              " · " +
              p.style +
              " · " +
              p.form +
              "   " +
              p.compound +
              " " +
              v.tyre +
              "°C   刹车 " +
              v.brakeTemp +
              "°C   引擎 " +
              v.engine +
              "°C",
          ),
      )
    }
    const bar = h_flex()
      .w_full()
      .items_center()
      .gap(7)
      .child(div().w(4).h(14).bg(red))
      .child(heading("AGENTS   /   " + data.length, ink, 11))
      .child(spacer())
    if (timing)
      bar
        .child(label("点车号跟车   ·   上圈 / 最快圈   ·   分段进度", muted, 12))
        .children(sectors.map((c, i) => heading("S" + (i + 1), c, 10).w(32)))
    if (w > 450) bar.child(label("状态            持续时间", muted, 11).w(145))
    root.child(bar)
    const list = v_flex().id("standings").flex_1().w_full().gap(2).overflow_y_scrollbar()
    if (!data.length) list.child(label("等待 Agent 上线", muted))
    for (const [index, a] of data.entries()) {
      const frame = a.frame,
        car = frame?.car,
        driver = pilot(a.address, assignments.get(a.address))
      const row = h_flex()
        .id("driver-" + a.address)
        .flex_none()
        .w_full()
        .h(37)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(2)
        .bg(a.status === "working" ? "#2c2c33" : index % 2 ? "#1e1e26" : "#101016")
        .cursor_pointer()
        .hover((s) => s.bg(panelGray))
        .on_click(() => focus(a))
        .child(
          h_flex()
            .id("follow-" + a.address)
            .tooltip(
              "跟车 · " +
                a.address +
                " · " +
                a.team.name +
                " · " +
                driver.fullName +
                (driver.last ? " · 历史车手 · 最后参赛 " + driver.last.slice(0, 4) : "") +
                " / " +
                driver.style,
            )
            .on_click((event, cx) => {
              cx.stop_propagation()
              this.follow = a.address
              cx.notify()
            })
            .w(48)
            .h(23)
            .bg(a.color)
            .rounded(3)
            .items_center()
            .justify_center()
            .child(heading(a.tag, a.team.lightText ? ink : black, 12)),
        )
        .when(w >= 1020, (el) => el.child(label(a.team.name, ink, 13).w(106).font_semibold()))
        .child(
          div()
            .flex_1()
            .truncate()
            .text_size(14)
            .font_semibold()
            .text_color(ink)
            .child(a.space_name + " / " + a.tab_name + (w > 1120 ? "   " + (a.title ?? "") : "")),
        )
      if (wide)
        row
          .child(
            label(
              driver.name +
                " · " +
                driver.style +
                " · " +
                (a.racing
                  ? frame.plan.form
                  : a.approaching
                    ? a.state === "BOXING"
                      ? "回站"
                      : "出站"
                    : a.status === "blocked"
                      ? "等待介入"
                      : a.status === "done"
                        ? "未读"
                        : "休息"),
              muted,
              12,
            ).w(165),
          )
          .child(label(a.racing ? "LAP " + frame.plan.number : "—", muted).w(55))
          .child(
            label(
              car?.last?.incident ? "无效圈" : lapText(car?.last?.time),
              car?.last?.incident ? red : ink,
              13,
            ).w(62),
          )
      if (w > 520)
        row.child(
          label(lapText(car?.best?.time), car?.best ? tones.done : muted, 13)
            .w(66)
            .font_semibold(),
        )
      if (timing) {
        const n = a.racing ? frame.telemetry.lights : 0
        for (let sector = 0; sector < 3; sector++) {
          const bar = h_flex().gap(2).w(32)
          for (let j = 0; j < 6; j++)
            bar.child(
              div()
                .w(3)
                .h(12)
                .rounded(1)
                .bg(sector * 6 + j < n ? sectors[sector] : "#47474f"),
            )
          row.child(bar)
        }
      }
      row
        .child(
          label(a.state, a.state === "BOXING" ? tones.done : tones[a.status], 12)
            .font_semibold()
            .w(67),
        )
        .child(label(clock(a.seconds), ink, 13).font_semibold().w(65))
      list.child(row)
    }
    return root.child(list)
  }
}
