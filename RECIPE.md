# Herdr F1

Watch Herdr agents lap a circuit in the sidebar. Open the live timing tab to follow a car, read Team Radio and see who needs attention. Inspired by [hmu332233/herdr-f1](https://github.com/hmu332233/herdr-f1). This native Desktop view uses a simulated race. The preview uses fictional agents.

![Herdr F1](preview.png)

## What you see

- Place a 192 px card below Agents. Show a red F1 mark, the circuit name, running count, a small track with colored cars and a garage strip. Below the map show a blocked agent first, then an unread result, then a running agent.
- The F1 Race tab has a #15151e background and a 4 px #e10600 top rule. Use Orbitron for headings and car IDs, Titillium Web for text, and system fallback for Chinese. Show the circuit selector, lap board, status counts, weather and best time.
- Use an 800 × 340 coordinate space. On the left trace the three sectors in #ff3932, #479dff and #ffd600. Mark the start with a chequered flag. Show a white pit lane with a purple entry and green exit. At right show reference time, speed, gear, throttle, brake and temperatures. Magnify the pit lane below the track with one color-coded stall per terminal.
- Put an English radio call below the map. Use a scrollable list of 37 px rows for driver ID, workspace, driver, lap, last and best time, sector lights, status and elapsed time.

## How it behaves

- Working cars leave their stalls, take the out lap, then run timed laps. Blocked cars freeze with a flashing yellow flag. Done cars return with a purple marker that remains until read. Idle cars finish the return and fade in their stalls. On a quick restart, finish the return before setting off again.
- Follow the speed trace through corners. Approach the stall on an S curve and brake to rest. Limit the lane to 80 km/h, 60 in Monaco. Run connecting laps at 90% of reference pace. Only timed laps count. An incident invalidates the lap for personal bests.
- Hover the sidebar to highlight it. Click to open or reuse the tab. Hover cars for workspace and state. Click a car or row to focus its terminal. Click the colored ID to follow telemetry and radio.
- Use arrows or the circuit menu to choose among 24 rounds. Start in Shanghai and remember the selection. Open the lap board and expand a driver for up to ten laps. Keep the existing keyboard bindings.

## Built from

- Put the contents of `mods/f1/` under the Desktop home. In a personal layout, add a block after `agents` in `sidebar-lists.children` with ID `f1-race`, size `{"px":192}`, minimum 65 and content `{"mod":"f1"}`. Leave Spaces, Agents and the active tab host intact. No bundled layout or keys are needed.
- Use a GPUI View with `props().full` for the expanded tab. Register `f1.show`, `f1.next` and `f1.prev` in the palette. Use `agents()`, `panes()`, `spaces()`, `focused()` and `window()`. Reuse tabs through `space.select`, `tab.unsettle` and `tab.select`, or call `tab.new` with the full prop. Use `agent.focus` for navigation.
- Read and write the selection and per-circuit timing records with `shared` and `setShared`. Let the sidebar persist checkpoints every 500 ms when changed. Sample visible full telemetry every 250 ms and interpolate positions linearly.
- Bundle fonts, SVG maps, 100 telemetry samples per lap, 1,001 path points per circuit, pit coordinates and attributed English radio adaptations. Integrate speed for distance. Seed weather in three-minute intervals and driver traits by terminal. Select a radio topic by conditions, then sample within that pool per sector. Keep attribution files alongside the data.

## Watch out

The running mod makes no network requests, runs no external programs and reads no terminal output. It uses agent metadata including workspace names and titles. Keep the sidebar mounted for timing. Skip missing timestamps and never infer unseen transitions. Below 160 px wide or 85 px tall, reduce the card to the mark and count. Keep asset paths aligned with the installed folder. Preserve existing mods and layouts when names collide.

## Done when

- `herdr-app check` passes on the installed folder. The sidebar displays an empty state without agents. Clicking twice reuses one tab.
- Changing circuit updates both views. Following a car changes the instruments. Blocking stops only that car. An immediately read result still travels through the pit entry and parks.
- The lap board retains valid bests per circuit. Invalid laps appear in history. The map and lap board work offline.
