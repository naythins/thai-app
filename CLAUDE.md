# Speak Thai (thai-app)

Quiz PWA to learn spoken Thai with street mini-games. Static HTML/JS, **no build step**. Vendored dependencies: three.js (+ 3 addons) and Kenney city models (CC0).
Production: https://thai-app-lemon.vercel.app (Vercel project `thai-app`, deploys from `main`).

## Files
- `jungle.html` — the app (CSS + HTML + ES5 JS). `index.html` just redirects to it.
- `js/fs3d.js` — ES module with the 3D: dishes rendered to images, live customers, customer portraits (see **3D** below).
- `js/taxi3d.js` — ES module: the Taxi street map in 3D (Kenney tiles + a pink taxi), see **3D** below.
- `js/market3d.js` — ES module: the Chatuchak stall in 3D (goods on two rails), see **3D** below.
- `js/body3d.js` — ES module: the Body Shops rooms in 3D with full-body customers, see **3D** below.
- `js/stand3d.js` — ES module: the Food Stall in first person (stall, food, street corner, customers), see **3D** below.
- `js/fx3d.js`, `js/props3d.js` — the shared look (surfaces, light, particles, glow) and Bangkok street props, see **Look** below.
- `vendor/three/` — three.js r187 (MIT, `LICENSE` inside): `three.module.js` imports `three.core.js`, keep both.
  `addons/` holds GLTFLoader + BufferGeometryUtils + SkeletonUtils with imports rewritten to `../three.module.js`.
- `vendor/kenney/city/` — glTF tiles from Kenney's Starter Kit City Builder (CC0, `vendor/kenney/LICENSE.txt`).
- `sw.js` — offline service worker. `manifest.webmanifest` — install metadata.
- `jungle-assets/`, `icons/` — images. `classic.html` — old unused style, ignore it.

## Rules (do not skip)
1. **Bump `CACHE` in `sw.js`** (`thai-pwa-vN` -> `vN+1`) on every change that touches the app,
   otherwise installed phones keep serving the old version. Every new file the app loads goes in `ASSETS` there too (offline).
2. **The UI is in English.** All visible text, glosses and comments stay English.
3. The learner knows French and English; glosses (`fr:` field, historical name) are **English**.
4. `jungle.html` keeps its style: ES5 (`var`, `function`), no frameworks, compact one-line helpers.
   New 3D code goes in ES modules under `js/` (modern JS is fine there). Dependencies are allowed but vendored
   (no CDN: the app must work offline), with their licence.
5. Thai romanization follows the existing entries (tones marked: `à á â ǎ`, `aa/uu/ii` for long vowels).
   Do not invent romanization you are unsure about; flag it in the PR instead.

## How the content works
Each theme is an array of `{fr, th, r}` (gloss, Thai script, romanization). `{i}`/`{ir}`/`{p}`/`{pr}`
are polite-particle placeholders resolved by `resolve()`.
Themes: `num` (generated numbers), `pol`, `pre`, `neg`, `food`, `base`, `verb`, `body`.

To add a theme, touch all of these in `jungle.html`:
- data array + its `...R` resolved copy, and add it to `WORDPOOL`
- `cats` defaults, the list in `buildItems()`, `CATNAME`, a `.cat-xxx` colour in the CSS
- a `<button class="theme" data-cat="xxx">` tile on the home screen
- the cheat sheet: an `<h4>` + `<div id="cheatXxx">` and a line in `openCheat()`
- `makePhrase()` pool map (or a dedicated generator like `makeBody()` for visual exercises)

Distractors must be of the same kind as the answer (verbs vs verbs, body parts vs body parts).

## Game rules already implemented
- 10 questions per round; end-of-round review replays at most `REVIEW_MAX` (3) mistakes, **once each**.
- Daily combo: +1 per day with 3 finished rounds, reset if a day is missed (`tn_combo` in localStorage).
- Sound effects are synthesized with Web Audio (`SFX`), with an on/off toggle (`tn_sound`).
- Body parts use an SVG avatar (`AV_SVG`): tap the named part or name the highlighted one.

## Checking a change
No test runner. Sanity checks that worked well: parse each inline `<script>` with `new Function`,
and run the question generators in Node with a stubbed `document`/`localStorage`.
For layout, screenshot in headless Edge/Chrome at ~500px wide (over HTTP when the 3D must show).

## 3D (js/fs3d.js, js/taxi3d.js, js/market3d.js, js/body3d.js)
Loaded with `<script type="module">` at the end of `jungle.html`; it sets `window.FS3D` and fires `fs3d-ready`.
- `FS3D.ok` — WebGL works. The game checks `fs3dOn()` and keeps the SVG drawings otherwise, so never remove them.
- `FS3D.dish(order)` — data URL of the dish for a Food Stall order (dish, prot, noodle, no[], fe, spice, takeaway),
  rendered once and cached by those fields. `FS3D.warm(orders)` renders a list a little at a time.
- `FS3D.cust(el, customer, mood)` — live animated customer inside `el` (moods: wait, happy, angry). `FS3D.stop()` on leaving.
- `FS3D.ing(id)` — data URL of a Food Stall ingredient in its container (tray, pot, basket, bowl, egg tray, plate, bottle),
  `FS3D.ingFood(id)` — the ingredient alone (4:3, for the pan and the flight to it). One fixed camera, so sizes stay real.
  `FS3D.warmIng(ids, done)` renders them a few at a time after the dishes; until `FS3D.ingReady(id)` the game uses the SVG art.
- `FS3D.face(customer, mood, w, h, 'bust'|'head')` — still portrait (Body Shops heads and the pharmacy bust).
- Customers come from `FS_CUST` (skin, hair style, shirt, accessory); a new style needs code in `buildCustomer`.
`js/taxi3d.js` imports helpers exported by `fs3d.js` and sets `window.TX3D` (game side: `tx3dOn()`, `tx3dShow()`):
- `TX3D.load()` loads the Kenney tiles (also done in idle time after start, then fires `tx3d-ready`); `TX3D.ready` once loaded.
- `TX3D.show(el, {m, N, n, ang, place})` — draws map `m` (TX.m) in `el`, taxi at node `n` with heading angle `ang`; false if not ready.
- `TX3D.car(n, ang)` drives there, `TX3D.bump(h)` tries heading `h` and fails, `TX3D.hop()` wrong stop, `TX3D.done(ok)`, `TX3D.stop()`.
- Roads are `RW` wide, blocks `BW` (nodes 2 apart); buildings inside the map stay low so they never hide the taxi.
  The camera stays north-up (the game's rule). Thailand drives on the left: the taxi keeps `LANE` to the left.
- `TX3D.view()` returns the live view, for tests only (camera close-ups).
`js/market3d.js` sets `window.CK3D` (game side: `ck3dOn()`, `ckShelf()`), procedural, no model files:
- `CK3D.show(el, {items, sel, hits})` — the 8 goods (`{t, col, sz}`, col = `ckFill(item)`) on two rails, 4 per rail,
  in the 2D shelf order. `hits` holds one transparent `<button class="ckhit">` per slot: the module places them over
  the goods, so taps, `ckPick` and the aria-labels work as before. `CK3D.mark(ans, sel)` after judging, `CK3D.stop()`.
- Cloth is matte with no tone mapping so colours match `ckFill` (dark/light shades are part of the game).
- The customer face in the bubble is `FS3D.face(cust, mood, 120, 120, 'head')`, with a customer from `FS_CUST`.
`js/body3d.js` sets `window.BS3D` (game side: `bs3dOn()`, `bsDraw`, `bsAct`, `bsMarks`, `bsFx`), procedural, no model files:
- `person(c, outfit)` puts the street-food head (`buildCustomer`, exported by fs3d.js) on a full body with joints
  (pelvis, chest, neck, head, shoulder/elbow/wrist, hip/knee/ankle, `L`/`R` by screen side), hands with fingers, feet with toes.
  `pose(p, 'lie'|'sit'|'counter'|'stand')` sets the joint angles. Outfit: pants colour, `shorts`, `tank`.
- Rooms: `roomMassage`, `roomTattoo`, `roomPharmacy` (each sets `R.who`, `R.cam`, `R.lights`); built once per shop and cached.
- `BS3D.show(el, {shop, c, zones, press, art, labels, safe, mood, pick})`: taps call `pick(kind, id, side)` = `bsAct`
  (kinds: `z` body zone, `press`, `ink`, `design`, `prod`). Small zones (hand, foot, knee, neck) win over big ones.
- `BS3D.state([[kind, id, side|null, 'sel'|'good'|'bad']])` draws outlines (same colours as the SVG), `BS3D.fx(...)`,
  `BS3D.serve(shop)` (masseuse hands, tattoo ink, medicine flying), `BS3D.mood(m)`, `BS3D.anchor(kind, id, side)` for the
  HTML OK pill (`#bsPill3`) and the bubble tail. `BS.marks` entries are `[kind, id, side|null, state]` for both renderers.
Modules do not load from `file://`: test through a local server (`python3 -m http.server`), headless Chrome renders WebGL in software.
To update three.js, copy `build/three.module.js` and `build/three.core.js` from a release tag of mrdoob/three.js.

`js/stand3d.js` sets `window.ST3D` (game side: `st3dOn()`, `fsStreetDraw()`, `fsHits()`, `fsBasket()`), fires `st3d-ready`.
The owner chose this layout: the player IS the cook, standing in the corner of an L-shaped stall, and drags to turn their head.
Do not go back to a flat table seen from above. With 3D, `#food` has the class `fp`; without it the SVG street and table are used.
- Units are metres, eyes at `EYE`, street toward -z, side street toward +x. `SPOT` says where each ingredient and dish stands
  (`FRONT` rows on the front counter, `RIGHT` on the side counter, `DISHES` on the glass pass). Yaw/pitch limits: `YAW`, `PITCH`.
- `#fsHits` holds one `<button class="fs-o fs-hit" data-id>` per object, made by `fsHits()`; `layout()` moves it over the object each frame
  (44 px minimum), so `fsTake`, `fsPickDish`, `.help/.good/.bad` work as in the SVG version. A drag never counts as a tap (`bind()`).
- `ST3D.open(el, hits)` builds it once (about a second), `sky(name)` picks the light plan in `LOOK`, `stage('menu'|'cook', 'wok'|'plate'|'bowl')`,
  `cust(c, mood)`, `walk('in'|'out'|'away')`, `take(id)` (the hand picks and drops), `cook()`, `serve(order)`, `stop()`, `wake()`.
  Tests: `ST3D.look(yaw, pitch)`, `ST3D.view()` (`.stop()` then `.frameAt(now, dt)` to step animations).
- Food comes from `ingGroup` / `dishGroup` (fs3d.js) or `closeUp()` (food remade for close view); `fuse()` turns a group into a few vertex-coloured meshes.
- `city(name, L)` builds the street corner once per time of day; its environment map lights the steel.
- The chef in the bottom bar is `FS3D.face(FS_CHEF, ...)` (accessory `chef` in `buildCustomer`).

## Look (js/fx3d.js, js/props3d.js)
Goal set by the owner: every scene is a place with a foreground, a middle and a background, never an object on an empty wall.
Do not aim for "more realistic"; use named techniques. What each one is here:
- Relief and wear: `surf(kind, opts, extra)` — `planks peeling plaster asphalt tiles metal brick cloth grass`, colour + normal + roughness maps made in code.
- Rooms behind windows: `interior(opts)`. Paper, cloth, leaves lit from behind: `glowThrough(mat, color, amount)`. Edge light: `rim(mat, ...)`.
- Light you can see: `neon`, `beam`, any colour over 1 (it blooms). Air: `sky(name)`, `steam`, `dust`, `rain`, `scene.fog`.
- Wet ground: `new Mirror(mesh, opts)`; it reflects where the surface roughness is low. Add it to `fx.mirrors`.
- `new Fx(renderer, {bloom, threshold, ao, aoR, dof: {focus, range, blur}, sat, contrast, vignette, tint})`, then `fx.render(scene, cam)` instead of
  `renderer.render`. It adds contact shadows, glow, depth of field and the grade. `crisp(obj)` = labels drawn last, sharp.
- `Fx` lowers its own quality on slow phones (`fx.q` 2 -> 0: effects first, then resolution). `window.FX_Q = 0|1|2` before loading forces a level (tests).
- Props (`shophouse awning lantern bulbs wires pole neonSign tuktuk scooter cart goods plant stool`) are in metres; `bake(group)` merges static meshes by material.
Things the player must read or tap stay in focus, brighter than the scenery, and true in colour.

## Subagents
`.claude/agents/` holds 10 agents taken unchanged from ECC (https://github.com/affaan-m/ECC, MIT, see `ECC-LICENSE.txt`):
planner, code-architect, code-explorer, code-reviewer, typescript-reviewer (also reviews plain JS),
code-simplifier, refactor-cleaner, e2e-runner, performance-optimizer, a11y-architect.
They were written for npm/TypeScript projects. This repo has no build and no package.json, so skip their npm tools
(knip, lighthouse, agent-browser) and use the checks above (inline-script parse, Playwright + Chrome screenshots).
The project rules above still win: ES5, one file, English UI, bump `CACHE`.
