"""Build offline maps and replay data from pinned GitHub datasets."""

import bisect, cmath, json, math, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).parent / "mods" / "f1"
MAP = "bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2"
TEL = "mzafram2001/f1-telemetry/63f8bc5837c5bc7b27abd5b7771f1c4aa2ab5686"
IDS = "au-1953 cn-2004 jp-1962 bh-2002 sa-2021 us-2022 it-1953 mc-1929 es-1991 ca-1978 at-1969 gb-1948 be-1925 hu-1986 nl-1948 it-1922 az-2016 sg-2008 us-2012 mx-1962 br-1940 us-2023 qa-2004 ae-2009".split()
NAMES = "墨尔本 上海 铃鹿 巴林 吉达 迈阿密 伊莫拉 摩纳哥 巴塞罗那 蒙特利尔 奥地利 银石 斯帕 匈牙利 赞德福特 蒙扎 巴库 新加坡 奥斯汀 墨西哥城 圣保罗 拉斯维加斯 卢赛尔 阿布扎比".split()
COLORS = ["#ff3932", "#479dff", "#ffd600"]


def fetch(path):
    with urllib.request.urlopen(
        "https://raw.githubusercontent.com/" + path, timeout=30
    ) as r:
        return r.read()


def normalized(coords):
    center = sum(coords) / len(coords)
    rms = math.sqrt(sum(abs(x - center) ** 2 for x in coords) / len(coords))
    return [(x - center) / rms for x in coords]


def register(coords, trace):
    # Align longitude-corrected geometry against recorded XY, allowing a
    # rotated coordinate system, either direction and an offset start line.
    factor = math.cos(math.radians(coords[0][1]))
    path = [complex(x * factor, y) for x, y in coords]
    assert path[0] == path[-1]
    distances = [0]
    for a, b in zip(path, path[1:]):
        distances.append(distances[-1] + abs(a - b))

    def point(fraction):
        d = fraction % 1 * distances[-1]
        i = bisect.bisect_right(distances, d)
        a, b = path[i - 1 : i + 1]
        return a + (b - a) * (d - distances[i - 1]) / (distances[i] - distances[i - 1])

    observed = normalized([complex(x, y) for x, y in zip(trace["X"], trace["Y"])])
    samples = [round(x * 1000) for x in trace["Distance_Pct"]]
    table = [point(i / 100000) for i in range(0, 100000, 100)]

    def fit(k, sign):
        model = normalized([table[(k + sign * round(x / 100)) % 1000] for x in samples])
        return abs(sum(a * b.conjugate() for a, b in zip(model, observed))) / len(model)

    score, k, sign = max((fit(i, s), i, s) for s in [1, -1] for i in range(1000))
    print(round(score, 4), k, sign, flush=True)
    assert score > 0.96, score
    return [point((k + sign * i) / 1000) for i in range(1001)]


def project(route, extra):
    # Choose an orientation that fits a wide panel, preserving aspect ratio.
    def candidate(i):
        rot = cmath.exp(1j * i * math.pi / 180)
        pp = [(p * rot).conjugate() for p in route]
        xs = [p.real for p in pp]
        ys = [p.imag for p in pp]
        scale = min(542 / (max(xs) - min(xs)), 250 / (max(ys) - min(ys)))
        center = complex(max(xs) + min(xs), max(ys) + min(ys)) / 2
        return scale, center, pp, rot

    scale, center, pp, rot = max(
        (candidate(i) for i in range(-90, 90, 2)), key=lambda x: x[0]
    )

    def screen(z):
        return complex(292, 148) + (z - center) * scale

    return [screen(p) for p in pp], [screen((p * rot).conjugate()) for p in extra]


# Ordered OSM way IDs and geographic coordinates, bundled under ODbL.
LANES = json.loads((ROOT / "pit-lanes.json").read_text())["rounds"]


def geometry(r, coords, trace):
    centerline = register(coords, trace)
    factor = math.cos(math.radians(coords[0][1]))
    lane = [complex(x * factor, y) for x, y in LANES[str(r)]["coords"]]
    route, lane = project(centerline, lane)
    entry, exit = [
        min(range(1000), key=lambda j: abs(route[j] - p)) for p in (lane[0], lane[-1])
    ]
    assert 0 < (exit - entry) % 1000 < 350
    assert max(abs(route[entry] - lane[0]), abs(route[exit] - lane[-1])) < 5
    lane[0], lane[-1] = route[entry], route[exit]

    # Uniform distance samples for constant pit-limiter speed.
    ds = [0]
    for a, b in zip(lane, lane[1:]):
        ds.append(ds[-1] + abs(b - a))

    def interpolate(d):
        i = bisect.bisect_right(ds, d)
        return lane[i - 1] + (lane[i] - lane[i - 1]) * (d - ds[i - 1]) / (
            ds[i] - ds[i - 1]
        )

    lane = [interpolate(ds[-1] * i / 100) for i in range(100)] + [lane[-1]]
    return route, lane, entry, exit


def build(r):
    session = "race" if r == 17 else "qualifying"
    d = json.loads(fetch(f"{TEL}/data/2025/round_{r:02d}/{session}.json"))
    circuit = d["Meta"]["Circuit"]
    driver = d["Session_Summary"]["Fastest_Lap_Driver"]
    p = next(a for a in d["Drivers"] if a["Driver_Code"] == driver)
    lap = next(a for a in p["Laps"] if a["Lap"] == p["Fastest_Lap_Number"])
    splits = [lap[f"S{i}_Sec"] for i in range(1, 4)]
    duration = p["Fastest_Lap_Sec"]
    assert abs(sum(splits) - duration) < 0.002
    t = p["Fastest_Lap_Trace"]
    assert (
        t["Samples"] == 100
        and t["Distance_Pct"][0] == 0
        and t["Distance_Pct"][-1] == 100
    )
    route, lane, entry, exit = geometry(r, geo[IDS[r - 1]], t)

    # Integrate linearly interpolated speeds. The common time step and
    # km/h conversion cancel when normalizing to a full lap.
    speed = t["Speed_Kmh"]
    distance = [0.0]
    for a, b in zip(speed, speed[1:]):
        distance.append(distance[-1] + (a + b) / 2)

    def at(s):
        sample = s / duration * (len(speed) - 1)
        i = min(len(speed) - 2, int(sample))
        u = sample - i
        d = distance[i] + u * (speed[i] + u * (speed[i + 1] - speed[i]) / 2)
        return round(d / distance[-1] * (len(route) - 1))

    cuts = [0, at(splits[0]), at(sum(splits[:2])), 1000]
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="680" viewBox="0 0 800 340">'
    ]

    def stroke(points, width, color):
        xy = " ".join(f"{v.real:.1f},{v.imag:.1f}" for v in points)
        svg.append(
            f'<polyline points="{xy}" fill="none" stroke-linejoin="round" stroke-width="{width}" stroke="{color}"/>'
        )

    stroke(route, 14, "#62626b")
    stroke(route, 11, "#2c2c33")
    for c, a, b in zip(COLORS, cuts, cuts[1:]):
        stroke(route[a : b + 1], 3.8, c)
    points = " ".join(f"{v.real:.1f},{v.imag:.1f}" for v in lane)
    for color, width in [("#09090e", 6), ("#bec9d9", 3)]:
        svg.append(
            f'<path d="M{points}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round"/>'
        )
    for v, color in [(lane[0], "#cf8bff"), (lane[-1], "#47e48d")]:
        svg.append(
            f'<circle cx="{v.real:.1f}" cy="{v.imag:.1f}" r="4" fill="{color}"/>'
        )
    z = route[0]
    angle = math.degrees(cmath.phase(route[1] - route[-2]))
    svg.append(
        f'<g transform="translate({z.real:.1f} {z.imag:.1f}) rotate({angle:.2f})">'
    )
    for i in range(3):
        for j in range(6):
            color = ["white", "#09090e"][(i + j) % 2]
            svg.append(
                f'<rect x="{i*4-6}" y="{j*4-12}" width="4" height="4" fill="{color}"/>'
            )
    svg.append("</g></svg>")
    key = circuit["Id"]
    (ROOT / "maps" / f"{key}.svg").write_text("".join(svg))
    xy = [[round(z.real, 1), round(z.imag, 1)] for z in route]
    return dict(
        id=key,
        name=NAMES[r - 1],
        round=r,
        driver=driver,
        session=session,
        km=circuit["Length_Km"],
        lap=duration,
        splits=splits,
        xy=xy,
        pit=dict(
            entry=entry,
            exit=exit,
            ways=LANES[str(r)]["ways"],
            xy=[[round(z.real, 1), round(z.imag, 1)] for z in lane],
        ),
        distance=distance,
        speed=t["Speed_Kmh"],
        gear=t["Gear"],
        throttle=t["Throttle_Pct"],
        brake=t["Brake_Pct"],
    )


if __name__ == "__main__":
    (ROOT / "maps").mkdir(exist_ok=True)
    geo = {
        f["properties"]["id"]: f["geometry"]["coordinates"]
        for f in json.loads(fetch(MAP + "/f1-circuits.geojson"))["features"]
    }
    for repo in MAP, TEL:
        (ROOT / (repo.split("/")[1] + "-LICENSE.md")).write_bytes(
            fetch(repo + "/LICENSE.md")
        )
    with ThreadPoolExecutor(4) as pool:
        tracks = list(pool.map(build, range(1, 25)))
    (ROOT / "tracks.js").write_text(
        "export const tracks = "
        + json.dumps(tracks, ensure_ascii=False, separators=(",", ":"))
        + "\n"
    )
