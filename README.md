<h1 align="center">Herdr F1</h1>

<p align="center">Turn your Herdr agents into a live race. Click a car to jump to its terminal.</p>

<p align="center"><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a></p>

Herdr F1 runs offline inside Herdr Desktop. Each agent gets a car on one of 24 circuits. A purple ring means a result is unread. A flashing yellow flag means an agent is blocked.

![Herdr F1 showing the Monaco circuit, pit lane, telemetry and agent standings](preview.png)

Herdr supplies agent status and elapsed time. The race and radio calls are simulated. The dashboard uses Chinese labels and English Team Radio.

## Quick start

Start Herdr Desktop with `herdr-app` on your PATH. The installer requires Python 3.8+.

```sh
git clone https://github.com/kawhicurry/herdr-f1.git
cd herdr-f1
python3 install.py
herdr-app do f1.show
```

The installer clones the default layout as `main-f1`, adds the track below Agents and switches to it. To keep a custom layout, follow the [manual setup guide](docs/guide.md#manual-setup).

## Race controls

- **Sidebar** — Drag the divider to resize the track. Click the triangle to collapse it or the map to open F1 Race.
- **Timing table** — Click a colored team badge to follow a car. Click the row to focus its terminal.
- **Circuit and laps** — Click the circuit name to change tracks. Open **圈速榜** and select a driver to see their last 10 laps.

[Setup, updates and technical details](docs/guide.md) · [Herdr recipe](RECIPE.md)

Inspired by [hmu332233/herdr-f1](https://github.com/hmu332233/herdr-f1).
