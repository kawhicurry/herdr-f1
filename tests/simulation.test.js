import { test } from "node:test"
import assert from "node:assert/strict"
import { advance, planLap, sample, pilot, weather, lapText, radio } from "../mods/f1/simulation.js"
import { tracks } from "../mods/f1/tracks.js"
const track = tracks[1]
const t0 = 1797909600040
const car = { address: "t5c", since: t0, status: "working" }
const session = (state, ms, list = [car], stop = false) =>
  advance(track, state, list, t0 + ms, stop)
const launch = session([], 0).records
// Clock-only tests begin on the timing line after pit-out.
const onTrack = (list) =>
  list.map((a) => ({
    id: a.address,
    count: 0,
    elapsed: 0,
    start: t0,
    from: t0,
    since: a.since,
    activity: "working",
  }))
const start = onTrack([car])
const plan = planLap(track, car.address, 1, t0)

test("lap and individual sector records survive JSON restore without double counting", () => {
  const { time, splits } = plan
  assert.equal(plan.incident, null)
  const before = session(start, time - 1)
  assert.equal(before.changed, false)
  const first = session(start, time)
  const saved = JSON.parse(JSON.stringify(first.records))
  assert.deepEqual(saved[0].best.splits, splits)
  assert.equal(
    saved[0].best.time,
    splits.reduce((s, v) => s + v, 0),
  )
  assert.equal(session(saved, time).changed, false)
  assert.equal(first.frames.get(car.address).elapsed, 0)
  assert.equal(lapText(62003), "1:02.003")
  assert.equal(lapText(null), "—")
})
test("pause, blocked, idle and resumed work count only observed working milliseconds", () => {
  const stopped = session(start, 50000, [{ ...car, status: "blocked", since: t0 + 24999 }])
  assert.equal(stopped.records[0].elapsed, 24999)
  const idle = session(stopped.records, 60000, [{ ...car, status: "idle", since: t0 + 52000 }])
  assert.equal(idle.records[0].elapsed, 24999)
  assert.equal(idle.records[0].trips.at(-1).kind, "in")
  const live = { ...car, since: t0 + 60000 }
  const running = session(idle.records, 60000, [live])
  const finish = session(running.records, running.records[0].from - t0 + plan.time - 24999, [live])
  assert.equal(finish.records[0].count, 1)
  assert.deepEqual(finish.records[0].best.splits, plan.splits)
  assert.equal(finish.frames.get(car.address).elapsed, 0)
  assert.equal(session(start, 120000, []).records[0].count, 0)
  assert.equal(session([], 99999, [{ ...car, since: null }]).records.length, 0)
})
test("switching tracks freezes progress, saves separate records and resumes same plan", () => {
  const frozen = session(start, 45000, [car], true).records
  const other = advance(tracks[0], [], [car], t0 + 45000)
  const finished = advance(tracks[0], other.records, [car], t0 + 150000, true)
  assert.equal(finished.records[0].count, 0)
  const back = session(frozen, 150000)
  assert.equal(back.frames.get(car.address).elapsed, 45000)
  assert.equal(back.records[0].count, 0)
  assert.deepEqual(back.frames.get(car.address).plan, plan)
})
test("independent drivers, shared weather, invalid laps, PBs and ten-lap history", () => {
  const roster = [car, { ...car, address: "t5d" }]
  let state = session(onTrack(roster), 0, roster)
  const [a, b] = Array.from(state.frames.values())
  assert.deepEqual(a.plan.climate, b.plan.climate)
  assert.notDeepEqual(a.plan.splits, b.plan.splits)
  let valid = [],
    incidents = 0,
    now = 0
  for (let i = 0; i < 60; i++) {
    const f = state.frames.get(car.address)
    now += f.plan.time
    state = session(state.records, now, roster)
    const record = state.frames.get(car.address).car
    if (f.plan.incident) {
      incidents++
      assert.ok(record.last.incident)
      const offset = f.plan.splits.slice(0, f.plan.incident.sector).reduce((s, v) => s + v, 0)
      const message = radio({ ...f, telemetry: sample(track, f.plan, offset) })
      assert.match(message, /Lap invalid/)
    } else valid.push(record.last)
    assert.equal(record.best?.time, Math.min(...valid.map((v) => v.time)))
    assert.deepEqual(
      record.pb,
      [0, 1, 2].map((j) => Math.min(...valid.map((v) => v.splits[j]))),
    )
    assert.equal(record.recent.length, Math.min(i + 1, 10))
  }
  assert.ok(incidents > 0 && valid.length > 0)
  const caughtUp = session(session(onTrack(roster), 0, roster).records, now, roster)
  assert.deepEqual(
    caughtUp.frames.get(car.address).car.best,
    state.frames.get(car.address).car.best,
  )
  assert.equal(caughtUp.frames.get(car.address).car.count, 60)
})
test("all 24 reference sector lines and finish positions match the simulated clock", () => {
  for (const t of tracks) {
    const p = planLap(t, "driver", 3, t0)
    let ms = 0,
      ref = 0
    for (let i = 0; i < 3; i++) {
      const v = sample(t, p, ms)
      assert.equal(v.sector, i)
      assert.ok(Math.abs(v.ref - ref) < 1e-6)
      assert.ok(v.tyre > 0 && v.brakeTemp > 0 && v.engine > 0 && v.speed > 0)
      ms += p.splits[i]
      ref += t.splits[i]
    }
    assert.equal(ms, p.time)
    assert.ok(Math.abs(sample(t, p, ms).ref - t.lap) < 1e-6)
  }
})
test("driver identity, conditions and TR remain stable across redraws", () => {
  assert.deepEqual(pilot(car.address), pilot(car.address))
  const f = session(start, 1000).frames.get(car.address)
  assert.equal(radio(f), radio(session(start, 1100).frames.get(car.address)))
  const climates = new Set(
    Array.from({ length: 60 }, (_, i) => weather(track, t0 + i * 180000).sky),
  )
  assert.ok(climates.size >= 4)
})

import { drivers, pitPosition } from "../mods/f1/race.js"

test("local yellow freezes one car, peers keep racing, resume preserves lap", () => {
  const peer = { ...car, address: "t5d" }
  const yellow = { ...car, status: "blocked", since: t0 + 32345 }
  const init = session(onTrack([car, peer]), 0, [car, peer])
  const a = session(init.records, 33000, [yellow, peer])
  const b = session(a.records, 53000, [yellow, peer])
  const rows = (state, ms) => drivers([yellow, peer], t0 + ms, track, state.frames)
  const [stopped, moving] = rows(a, 33000)
  assert.equal(stopped.state, "STOPPED")
  assert.equal(moving.state, "ON TRACK")
  assert.deepEqual(stopped.xy, sample(track, plan, 32345).xy)
  assert.deepEqual(stopped.xy, rows(b, 53000)[0].xy)
  assert.notDeepEqual(moving.xy, rows(b, 53000)[1].xy)
  const resumed = session(b.records, 55000, [{ ...car, since: t0 + 55000 }, peer])
  assert.deepEqual(resumed.frames.get(car.address).telemetry.xy, stopped.xy)
})
test("unread car returns to pit lane on every circuit without earning laps; read parks with same since", () => {
  for (const t of tracks) {
    const init = advance(t, onTrack([car]), [car], t0)
    const done = { ...car, status: "done", since: t0 + 32000 }
    const a = advance(t, init.records, [done], done.since)
    const row = (agent, ms) => drivers([agent], ms, t, a.frames)[0]
    const first = row(done, done.since)
    assert.equal(first.state, "BOXING")
    assert.equal(first.approaching, true)
    assert.deepEqual(first.xy, a.frames.get(car.address).telemetry.xy)
    assert.notDeepEqual(row(done, done.since + 1000).xy, first.xy)
    const arrived = row(done, done.since + 180000)
    assert.equal(arrived.approaching, false)
    assert.deepEqual(arrived.xy, arrived.bay)
    const idle = { ...done, status: "idle" }
    const parked = row(idle, done.since + 180000)
    assert.equal(parked.state, "IN PIT")
    assert.deepEqual(parked.xy, arrived.bay)
    const result = advance(t, a.records, [idle], done.since + 180000)
    assert.equal(result.frames.get(car.address).elapsed, 32000)
    assert.equal(result.records[0].count, 0)
  }
})

test("every map connects the racing line to both ends of a mapped pit lane", () => {
  for (const t of tracks) {
    assert.ok(t.pit.ways.length)
    assert.deepEqual(t.pit.xy[0], t.xy[t.pit.entry])
    assert.deepEqual(t.pit.xy.at(-1), t.xy[t.pit.exit])
    for (const [x, y] of t.pit.xy) assert.ok(x >= 0 && x < 585 && y >= 0 && y < 284)
  }
})

test("quick finish, immediate read and immediate restart still visit the same garage in order", () => {
  for (const t of tracks) {
    let records = []
    const phases = [],
      other = { ...car, address: "t9", status: "idle" }
    let last
    for (let ms = 0; ms <= 360000; ms += 100) {
      const a =
        ms < 1000
          ? car
          : ms < 1100
            ? { ...car, status: "done", since: t0 + 1000 }
            : ms < 1600
              ? { ...car, status: "idle", since: t0 + 1000 }
              : { ...car, since: t0 + 1600 }
      const roster = [a, other],
        s = advance(t, records, roster, t0 + ms)
      if (s.changed) records = JSON.parse(JSON.stringify(s.records))
      const rows = drivers(roster, t0 + ms, t, s.frames)
      const d = rows.find((r) => r.address === car.address)
      assert.notDeepEqual(d.bay, rows.find((r) => r.address === other.address).bay)
      if (phases.at(-1) !== d.phase) phases.push(d.phase)
      if (last && last.phase !== "parked" && d.phase !== "parked")
        assert.ok(Math.hypot(d.xy[0] - last.xy[0], d.xy[1] - last.xy[1]) < 55, t.id + " " + ms)
      if (last?.phase === "pit-in" && d.phase === "pit-out")
        assert.ok(Math.abs(last.garage[1] - 320) < 4)
      last = d
    }
    assert.deepEqual(phases, ["pit-out", "in-lap", "pit-in", "pit-out", "out-lap", "track"], t.id)
  }
})
test("direct idle returns via lane; stopping in the pit freezes departure", () => {
  const stop = { ...car, status: "blocked", since: t0 + 1100 }
  const blocked = session(launch, 1200, [stop])
  const at = (state, ms, a) => drivers([a], t0 + ms, track, state.frames)[0]
  assert.deepEqual(at(blocked, 1200, stop).garage, at(blocked, 20500, stop).garage)
  const resumed = { ...car, since: t0 + 21000 }
  const live = session(blocked.records, 21000, [resumed])
  assert.deepEqual(at(live, 21000, resumed).garage, at(blocked, 1200, stop).garage)
  const idle = { ...car, status: "idle", since: t0 + 60000 }
  const home = session(live.records, 60000, [idle])
  assert.equal(at(home, 60000, idle).phase, "in-lap")
  assert.equal(at(home, 230000, idle).phase, "parked")
})

test("each of 24 cars leaves and returns to its own stall even when the race order changes", () => {
  const cars = Array.from({ length: 24 }, (_, i) => ({ ...car, address: "t" + i }))
  const initial = advance(track, [], cars, t0)
  const positions = (s, agents, ms) => drivers(agents, t0 + ms, track, s.frames)
  const grid = positions(initial, cars, 0)
  assert.equal(new Set(grid.map((d) => d.bay[0])).size, 24)
  for (const d of grid) {
    assert.equal(d.phase, "pit-out")
    assert.deepEqual(d.bay, d.garage)
  }
  const done = cars
    .slice()
    .reverse()
    .map((a, i) => ({ ...a, status: i % 2 ? "idle" : "done", since: t0 + 40000 + i }))
  const closed = advance(track, initial.records, done, t0 + 41000)
  for (const d of positions(closed, done, 41000)) assert.equal(d.phase, "in-lap")
  for (const d of positions(closed, done, 210000)) {
    assert.equal(d.phase, "parked")
    assert.deepEqual(d.garage, grid.find((a) => a.address === d.address).bay)
  }
})

test("wall-clock map displacement respects the limiter and never fast-forwards connecting laps", () => {
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  for (const t of tracks) {
    const kmPerPixel = t.km / t.xy.slice(1).reduce((n, p, i) => n + distance(t.xy[i], p), 0)
    const first = advance(t, [], [car], t0)
    const frame = first.frames.get(car.address)
    const out = frame.car.trips[0]
    const finish = Math.ceil(out.end) + 20000
    const done = { ...car, status: "done", since: finish }
    const closed = advance(t, first.records, [done], finish).frames.get(car.address)
    assert.equal(closed.elapsed, 20000)
    const limit = t.id === "monaco" ? 60 : 80
    const phases = new Set()
    for (const [f, r] of [
      [frame, out],
      [closed, closed.car.trips.at(-1)],
    ]) {
      let prev
      for (let ms = r.start; ms < r.end; ms += 250) {
        const pos = pitPosition(t, f, ms, [103, 320], false)
        phases.add(pos.phase)
        if (prev) {
          const speed = distance(pos.xy, prev.xy) * kmPerPixel * 14400
          const lane = pos.garage && prev.garage
          assert.ok(speed <= (lane ? limit + 0.001 : 360), t.id + " " + pos.phase + " " + speed)
        }
        prev = pos
      }
    }
    assert.equal(phases.size, 4)
  }
})

test("cars steer into and out of the stall while rolling, slowing to rest", () => {
  for (const count of [1, 24]) {
    const cars = Array.from({ length: count }, (_, i) => ({ ...car, address: "car" + i }))
    const initial = advance(track, [], cars, t0)
    const done = cars.map((a) => ({ ...a, status: "done", since: t0 + 200000 }))
    const closed = advance(track, initial.records, done, t0 + 200000)
    for (const d of drivers(cars, t0, track, initial.frames)) {
      for (const [state, out] of [
        [initial, true],
        [closed, false],
      ]) {
        const frame = state.frames.get(d.address)
        const trip = frame.car.trips.at(-1)
        let previous,
          turns = 0
        for (let ms = 1; ms < trip.laneMs; ms += 100) {
          const now = out ? trip.start + ms : trip.end - ms
          const pos = pitPosition(track, frame, now, d.bay, false, d.stride)
          const [x, y] = pos.garage
          if (!previous) {
            assert.equal(pos.speed, 0)
            assert.ok(Math.hypot(x - d.bay[0], y - d.bay[1]) < 0.01)
          } else {
            const [px, py] = previous.garage
            assert.ok(out ? x > px : x < px)
            assert.ok(y <= py + 1e-8)
            assert.ok(pos.speed >= previous.speed)
            if (y > 295 && y < 319) turns++
          }
          previous = pos
        }
        assert.ok(turns >= 3)
        assert.equal(previous.garage[1], 294)
      }
    }
  }
})

import { calls } from "../mods/f1/radio.js"
test("TR weights wet conditions, samples each line and stays stable across renders", () => {
  const base = session(start, 1000).frames.get(car.address)
  const rain = new Set(calls.rain.map(([, line]) => line))
  const hits = [0, 0, 0]
  const distinct = new Set()
  for (let wet = 0; wet <= 2; wet++) {
    for (let i = 0; i < 1000; i++) {
      const f = {
        ...base,
        car: { ...base.car, id: "radio" + i },
        plan: {
          ...base.plan,
          climate: { wet },
          wear: 0,
          brake: 420,
          engine: 95,
          tyre: 91,
          style: "均衡",
          form: "稳定",
        },
      }
      const msg = radio(f)
      assert.equal(msg, radio(f))
      if (rain.has(msg)) {
        hits[wet]++
        distinct.add(msg)
      }
    }
  }
  assert.equal(hits[0], 0)
  assert.ok(hits[1] > 400 && hits[2] > hits[1] + 80)
  assert.equal(distinct.size, rain.size)
})
test("TR prioritizes the followed car's transit, stop and incident over ordinary chatter", () => {
  const f = session(start, 1000).frames.get(car.address)
  for (const phase of ["pit-in", "pit-out", "out-lap", "in-lap", "blocked"]) {
    const msg = radio(f, { phase, status: phase === "blocked" ? "blocked" : "working" })
    assert.ok(calls[phase].some(([, text]) => msg === text.replace("{name}", f.plan.name)))
  }
  for (const type of ["锁死", "碰撞", "打滑", "冲出赛道"]) {
    const msg = radio({ ...f, telemetry: { ...f.telemetry, event: { type, loss: 2300 } } })
    assert.match(msg, /S1 (Lock-up|Off track|Slide|Contact) \+2\.300s · Lap invalid/)
    assert.doesNotMatch(msg, /\p{Script=Han}/u)
  }
})

test("all TR calls use English speaker labels and dialogue", () => {
  for (const [, line] of Object.values(calls).flat()) {
    assert.match(line, /^(ENG|DRV): /)
    assert.doesNotMatch(line, /\p{Script=Han}/u)
  }
})
