# AGENTS.md — Abyss Covenant (`abyss-breaker`)

Rules and automated enforcers for every contributor (human or agent).
When a review catches a repeat mistake, fix it at the highest level that works (architecture → types → guard/ratchet → test → doc) and add it to the Rule Table below.

## Workspace & Commands

- **Repo scope**: Edit only inside `abyss-breaker/`. Never modify sibling projects (such as `../dnf-web`).
- **Windows PowerShell 5.1**: Do not chain commands with `&&` or `||`; use `;` and inspect `$LASTEXITCODE`.
- **Single source of truth for version**: Bump `version` only in `package.json`, then run `npm run sync-version`.

```bash
npm run typecheck                  # TypeScript check (tsc --noEmit)
npm test                           # All 8 offline suites (systems, combat, monetization, modes, progression, platform, guards, electron-policy)
npm run test:guards                # Prove-it fixtures (frozen v3.0.0 bugs) + live structural guards & ratchets
npm run build                      # Typecheck + Vite production bundle (dist/)
npm run test:live                  # Live Playwright anti-occlusion & input-neutrality gate (844x390, 390x844, 1280x720)
npm run sync-version -- --check    # Verify package.json version matches lockfile, constants.ts, index.html, Android & iOS
```

> **Live QA hooks (`?qa=1`)**: `test:live` drives the built bundle with `?qa=1` (`window.__ABYSS_DEBUG__.qa.{castAwakening,startTraining,startBossRush,setAccessibility,openStarMap,openBoonDraft,openSettings,rebindAction,resetBindings,getPlayerState}`, `.getInputState()`, `.inputNeutral`). Always run `npm run build` before `npm run test:live` when testing `src/` changes.

## Rule Table (Mistake Class → Enforcer)

| Mistake Class | Rule | Enforcer |
|---|---|---|
| **Mobile HUD occlusion & stacked prompts** | Every transient HUD overlay registers a slot (`ribbon-top`, `rail-l`, `rail-r`, `dock-bottom`, `modal`) in `HudOverlayManager` (`src/ui/hud-overlays.ts`). Passive overlays must never cover the central playfield (`x 12–88%, y 22–78%`). Mobile Ult cut-in (`#hud-cutin`) is a `<= 52px` top-edge ribbon with `pointer-events: none` outer wrapper, `aria-hidden="true"` art, 1-tap `#hud-cutin-dismiss`, auto-collapsed tutorial, and `html[data-ult-banner="off"]` hide rule. Boss Intro (`#hud-boss-intro`) uses `ribbon-top` (`<= 40px`, `pointer-events: none`, yields to `#hud-cutin`). Portrait `#hud-tutorial` uses `left`/`right` insets with `transform: none` (`>= 300px` wide, `<= 2` lines, 1-tap `#hud-tutorial-toggle`). Training Arena HUD (`#hud-training-bar`) stays outside the playfield zone (`0%` overlap). | `src/ui/hud-overlays.ts` (architecture) · `hud-contract` (`npm run test:guards`) · `npm run test:live` (844x390, 390x844, 1280x720) |
| **Boss / Portrait top-HUD collisions & clipping** | On landscape (`844x390`) Boss Rush, `#hud-boss-wrap` must have `0px²` overlap with `.hud-player-box` and `.hud-minimap-bar`, `#hud-challenge` must stay inside `viewport.height`, and room badges must never show nonsensical `7/6`. On portrait (`390x844`), `.hud-player-box` and `.hud-minimap-bar` must have `0px²` overlap. | `src/styles.css` & `src/ui/hud.ts` · `npm run test:live` (`baselineChecks`, `bossRushChecks`) |
| **Touch customizer scale / mirror regressions** | Mobile touch controls must stay `>= 44x44px` across every `touchButtonScale` preset (`0.9` / `1` / `1.12`) with `0` horizontal overflow on `390x844` and `844x390`. Left-Handed Mirror (`leftHandedTouch`) reverses `.touch-deck` and mirrors cluster coordinates without `scaleX(-1)` or overflow. | `src/platform/accessibility.ts`, `src/ui/touch-controls.ts`, `src/styles.css` · `scripts/test-platform.mjs` · `npm run test:live` (`touchCustomizerChecks`) |
| **Duplicate overlay CSS & `!important` creep** | Each top-level overlay selector in `src/styles.css` is defined once; never duplicate a selector or use inline `width`/`height`/`font-size` in `src/ui/hud.ts` to override layout. | `css-overlay-duplicates`, `cssImportant` & `hudInlineDimStyles` ratchets (`npm run test:guards`) |
| **Stale 3-act assumptions in a 5-act game** | Never compare `act >= 3` or hardcode "3 acts" in UI, i18n, or monetization copy. Use `ACT_COUNT`, `FINAL_ACT`, and `isFinalAct(act, endlessDepth)` from `src/data/constants.ts`. | `src/data/constants.ts` (single owner) · `act-count` + `actNumericComparisons` / `staleActPhrases` ratchets (`npm run test:guards`) · `scripts/test-systems.mjs` |
| **Version drift across web / mobile manifests** | Never hand-edit version strings in `package-lock.json`, `src/data/constants.ts`, `index.html`, `android/app/build.gradle`, or `ios/App/App.xcodeproj/project.pbxproj`. Edit `package.json` and run `npm run sync-version`. | `scripts/sync-version.mjs` · `version-sync` (`npm run test:guards`) |
| **Third-party IP naming leaks** | Never introduce banned third-party game titles in code, comments, tests, docs, metadata, or `dist/`. Always use the original brand (`"铁壁突袭"` / `"Iron Assault"` via `t('contra.modeTitle')`). | `ip-scrub` (`npm run test:guards` & `scripts/test-platform.mjs`, scanning repo + `dist/`) |
| **Canvas hot-path & DOM churn regressions** | Never use `ctx.shadowBlur` in `src/render/` (use zero-blur cached glow stamps in `src/render/glow-cache.ts` & layered halos in `src/render/vfx.ts`). Avoid per-frame `createRadialGradient`/`createLinearGradient` in hot draw loops. Patch cached DOM nodes in `src/ui/hud.ts` instead of rebuilding `innerHTML` per frame. | `render-perf` & `hudInnerHtmlAssignments` ratchet (`npm run test:guards`) · `npm run test:live` DOM mutation budget (`<= 140/s`) |
| **Stuck touch / pointer / keyboard inputs** | Every touch/pointer session, aim/cancel chip, and virtual key state must reset cleanly on `pointercancel`, `window.blur`, and `document.visibilitychange` (`hidden`), leaving `inputNeutral === true`. | `src/ui/touch-controls.ts` & `src/main.ts` · `npm run test:live` (`pointerChecks`) |
| **Combat, Boss & Training Arena invariants** | Hero/P2 deaths must never increment `enemiesKilled` or spawn enemy loot. Room hazards must throttle enemy damage ticks. Bespoke-AI enemies (`assault_trooper`, `turret_bunker`) must fire reliably without depending on standard combat tokens. Local 2P dash must persist beyond 1 frame and preserve P1 combo state. Training Arena (`roomMode: 'training'`) spawns an unkillable `training_dummy` (rebounds `< 20%` HP), tracks rolling DPS/peakHit/maxCombo, supports Fill Ult / Reset CD / Moving Dummy / Reset Stats, and stays NaN-free across 600 ticks. Boss Phase 2/3 enrage and audio `pitchMult`/new SFX cues must execute cleanly. | `scripts/test-combat.mjs` (`testRegressionsV310`, `testV320Polish`) |
| **Cloud save, leaderboard & co-op integrity** | `ACCLOUD3:` cloud bundles must strip and ignore entitlements/redeemed codes so device entitlements cannot be forged or wiped. Ascending boards (`time_trial`, `boss_rush`) must reject `<= 0` / non-finite scores and honor live server ranks. Co-op wire messages must validate `partnerClassId` and peer count. | `scripts/test-platform.mjs` |
| **Modal accessibility, Escape & hotkey contract** | Modals use `enhanceModalA11y` (`src/ui/a11y-modal.ts`), delegate Escape lookup to `findBackTarget` (`src/platform/back-nav.ts`, checking higher-priority `[data-back="2"]` before `opts.onEscape`), support `[data-hotkey="1".."4"]`/`Enter`, degrade to a no-op cleanup in headless mocks, and use `wireTablistKeys` on tablists. | `src/ui/a11y-modal.ts` & `src/platform/back-nav.ts` · `a11y-back-nav` (`npm run test:guards`) · `scripts/test-platform.mjs` · `scripts/test-progression.mjs` · `npm run test:live` |
| **Mouse click-through & keydown IME/focus leaks** | Combat mouse clicks (`bindMouseCombat`) must require `e.target === this.canvas` and `modalLayer.childElementCount === 0` (isolated `mouseInput`, never clobbering held keyboard keys). Global `keydown` must ignore `isComposing`, `defaultPrevented`, `INPUT`/`TEXTAREA`/`SELECT`/`isContentEditable`, and use `!e.repeat` on toggles/skills/potions. | `src/main.ts` · `mouse-click-guard` (`npm run test:guards`) · `npm run test:live` (`mouseClickThroughChecks`, `inputFocusHotkeyLeakChecks`) |
| **EN-US hardcoded Chinese UI leaks** | Route user-facing UI/input copy through `t(...)` in `src/platform/i18n.ts` (`618+` ZH/EN parity keys). Zero-leak UI modules fail immediately on any unlocalized CJK literal; remaining files ratchet strictly downward via `unlocalizedUiCjk`. | `src/platform/i18n.ts` · `en-i18n-leak` (`npm run test:guards`) · `scripts/test-platform.mjs` |
| **Multi-screen overflow, Star Map & Settings Tabs** | Portrait `390x844` Star Map keeps `0` overflow & `.map-graph-area >= 180px`; Landscape `844x390` Settings keeps `.settings-tabs >= 28px` and clickable; `HUD Scale 140%/150%` applies `--hud-scale`; Store/BattlePass keep `0` overflow across viewports; custom keybinds reflect dynamically in HUD slot badges, potion keys, `#hud-kb-hint`, and Tutorial in ZH & EN. | `src/styles.css`, `src/ui/*`, `src/platform/input-bindings.ts`, `src/systems/tutorial.ts` · `scripts/test-platform.mjs` · `npm run test:live` |
| **Touch analog crouch/aim & Local 2P controls** | Iron Assault touch stick uses wide analog cones (`|moveX| < 0.42 && moveY >= 0.52` crouch, `-90°` straight up, `±45°` diagonals); Local 2P triggers skill cleanly via `p2Input.skill` and normalizes diagonal speed; default `dash` excludes `KeyC`. | `src/engine/world.ts` & `src/platform/input-bindings.ts` · `scripts/test-combat.mjs` (`testV330Controls`) · `scripts/test-platform.mjs` |

## Guard Exceptions & Ratchets

- **Ratchets (`scripts/guards/baseline.json`)** may only go **down**. Never raise a baseline number to make a failing check pass—fix the change. When a refactor reduces a count, tighten it with:
  ```bash
  node scripts/test-guards.mjs --update-baseline
  ```
- **Inline exceptions** require a reason, an expiry date, and human approval on the offending line or the line immediately above it:
  ```ts
  // guard-allow: <rule-id> reason="<why>" expires=YYYY-MM-DD approved-by=<human>
  ```
  Expired or malformed `guard-allow` comments fail `npm run test:guards`.

## Judgment Calls (Not Automated)

- Keep ZH/EN game copy idiomatic, concise, and consistent with `src/platform/i18n.ts`—avoid verbose explanations inside combat overlays.
- Preserve responsive layouts across landscape touch (`844x390`), portrait touch (`390x844`), and desktop (`1280x720`) whenever touching UI components or `src/styles.css`.
- Verify visual polish (silhouette readability, VFX contrast, audio balance) in a real browser session before release.
