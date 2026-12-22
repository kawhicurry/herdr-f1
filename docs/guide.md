# Herdr F1 technical guide

[Back to the README](../README.md) · [简体中文](guide.zh-CN.md)

## Installation and custom layouts

Tested with Herdr Desktop 0.1.21. Start the app and check that `herdr-app status` can reach its window. This is a native Desktop mod. The original project's `herdr plugin install` instructions apply to the TUI.

### Install with an agent

For the [Herdr Gallery](https://herdr.dev/mods) workflow, give a local agent this instruction.

> Read the installed Herdr Desktop AGENTS.md, then review RECIPE.md and mods/f1/ at https://github.com/kawhicurry/herdr-f1. Check permissions and name conflicts. Add a 192 px F1 block below Agents in a personal layout. Preserve the original layout and shortcuts. Run herdr-app check, switch to the new layout and verify herdr-app do f1.show.

### Install from source

Review the [installer](../install.py) and [mod](../mods/f1/). The script uses the Python 3.8+ standard library. The mod runs offline without Python, Node.js or a local server.

```sh
git clone https://github.com/kawhicurry/herdr-f1.git
cd herdr-f1
python3 install.py
herdr-app do f1.show
```

The installer copies the mod to `$HERDR_APP_HOME/mods/f1`. The default home is `~/.config/herdr-app`. It clones `main` as `main-f1`, adds the sidebar and switches to that layout. A first install stops if either destination already exists.

### Manual setup

Copy only [mods/f1/](../mods/f1/) into the Desktop home's `mods/` directory. Leave existing files and keyboard shortcuts intact. If the name is taken, rename the incoming folder and adjust its asset paths, layout references and commands to match.

Use a personal layout. To start from the built-in layout, run `herdr-app do layout.clone --name main --as main-f1` and edit `layouts/main-f1.json`. Insert this block after `agents` in the children of `sidebar-lists`.

```json
{"id":"f1-race","type":"block","size":{"px":192},"min":36,"content":{"mod":"f1"}}
```

For a draggable boundary, set `"resizable": true` and `"divider": {"width":1,"color":"border","hover":"accent"}` on the parent column. Keep the block ID `f1-race` for the fold control.

```sh
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/f1"
herdr-app do layout.switch --name main-f1
herdr-app do f1.show
```

Substitute your own layout name as needed. Each layout must include the block to display the sidebar. Run `herdr-app do f1.fold` to toggle between a 36 px header and the last expanded height. Timing continues while folded.

## Updates and removal

For a scripted installation, back up local changes before replacing mod files. Run these commands from the checkout.

```sh
git pull --ff-only
python3 install.py --update
```

Switch back with `herdr-app do layout.switch --name main`. To uninstall, remove the F1 block from your personal layout and remove the installed `mods/f1/` folder. Delete the cloned layout only if it has no other changes you want to keep.

If the sidebar disappears, check the active layout and the installed mod.

```sh
herdr-app status
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/f1"
```

## Circuits and lap records

Use the circuit picker or run `herdr-app do f1.next` and `herdr-app do f1.prev` to cycle through the 2025 calendar. Shanghai is the default. Both views share the last selection.

| Circuit picker | Lap board |
| --- | --- |
| ![All 24 circuits](circuits.png) | ![Personal bests and sectors](standings.png) |

The screenshots use fictional agent names and simulated results.

## Drivers and teams

The bundled roster covers 11 teams and 22 drivers. It was checked against [Formula 1](https://www.formula1.com/en/drivers) and the [OpenF1 2026 Abu Dhabi race feed](https://api.openf1.org/v1/drivers?session_key=11436). Circuit geometry and reference laps still use the 2025 calendar.

- All listed agents, including idle ones, take a seat. Current drivers use their actual team and timing color. Teammates get numbered labels such as MCL1 and MCL2. RBR denotes Red Bull Racing and RB denotes Racing Bulls.
- After all 22 seats fill, the mod samples 772 historical drivers from [F1DB](https://github.com/f1db/f1db/releases/tag/v2026.23.0) without replacement. Each five years since the last race halves the selection weight. Guests join the smallest active team. Hover the team badge to see a guest's final season.
- Seat assignments persist by terminal address across circuits and position changes. Current seats take priority when vacancies open. Lap records stay with the terminal.
- See the [roster](../mods/f1/drivers.js) and [attribution](../mods/f1/drivers-LICENSE.md). Run `python3 build_drivers.py` online to rebuild the pinned roster.

## Agent states and pit lane

| Herdr | Race display | Behavior |
| --- | --- | --- |
| working | PIT OUT → OUT LAP → ON TRACK | Leave the stall, merge onto the track and reach the timing position. |
| done | BOXING | Return to the stall. The purple ring remains until the result is read. |
| idle | BOXING → IN PIT | Complete the return even if read immediately. Fade once parked. |
| blocked | STOPPED | Freeze on track or in the pits with a flashing yellow flag. Resume on the same route. |

Purple marks pit entry and green marks the exit. A dot on the map follows the car along the lane. The enlarged strip shows an S-shaped approach to the stall. Stall order follows the current terminal list.

Pit travel time uses estimated lane length and a simulated limit of 60 km/h in Monaco or 80 km/h elsewhere. Connecting laps follow the reference speed trace at 90%. A quick restart waits for the car to park before leaving again.

## Timing and storage

Herdr supplies agent state and elapsed work time. Timing requires a timestamped working state and starts when the car reaches the line or its saved position. Changing circuits preserves partial laps. Pit trips do not add lap time. Events missed while offline or after a terminal disappears cannot be reconstructed.

The sidebar writes per-terminal, per-circuit checkpoints to local Herdr shared storage. The race tab reads them. Records exclude terminal content and task titles. Leave the sidebar mounted when closing the race tab.

Expand a driver on the lap board for the last ten laps. A best lap shows its actual S1, S2 and S3 times. Personal sector records can come from different laps. Incident laps count toward history but cannot set records.

## Simulation and Team Radio

- Weather, air and track temperature change every three minutes. Each lap keeps its starting conditions, so the header and the radio panel can show different weather.
- Simulated driving styles affect pace, wear and incident risk. Form changes each lap. Tyre wear resets every six laps. Tyre, brake and engine temperatures follow the telemetry. Lock-ups, excursions, slides and contact cost time in the affected sector.
- The [English radio bank](../mods/f1/radio.js) adapts 65 of 3,000 sampled [transcripts](https://huggingface.co/datasets/fluffypotatoes/f1-team-radio) into 67 calls across 20 topics. Roles are inferred. Names, times and losses come from the simulation. See the [adaptation notes](../mods/f1/radio-LICENSE.md).
- Pit calls, stops and incidents take priority. Otherwise the mod weights topics by weather, driving style, tyres and temperatures, then picks a line uniformly within the topic. Redraws preserve the call within a sector.

Race results do not measure agent performance. The mod does not read agent conversations.

## Reference data and fonts

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide pit geometry for all 24 circuits, including ten obtained through [F1TrackDownloader](https://github.com/mvoof/F1TrackDownloader). See the [way IDs and coordinates](../mods/f1/pit-lanes.json) and [license](../mods/f1/pits-LICENSE.md). The builder snaps both ends to the circuit and resamples by distance. Garage positions are illustrative. Temporary race-weekend changes have not been checked.

[Tomislav Bacinger's f1-circuits](https://github.com/bacinger/f1-circuits) supplies GeoJSON. [Miguel Zafra's f1-telemetry](https://github.com/mzafram2001/f1-telemetry) supplies 2025 qualifying laps. Baku uses a race lap because qualifying lacked a usable trace. Both MIT notices ship with the mod.

The replay integrates linearly interpolated speed over 100 approximately equal time samples and maps normalized distance to 1,001 circuit points. Sector boundaries use the same distance model. Gear, throttle and brake use the nearest sample. The full view updates every 250 ms and the sidebar every 500 ms. Start and sector positions are approximate.

[Orbitron](https://github.com/google/fonts/tree/main/ofl/orbitron), [Orbitron Bold](https://github.com/theleagueof/orbitron) and [Titillium Web](https://github.com/google/fonts/tree/main/ofl/titilliumweb) ship with their SIL Open Font License files in [fonts](../mods/f1/fonts/). Chinese text uses system fallback.

## Development

[main.js](../mods/f1/main.js) renders both views. [race.js](../mods/f1/race.js) handles driver allocation, replay and pit travel. [simulation.js](../mods/f1/simulation.js) handles timing, car state and radio selection.

Run [the tests](../tests/) with `node --test` on Node.js 22+ without installing packages. Check the initial render with `herdr-app check "$PWD/mods/f1"`. To regenerate maps and telemetry, run [build_tracks.py](../build_tracks.py) with Python 3 and network access. Review changes to `mods/f1/maps/` and `mods/f1/tracks.js`, then rerun the tests.
