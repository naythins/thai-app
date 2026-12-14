# Speak Thai (thai-app)

Quiz PWA to learn spoken Thai with street mini-games. Static HTML/JS, **no build step**. One dependency, vendored: three.js.
Production: https://thai-app-lemon.vercel.app (Vercel project `thai-app`, deploys from `main`).

## Files
- `jungle.html` — the app (CSS + HTML + ES5 JS). `index.html` just redirects to it.
- `js/fs3d.js` — ES module with the 3D: dishes rendered to images, live customers, customer portraits (see **3D** below).
- `vendor/three/` — three.js r187 (MIT, `LICENSE` inside): `three.module.js` imports `three.core.js`, keep both.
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

## 3D (js/fs3d.js)
Loaded with `<script type="module">` at the end of `jungle.html`; it sets `window.FS3D` and fires `fs3d-ready`.
- `FS3D.ok` — WebGL works. The game checks `fs3dOn()` and keeps the SVG drawings otherwise, so never remove them.
- `FS3D.dish(order)` — data URL of the dish for a Food Stall order (dish, prot, noodle, no[], fe, spice, takeaway),
  rendered once and cached by those fields. `FS3D.warm(orders)` renders a list a little at a time.
- `FS3D.cust(el, customer, mood)` — live animated customer inside `el` (moods: wait, happy, angry). `FS3D.stop()` on leaving.
- `FS3D.face(customer, mood, w, h, 'bust'|'head')` — still portrait (Body Shops heads and the pharmacy bust).
- Customers come from `FS_CUST` (skin, hair style, shirt, accessory); a new style needs code in `buildCustomer`.
Modules do not load from `file://`: test through a local server (`python3 -m http.server`), headless Chrome renders WebGL in software.
To update three.js, copy `build/three.module.js` and `build/three.core.js` from a release tag of mrdoob/three.js.

## Subagents
`.claude/agents/` holds 10 agents taken unchanged from ECC (https://github.com/affaan-m/ECC, MIT, see `ECC-LICENSE.txt`):
planner, code-architect, code-explorer, code-reviewer, typescript-reviewer (also reviews plain JS),
code-simplifier, refactor-cleaner, e2e-runner, performance-optimizer, a11y-architect.
They were written for npm/TypeScript projects. This repo has no build and no package.json, so skip their npm tools
(knip, lighthouse, agent-browser) and use the checks above (inline-script parse, Playwright + Chrome screenshots).
The project rules above still win: ES5, one file, English UI, bump `CACHE`.
