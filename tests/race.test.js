import { test } from "node:test"
import assert from "node:assert/strict"
import {
  driverPool,
  assignDrivers,
  teams,
  clock,
  replay,
  splitCount,
  drivers,
} from "../mods/f1/race.js"
import { tracks } from "../mods/f1/tracks.js"
import { readFileSync } from "node:fs"
test("2025 calendar", () => {
  assert.equal(new Set(tracks.map((t) => t.id)).size, 24)
  assert.equal(tracks[16].session, "race")
  assert.equal(tracks[1].lap, 90.641)
})
for (const track of tracks)
  test(track.id, () => {
    const { lap, splits } = track
    assert.ok(
      readFileSync(
        new URL("../mods/f1/maps/" + track.id + ".svg", import.meta.url),
        "utf8",
      ).endsWith("</svg>"),
    )
    assert.ok(Math.abs(lap - splits.reduce((a, b) => a + b, 0)) < 0.001)
    assert.deepEqual(replay(track, 0), replay(track, lap))
    assert.deepEqual(track.xy[0], track.xy.at(-1))
    assert.equal(track.xy.length, 1001)
    for (const key of ["distance", "speed", "gear", "throttle", "brake"])
      assert.equal(track[key].length, 100)
    for (let i = 0; i < 100; i++) {
      const v = replay(track, (i * lap) / 100)
      assert.ok(v.speed > 0 && v.speed < 400 && v.gear >= 1 && v.gear <= 8)
      assert.ok([v.throttle, v.brake].every((n) => n >= 0 && n <= 100))
      assert.ok(v.xy[0] >= 0 && v.xy[0] < 580 && v.xy[1] >= 0 && v.xy[1] < 290)
    }
    // A complete sample must cover exactly its integrated share of the lap.
    for (let i = 0; i < 99; i++) {
      const start = replay(track, (i * lap) / 99)
      const end = replay(track, ((i + 1) * lap) / 99)
      const fraction = (i === 98 ? 1 : end.progress) - start.progress
      const expected = (track.speed[i] + track.speed[i + 1]) / 2 / track.distance.at(-1)
      assert.ok(Math.abs(fraction - expected) < 1e-9)
    }
    const svg = readFileSync(
      new URL("../mods/f1/maps/" + track.id + ".svg", import.meta.url),
      "utf8",
    )
    const segments = [...svg.matchAll(/points="([^"]+)"/g)].slice(2)
    for (const [i, seconds] of [splits[0], splits[0] + splits[1]].entries()) {
      const boundary = segments[i][1].split(" ").at(-1).split(",").map(Number)
      const v = replay(track, seconds)
      assert.deepEqual(boundary, track.xy[Math.round(v.progress * 1000)])
    }
    const at = (seconds) => splitCount({ status: "working", seconds }, track)
    assert.deepEqual(
      [0, splits[0], splits[0] + splits[1], lap - 0.01, lap].map(at),
      [1, 7, 13, 18, 1],
    )
    assert.equal(splitCount({ status: "idle", seconds: 11 }, track), 0)
  })
test("status, unknown times and time skew", () => {
  const rows = drivers(
    ["working", "blocked", "done", "idle"].map((status, i) => ({
      address: "t" + i,
      status,
      since: [0, null, 3000, 1000][i],
    })),
    2000,
    tracks[1],
  )
  assert.deepEqual(
    rows.map((r) => r.seconds),
    [null, 2, 0, 1],
  )
  assert.equal(clock(null), "—")
  assert.equal(clock(3601), "01:00:01")
  assert.equal(new Set(rows.map((r) => r.xy.join())).size, 4)
  assert.deepEqual(drivers([], 0), [])
})

test("Shanghai hairpin: braking, apex and acceleration on the rendered path", () => {
  const t = tracks[1]
  function travel(seconds) {
    const a = replay(t, seconds).xy,
      b = replay(t, seconds + 1).xy
    return Math.hypot(a[0] - b[0], a[1] - b[1])
  }
  const d = Array.from({ length: 12 }, (_, i) => travel(73 + i))
  assert.ok(d[0] > 4 * d[5])
  for (let i = 1; i <= 5; i++) assert.ok(d[i] < d[i - 1])
  for (let i = 6; i <= 10; i++) assert.ok(d[i] > d[i - 1])
  const a = { address: "t1", status: "working", since: 0 }
  const [row] = drivers([a], 78250, t)
  assert.deepEqual(row.xy, replay(t, 78.25).xy)
  assert.notDeepEqual(row.xy, replay(t, 78).xy)
  assert.equal(clock(row.seconds), "00:01:18")
})

test("2026 timing colors and team assignments persist across reorders and circuit switches", () => {
  const roster = Array.from({ length: 22 }, (_, i) => ({
    address: "a" + String(i).padStart(2, "0"),
    status: "idle",
  }))
  const first = assignDrivers(roster.slice(0, 11))
  assert.equal(teams.length, 11)
  assert.deepEqual(
    teams.map((t) => t.code),
    "MCL MER RBR FER WIL RB AMR HAA AUD ALP CAD".split(" "),
  )
  assert.equal(new Set(teams.map((t) => t.name)).size, 11)
  assert.equal(new Set(teams.map((t) => t.color)).size, 11)
  assert.equal(new Set([...first.values()].map((s) => s.team)).size, 11)
  const restored = JSON.parse(JSON.stringify([...first]))
  const next = assignDrivers(roster.slice().reverse(), restored)
  for (const [address, id] of first) assert.deepEqual(next.get(address), id)
  const entries = drivers(roster, 0, tracks[1], null, next)
  assert.equal(new Set(entries.map((d) => d.tag)).size, 22)
  for (const team of teams) {
    const pair = entries.filter((d) => d.team.name === team.name)
    assert.equal(pair.length, 2)
    assert.deepEqual(pair.map((d) => d.tag).sort(), [team.code + "1", team.code + "2"])
    assert.ok(pair.every((d) => d.color === team.color))
  }
  const changed = roster.slice(1).map((a) => ({ ...a, status: "blocked" }))
  changed.push({ address: "a-1", status: "idle" })
  const other = assignDrivers(changed, next)
  assert.deepEqual(other.get("a-1"), next.get("a00"))
  for (const d of drivers(changed, 0, tracks[7], null, other)) {
    if (next.has(d.address)) assert.equal(d.team, teams[next.get(d.address).team])
  }
})

test("only the 23rd live agent draws from history, with no duplicates after churn", () => {
  const list = Array.from({ length: 45 }, (_, i) => ({ address: String(i).padStart(3, "0") }))
  const seats = assignDrivers(list)
  const active = [...driverPool.values()].filter((p) => !p.last)
  assert.equal(active.length, 22)
  assert.equal(new Set([...seats.values()].map((s) => s.id)).size, list.length)
  for (const [i, a] of list.entries()) {
    const seat = seats.get(a.address)
    const driver = driverPool.get(seat.id)
    if (i < 22) {
      assert.equal(driver.last, undefined)
      assert.equal(driver.team, seat.team)
    } else assert.ok(driver.last)
  }
  const saved = JSON.parse(JSON.stringify([...seats]))
  assert.deepEqual(assignDrivers(list.slice().reverse(), saved), seats)
  const fewer = assignDrivers(list.slice(20, 42), saved)
  const ids = list.slice(20, 42).map((a) => fewer.get(a.address).id)
  assert.deepEqual(new Set(ids), new Set(active.map((p) => p.id)))
  const restored = assignDrivers(list, fewer)
  assert.equal(new Set(list.map((a) => restored.get(a.address).id)).size, list.length)
})
test("history weights use last start and favor recent drivers over many draws", () => {
  const list = Array.from({ length: 22 }, (_, i) => ({ address: "a" + i }))
  const seats = assignDrivers(list)
  let recent = 0
  for (let i = 0; i < 500; i++) {
    const guest = { address: "guest" + i }
    const seat = assignDrivers([...list, guest], seats).get(guest.address)
    const p = driverPool.get(seat.id)
    assert.ok(p.last)
    if (p.last >= "2010") recent++
  }
  assert.ok(recent > 350)
  const history = [...driverPool.values()].filter((p) => p.last)
  assert.ok(history.some((x) => x.last.startsWith("1950")))
  for (let i = 1; i < history.length; i++) {
    assert.ok(history[i].weight > 0)
    assert.ok(history[i].weight <= history[i - 1].weight)
  }
})
