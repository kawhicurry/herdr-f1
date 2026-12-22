// All lap times are integer milliseconds. A lap is reproducible from the
// circuit, terminal, lap number and start instant persisted by the sidebar.
import { calls } from "./radio.js"
import { grid, replay, updateTrips } from "./race.js"

function random(seed) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return () => {
    h = (Math.imul(1664525, h) + 1013904223) >>> 0
    return h / 4294967296
  }
}
const pilots =
  "Nova Kai Echo Leon Aria Mika Luna Hugo Vega Axel Eden Remy Nico Zora Finn Cleo Enzo Iris Theo Luca Jade Rio".split(
    " ",
  )
const styles = ["激进", "均衡", "保胎", "晚刹"]
const pick = (items, r) => items[Math.floor(r() * items.length)]
export function pilot(id) {
  const r = random("driver/" + id)
  return { name: pick(pilots, r), style: pick(styles, r) }
}
export function weather(track, now) {
  const r = random(track.id + "/" + Math.floor(now / 180000))
  const sky = pick(["晴", "晴", "晴", "多云", "多云", "阴", "小雨", "大雨"], r)
  const wet = sky === "大雨" ? 2 : sky === "小雨" ? 1 : 0
  const air = Math.round(16 + 14 * r() + (sky === "晴" ? 5 : 0) - wet * 2)
  return { sky, wet, air, road: air + Math.round((sky === "晴" ? 14 : wet ? 1 : 6) + r() * 4) }
}
export function planLap(track, id, number, start) {
  const r = random([track.id, id, number, start].join("/"))
  const { name, style } = pilot(id)
  const climate = weather(track, start)
  const { wet, road, air } = climate
  const push = style === "激进",
    late = style === "晚刹",
    save = style === "保胎"
  const form = pick(["专注", "稳定", "稳定", "疲劳", "巅峰"], r)
  const wear = Math.round(((number - 1) % 6) * (save ? 9 : push ? 16 : 13) + r() * 5)
  const tyre = Math.round(
    87 + (road - 30) * 0.47 + wear * 0.11 + (push ? 6 : save ? -3 : 0) + r() * 6 - wet * 6,
  )
  const engine = Math.round(90 + 0.46 * (air - 18) + r() * 8 + (push ? 5 : 0))
  const brake = Math.round(365 + road * 2 + r() * 95 + (late ? 125 : 0))
  const compound = wet === 2 ? "全雨" : wet ? "半雨" : save ? "硬胎" : push ? "软胎" : "中性"
  const risk =
    0.045 + wet * 0.055 + (push || late ? 0.045 : 0) + wear / 1500 + (form === "疲劳" ? 0.06 : 0)
  const incident =
    r() < risk
      ? {
          type: pick(["锁死", "冲出赛道", "打滑", "碰撞"], r),
          sector: Math.floor(r() * 3),
          loss: Math.round(1800 + 8000 * r()),
        }
      : null
  const heat =
    Math.abs(tyre - (wet ? 76 : 94)) * 0.0007 +
    Math.max(0, engine - 103) * 0.002 +
    Math.max(0, brake - 570) * 0.00017
  const pace =
    1.002 +
    wet * 0.062 +
    heat +
    wear * 0.00023 +
    { 疲劳: 0.024, 稳定: 0.008, 专注: 0, 巅峰: -0.008 }[form] +
    (push ? -0.009 : save ? 0.005 : 0)
  const splits = track.splits.map(
    (s, i) =>
      Math.round(s * 1000 * (pace + (r() - 0.5) * 0.018 + (late && i === 2 ? -0.012 : 0))) +
      (incident?.sector === i ? incident.loss : 0),
  )
  return {
    number,
    start,
    name,
    style,
    form,
    climate,
    wear,
    tyre,
    engine,
    brake,
    compound,
    incident,
    splits,
    time: splits.reduce((a, b) => a + b, 0),
  }
}
export function lapText(ms) {
  if (ms == null) return "—"
  return Math.floor(ms / 60000) + ":" + ((ms % 60000) / 1000).toFixed(3).padStart(6, "0")
}
export const sectorText = (ms) => (ms == null ? "—" : (ms / 1000).toFixed(3))

// Convert variable sector durations back to the reference lap's clock so the
// car crosses each painted sector line at its own recorded time.
export function sample(track, plan, elapsed) {
  let base = 0,
    i = 0
  while (i < 2 && elapsed >= plan.splits[i]) {
    elapsed -= plan.splits[i]
    base += track.splits[i++]
  }
  const fraction = Math.min(1, elapsed / plan.splits[i])
  const ref = base + fraction * track.splits[i]
  const v = replay(track, ref)
  const event = plan.incident?.sector === i ? plan.incident : null
  return {
    ...v,
    ref,
    sector: i,
    event,
    lights: 6 * i + 1 + Math.min(5, Math.floor(fraction * 6)),
    speed: Math.round((v.speed * track.splits[i] * 1000) / plan.splits[i]),
    tyre: plan.tyre + Math.round(v.throttle * 0.035 - v.speed / 90),
    brakeTemp: plan.brake + Math.round(v.brake * 3.6 - v.speed * 0.36),
    engine: plan.engine + Math.round(v.throttle * 0.06 - v.speed * 0.015),
  }
}
function finish(car, plan) {
  const lap = {
    number: plan.number,
    time: plan.time,
    splits: plan.splits,
    sky: plan.climate.sky,
    incident: plan.incident?.type ?? null,
  }
  car.last = lap
  car.recent = [lap, ...(car.recent ?? [])].slice(0, 10)
  car.count++
  if (!lap.incident) {
    if (!car.best || lap.time < car.best.time) car.best = lap
    car.pb = lap.splits.map((ms, i) => Math.min(car.pb?.[i] ?? Infinity, ms))
  }
}

// Checkpoints change only at start, pause, resume or a completed lap.
// Replaying a frame in both views cannot count the same lap twice.
export function advance(track, records, agents, now, pausing = false) {
  const slots = new Map(grid(agents).map((a, i) => [a.address, i]))
  const live = new Map(agents.map((a) => [a.address, a]))
  const next = [],
    frames = new Map()
  let changed = false
  const saved = new Map(records.map((c) => [c.id, c]))
  for (const id of new Set([...live.keys(), ...saved.keys()])) {
    const a = live.get(id),
      prev = saved.get(id)
    const active = a?.status === "working" && a.since != null
    if (!prev && !active) continue
    if (!a && prev.from == null) {
      next.push(prev)
      continue
    }
    const car = prev ? { ...prev } : { id, count: 0, elapsed: 0, start: now, from: null }
    const running = active && !pausing
    let plan = planLap(track, id, car.count + 1, car.start)
    if (car.from != null) {
      const same = active && a.since === car.since
      const stop = same ? now : Math.min(now, a?.since ?? car.from)
      let elapsed = car.elapsed + Math.max(0, stop - car.from)
      while (elapsed >= plan.time) {
        elapsed -= plan.time
        finish(car, plan)
        car.start = stop - elapsed
        plan = planLap(track, id, car.count + 1, car.start)
        changed = true
      }
      if (!same || !running || car.count !== prev.count) {
        car.from = same && running ? Math.max(now, car.from) : null
        car.elapsed = elapsed
        changed = true
      }
    }
    if (running && car.from == null) {
      car.from = now
      car.since = a.since
      if (!car.elapsed) {
        car.start = now
        plan = planLap(track, id, car.count + 1, now)
      }
      changed = true
    }
    next.push(car)
    if (a) {
      const elapsed = car.elapsed + (car.from == null ? 0 : Math.max(0, now - car.from))
      const telemetry = sample(track, plan, elapsed)
      if (
        !pausing &&
        updateTrips(
          track,
          car,
          a,
          now,
          telemetry.ref,
          prev?.from != null,
          slots.get(id),
          agents.length,
        )
      )
        changed = true
      // Freeze the timed lap until the car reaches its saved position.
      const last = car.trips?.[car.trips.length - 1]
      if (running && last?.kind === "out" && last.laneMs != null && last.end > car.from) {
        car.from = Math.ceil(last.end)
        changed = true
      }
      frames.set(id, { car, plan, elapsed, telemetry })
    }
  }
  return { changed, records: changed ? next : records, frames }
}

// Gate urgent calls first. Normal topics compete by weight; within a topic
// every transcript gets the same chance regardless of the pool size.
function topicFor(plan, sector, r) {
  const wet = plan.climate.wet
  const weights = [
    ["pace", plan.form === "疲劳" ? 4 : 2],
    ["balance", plan.style === "晚刹" ? 5 : 3],
    ["manage", plan.style === "保胎" || plan.wear > 40 ? 6 : 1],
    [
      "push",
      wet || plan.wear >= 55 || plan.engine > 103 || plan.brake > 560 || plan.tyre >= 105
        ? 0
        : (plan.style === "激进" ? 6 : 2) + sector,
    ],
    ["rain", wet * 8],
    ["wear", plan.wear >= 55 ? 10 : 0],
    ["brakes", plan.brake > 560 ? 9 : 0],
    ["engine", plan.engine > 103 ? 9 : 0],
    ["hot", plan.tyre >= 105 ? 8 : 0],
  ]
  let draw = r() * weights.reduce((sum, [, w]) => sum + w, 0)
  for (const [topic, w] of weights) {
    draw -= w
    if (draw < 0) return topic
  }
  return "pace"
}

const incidentLabels = { 锁死: "Lock-up", 冲出赛道: "Off track", 打滑: "Slide", 碰撞: "Contact" }

export function radio(frame, driver) {
  const { plan, telemetry: v, car } = frame
  const phase = driver?.status === "blocked" ? "blocked" : (driver?.phase ?? "track")
  const transit = phase !== "track"
  const key = transit ? [phase, car.observed] : [plan.number, v.sector]
  const r = random(["tr", car.id, plan.start, ...key].join("/"))
  let topic,
    suffix = ""
  if (transit) topic = phase
  else if (v.event) {
    topic = v.event.type
    suffix =
      "  S" +
      (v.sector + 1) +
      " " +
      incidentLabels[topic] +
      " +" +
      sectorText(v.event.loss) +
      "s · Lap invalid"
  } else if (v.sector === 0 && car.last?.incident) topic = "reset"
  else if (v.sector === 0 && car.best && car.best.number === car.count) {
    topic = "best"
    suffix = "  " + lapText(car.best.time)
  } else topic = topicFor(plan, v.sector, r)
  const [, line] = pick(calls[topic], r)
  return line.replace("{name}", plan.name) + suffix
}
