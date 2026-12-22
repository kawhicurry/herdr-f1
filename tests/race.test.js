import { test } from "node:test"
import assert from "node:assert/strict"
import { clock, replay, splitCount, drivers } from "../mods/f1/race.js"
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
      readFileSync(new URL("../mods/f1/maps/" + track.id + ".svg", import.meta.url), "utf8").endsWith(
        "</svg>",
      ),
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
    const svg = readFileSync(new URL("../mods/f1/maps/" + track.id + ".svg", import.meta.url), "utf8")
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
