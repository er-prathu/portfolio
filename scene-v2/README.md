# Coastal room (scene v2)

This is the default 3D room. `room.html?scene=classic` opens the previous one, which downloads none of these files.

## How the 3D page is put together

`room.html` owns the renderer, camera, animation loop, picking, television logic, weather, seasons and every panel.
Its 3D code builds the scene in this order: shell, window and view → desk → television and deck → desk objects →
room furniture → lights → seasonal decorations → camera shots and input → render loop → day/night and weather → start.

For the coastal room, the same code runs, then before the first frame:

1. `loadV2()` in `room.html` loads `scene-v2.js`, which fetches the 13 models, the sky and sea shaders and the baked light.
2. `adopt()` in `room.html` removes the original shell, view and desk objects and moves the new models into the groups that
   already carry the clicks and animations (tapes, books, mug, lamp, window sashes, curtains, deck door).
3. `scene-v2.js` sets the lights and blends moods: `setMood()` for time of day and weather, `draw()` for shadows and the frame.

The original scene's own models and photograph are never requested. If a needed file fails or takes over 60 seconds, the
page reopens on the original room (`v2failed=1` in the address). Optional files (curtains, plant, palms, beach, ocean) are
just left out.

## Things to know

- All models share one origin, the floor under the desk's centre. The desk stands at z = -0.5, so everything hangs from
  one group at that offset. Don't move single models.
- The television's own curved tube is the only picture surface. `CRT_Screen`'s material is not used; the site's CRT shader is.
- `light/` was baked for this exact layout. Moving walls, window or desk means baking it again.
- The GLBs and `runtime/` are copies of `web-glb_v1`. In `books.glb` and `window.glb`, pictures another model already carries
  were swapped for 1x1 stand-ins by `scripts/dedupe-scene-v2.py`; `scene-v2.js` fills them in on load. After a new export, copy
  the GLBs in and run the script again. Sea and cloud motion is added in `scene-v2.js`.

## Quality levels

`v2Quality()` in `room.html` picks a level from the device, then moves on measured frame times: two slow windows step down, ten
fast ones step up, and a step that failed is not tried again. The result is remembered for a day.

- **High**: up to 2x screen resolution, lamp shadow 1024. Recent iPhones and dedicated graphics.
- **Medium**: up to 1.5x, lamp shadow 512. Integrated graphics and mid-range phones.
- **Low**: up to 1.25x, held to 30 fps, no lamp shadow, simpler sea, fewer palm leaves, pictures at 512.

Edges use the browser's own 4x MSAA with mipmaps and anisotropic filtering. There is no post-processing pass to defeat it.
Browsers report 4 processor cores on every iPhone, so core count must never decide an iPhone's level.

## Texture sizes

`HALF` in `scene-v2.js` lists the pictures used at half size on phones and ordinary screens. Each was compared at full and half
size in all of the site's shots; those listed changed under 0.06 % of pixels by more than 4 of 255. Measure with
`?keepimages`, and check the picture is really lit first: a black room makes every texture look unnecessary.

## Review switches

These work on localhost only, except `festival`, `shot`, `lite` and `intro`.

`?mood=morning|afternoon|sunset` picks what "day" looks like · `?wxmock=clear-day|cloudy|heavy-rain|storm|fog|snow` ·
`?festival=none|christmas|diwali` · `?shot=home|work|lab|timeline|stack|contact|about|tv|lounge` · `?intro=0` ·
`?quality=high|medium|low` · `?perf=1` shows live frame rate, resolution and texture memory · `?keepimages`
