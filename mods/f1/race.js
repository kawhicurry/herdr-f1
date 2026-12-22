import { currentGrid, historyGrid } from "./drivers.js"

// OpenF1 driver timing feed, 2026 Abu Dhabi GP (session 11436).
// Codes are compact UI labels, separate from OpenF1 names and colors.
// Keep the order stable: each terminal's assignment stores the team index.
export const teams = [
  { name: "McLaren", code: "MCL", color: "#F47600" },
  { name: "Mercedes", code: "MER", color: "#00D7B6" },
  { name: "Red Bull Racing", code: "RBR", color: "#4781D7" },
  { name: "Ferrari", code: "FER", color: "#ED1131", lightText: true },
  { name: "Williams", code: "WIL", color: "#1868DB", lightText: true },
  { name: "Racing Bulls", code: "RB", color: "#6C98FF" },
  { name: "Aston Martin", code: "AMR", color: "#229971" },
  { name: "Haas F1 Team", code: "HAA", color: "#9C9FA2" },
  { name: "Audi", code: "AUD", color: "#F50537", lightText: true },
  { name: "Alpine", code: "ALP", color: "#00A1E8" },
  { name: "Cadillac", code: "CAD", color: "#909090" },
]

export function random(seed) {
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

const current = currentGrid.map(([id, fullName, name, constructor]) => ({
  id,
  fullName,
  name,
  team: teams.findIndex((t) => t.name === constructor),
}))
const history = historyGrid.map(([id, fullName, name, last]) => ({
  id,
  fullName,
  name,
  last,
  weight: 2 ** ((Date.parse(last) - Date.UTC(2026, 11, 6)) / (365.2425 * 86400000 * 5)),
}))
export const driverPool = new Map([...current, ...history].map((p) => [p.id, p]))

function historicalPick(used, address) {
  const pool = history.filter((p) => !used.has(p.id))
  let draw = random("history/" + address)() * pool.reduce((n, p) => n + p.weight, 0)
  for (const p of pool) {
    draw -= p.weight
    if (draw < 0) return p
  }
}

// Reserve existing live seats first, then fill every vacancy on the
// current grid before keeping or drawing any guest drivers.
export function assignDrivers(list, saved = [], previousTeams = []) {
  const old = new Map(saved)
  const seats = new Map(old)
  const preferences = new Map(previousTeams)
  const counts = teams.map(() => 0)
  const used = new Set()
  const ordered = grid(list)
  const pending = new Set(ordered.map((a) => a.address))
  function reserve(address, person, team) {
    const prior = old.get(address)
    if (prior?.id !== person.id || prior.team !== team) seats.set(address, { id: person.id, team })
    counts[team]++
    used.add(person.id)
    pending.delete(address)
  }
  for (const address of pending) {
    const person = driverPool.get(old.get(address)?.id)
    if (person && !person.last && !used.has(person.id)) reserve(address, person, person.team)
  }
  // Promote existing guests before placing brand-new terminals.
  const queue = [...pending].sort((a, b) => Number(old.has(b)) - Number(old.has(a)))
  for (const address of queue) {
    const free = current.filter((p) => !used.has(p.id))
    if (!free.length) break
    const preferred = preferences.get(address)
    const team = free.some((p) => p.team === preferred)
      ? preferred
      : counts.indexOf(Math.min(...counts))
    const choices = free.filter((p) => p.team === team)
    const person = choices[Math.floor(random("seat/" + address)() * choices.length)]
    reserve(address, person, team)
  }
  for (const address of pending) {
    const seat = old.get(address)
    const person = driverPool.get(seat?.id)
    if (person?.last && !used.has(person.id) && teams[seat.team])
      reserve(address, person, seat.team)
  }
  for (const address of pending) {
    const team = counts.indexOf(Math.min(...counts))
    const person = historicalPick(used, address)
    // Keep displaying terminals even if every historical driver is in use.
    reserve(address, person ?? { id: null }, team)
  }
  return seats
}

export const order = ["blocked", "working", "done", "idle"]
export const raceStatus = {
  working: "ON TRACK",
  done: "BOXING",
  idle: "IN PIT",
  blocked: "STOPPED",
}

// Reference times are in seconds. Trips use wall-clock milliseconds.
function length(points, distances) {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    distances?.push(total)
  }
  return total
}
export function grid(list) {
  return list.slice().sort((a, b) => a.address.localeCompare(b.address))
}
function bayX(index, count) {
  return 70 + (index + 0.5) * (660 / Math.max(10, count))
}
const gates = new WeakMap()
function gatesFor(track) {
  if (!gates.has(track)) {
    const refAt = (k) => {
      let lo = 0,
        hi = track.lap
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2
        if (replay(track, mid).progress < k / (track.xy.length - 1)) lo = mid
        else hi = mid
      }
      return (lo + hi) / 2
    }
    const distances = [0]
    const km = (track.km * length(track.pit.xy, distances)) / length(track.xy)
    const limit = track.id === "monaco" ? 60 : 80
    gates.set(track, {
      entry: refAt(track.pit.entry),
      exit: refAt(track.pit.exit),
      distances,
      limit,
      laneMs: (km * 3600000) / limit,
    })
  }
  return gates.get(track)
}
const stopMs = 1800,
  pace = 0.9
const forward = (a, b, lap) => (b - a + lap) % lap
// Queue rather than interrupt a short stint or a rapid restart. Reading
// an already completed terminal leaves this sequence untouched.
export function updateTrips(track, car, a, now, ref, wasRunning, index, count) {
  const status = a.status
  const blocked = status === "blocked"
  const working = status === "working" && a.since != null
  const prev = car.activity ?? (wasRunning ? "working" : "idle")
  if (status === prev && car.activity != null) return false
  let trips = (car.trips ?? []).filter((t) => t.laneMs != null)
  const at =
    car.activity == null && !wasRunning
      ? now
      : Math.min(now, Math.max(a.since ?? now, car.observed ?? 0))
  if (car.hold != null) {
    const shift = Math.max(0, at - car.hold)
    trips = trips.map((t) => ({ ...t, start: t.start + shift, end: t.end + shift }))
    delete car.hold
  }
  trips = trips.filter((t) => t.end > at)
  let start = Math.max(at, trips[trips.length - 1]?.end ?? 0)
  const gate = gatesFor(track)
  const slot = (bayX(index, count) - 40) / 720
  const laneMs = stopMs + Math.ceil(gate.laneMs * (working ? 1 - slot : slot))
  if (blocked) {
    car.hold = at
  } else if (working) {
    if (prev !== "blocked" && prev !== "working") {
      const gap = forward(gate.exit, ref, track.lap)
      trips.push({ kind: "out", start, end: start + laneMs + (gap * 1000) / pace, laneMs, slot })
    }
  } else if (prev === "working" || prev === "blocked") {
    const last = trips[trips.length - 1]
    if (last?.kind !== "in") {
      // A short job still clears the exit. Return from the actual position,
      // without chasing the finish line or skipping the rest of the circuit.
      if (last?.kind === "out") {
        start = Math.max(at, last.start + last.laneMs)
        trips[trips.length - 1] = { ...last, end: start }
        ref = gate.exit + ((start - last.start - last.laneMs) * pace) / 1000
      }
      const gap = forward(ref % track.lap, gate.entry, track.lap)
      trips.push({
        kind: "in",
        start,
        end: start + (gap * 1000) / pace + laneMs,
        ref,
        laneMs,
        slot,
      })
    }
  }
  car.activity = status
  car.observed = now
  car.trips = trips
  return true
}
function point(points, distances, f) {
  const target = f * distances[distances.length - 1]
  let i = 0
  while (i < points.length - 2 && distances[i + 1] < target) i++
  const u = (target - distances[i]) / (distances[i + 1] - distances[i])
  return points[i].map((v, k) => v + (points[i + 1][k] - v) * u)
}
// Measure time away from the stall, reversing the same motion on entry.
// A linear speed ramp spends the existing time allowance on braking.
// Very short lanes use a power curve so even the first stall respects the limiter.
function stallMotion(ms, duration) {
  const run = duration - stopMs
  if (ms >= 2 * stopMs) return { fraction: (ms - stopMs) / run, speed: 1 }
  if (run < stopMs) {
    const u = ms / duration
    const speed = u ** (stopMs / run)
    return { fraction: u * speed, speed }
  }
  const speed = ms / (2 * stopMs)
  return { fraction: (ms * speed) / (2 * run), speed }
}

export function pitPosition(track, frame, now, bay, parked, stride = 66) {
  const car = frame?.car
  const time = car?.hold ?? now
  const trip = car?.trips?.find((t) => t.laneMs != null && time >= t.start && time < t.end)
  if (!trip) {
    if (parked) return { xy: bay, garage: bay, phase: "parked" }
    return { xy: frame?.telemetry.xy ?? track.xy[0], phase: "track" }
  }
  const out = trip.kind === "out"
  const t = time - trip.start,
    duration = trip.end - trip.start
  const { laneMs, slot } = trip
  const laneTime = out ? t : t - (duration - laneMs)
  if ((out && laneTime < laneMs) || (!out && laneTime >= 0)) {
    const away = Math.max(0, Math.min(laneMs, out ? laneTime : laneMs - laneTime))
    const motion = stallMotion(away, laneMs)
    const f = out ? slot + (1 - slot) * motion.fraction : slot * (1 - motion.fraction)
    const edge = out ? 760 : 40
    const dx = (edge - bay[0]) * motion.fraction
    // Shift sideways while still moving forward. Both ends of the S bend
    // are tangent to the lane, with zero curvature at the joins.
    const span = Math.min(55, stride, Math.abs(edge - bay[0]))
    const u = Math.min(1, Math.abs(dx) / span)
    const blend = u ** 3 * (10 + u * (6 * u - 15))
    return {
      phase: out ? "pit-out" : "pit-in",
      xy: point(track.pit.xy, gatesFor(track).distances, f),
      speed: car.hold != null ? 0 : Math.round(gatesFor(track).limit * motion.speed),
      garage: [bay[0] + dx, bay[1] + (294 - bay[1]) * blend],
    }
  }
  const ref = out
    ? gatesFor(track).exit + ((t - laneMs) * pace) / 1000
    : trip.ref + (t * pace) / 1000
  const v = replay(track, ref)
  return {
    phase: out ? "out-lap" : "in-lap",
    xy: v.xy,
    speed: car.hold != null ? 0 : Math.round(v.speed * pace),
  }
}
export function clock(n) {
  if (n === null) return "—"
  n = Math.floor(n)
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":")
}
export function drivers(list, now, track, frames, assignments = assignDrivers(list)) {
  const stride = 660 / Math.max(10, list.length)
  const totals = teams.map(() => 0)
  const seen = teams.map(() => 0)
  for (const a of list) totals[assignments.get(a.address).team]++
  return grid(list)
    .map((a, i) => {
      const index = assignments.get(a.address).team
      const team = teams[index]
      const tag = team.code + (totals[index] > 1 ? ++seen[index] : "")
      const seconds = a.since == null ? null : Math.max(0, (now - a.since) / 1000)
      const frame = frames?.get(a.address)
      const bay = [bayX(i, list.length), 320]
      const parked = a.status === "idle" || a.status === "done"
      const pos = pitPosition(track, frame, now, bay, parked, stride)
      if (!frame && a.status === "working") pos.xy = replay(track, seconds ?? 0).xy
      const approaching = pos.phase !== "parked" && pos.phase !== "track" && a.status !== "blocked"
      const state =
        a.status === "blocked"
          ? raceStatus.blocked
          : a.status === "done" || pos.phase === "pit-in" || pos.phase === "in-lap"
            ? "BOXING"
            : pos.phase === "pit-out"
              ? "PIT OUT"
              : pos.phase === "out-lap"
                ? "OUT LAP"
                : raceStatus[a.status]
      return {
        ...a,
        seconds,
        ...pos,
        bay,
        stride,
        approaching,
        state,
        tag,
        team,
        color: team.color,
      }
    })
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.seconds - a.seconds)
}

export const sectors = ["#ff3932", "#479dff", "#ffd600"]

export function replay(track, seconds) {
  const { speed, distance, xy } = track
  const sample = ((seconds % track.lap) / track.lap) * (speed.length - 1)
  const i = Math.min(speed.length - 2, Math.floor(sample))
  const j = Math.round(sample)
  const u = sample - i
  const velocity = speed[i] + (speed[i + 1] - speed[i]) * u
  // Integral of this partial sample, on the same scale as the prefix sums.
  const traveled = distance[i] + ((speed[i] + velocity) * u) / 2
  const progress = traveled / distance[distance.length - 1]
  const index = progress * (xy.length - 1)
  const k = Math.min(xy.length - 2, Math.floor(index))
  return {
    xy: xy[k].map((x, axis) => x + (xy[k + 1][axis] - x) * (index - k)),
    progress,
    speed: Math.round(velocity),
    gear: track.gear[j],
    brake: track.brake[j],
    throttle: track.throttle[j],
  }
}

export function splitCount(a, track) {
  if (a.status !== "working" || a.seconds === null) return 0
  let remaining = a.seconds % track.lap
  for (let i = 0; i < 3; i++) {
    if (remaining + 1e-8 < track.splits[i])
      return i * 6 + 1 + Math.floor((remaining * 6) / track.splits[i])
    remaining = Math.max(0, remaining - track.splits[i])
  }
  return 18
}
