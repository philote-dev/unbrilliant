# Prototype foundation: what already exists in `video/`

Read-only survey for whoever writes the implementation plan for the next batch
of technique prototypes. Every path, export name, and command below was
checked against the code on 2026-07-30. Roughly 189 files under `video/src/`
are being edited concurrently by other sessions, so treat specific line
numbers as approximate and re-check anything load-bearing before writing a
task spec against it.

Verified in this pass: `npx tsc --noEmit` (clean, no errors), `npx remotion
compositions src/index.ts` (21 compositions, matches the code below), and one
still render (`SandboxThree` frame 30, wrote a PNG successfully).

---

## 1. Composition registration and the render pipeline

### 1.1 How a composition gets rendered

```
video/src/index.ts        registerRoot(RemotionRoot)   <- the entry Remotion actually loads
video/src/Root.tsx        exports RemotionRoot, which renders one <Composition> per id
video/remotion.config.ts  CLI-wide config (image format, GL renderer, webpack alias)
```

`index.ts` is three lines and never changes:

```ts
import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";
registerRoot(RemotionRoot);
```

`Root.tsx` is a single function component that renders a flat list of
`<Composition>` elements, grouped by comment into three bands: product films,
workshop proofs, tool demos. Each `<Composition>` needs an `id` (the string
used everywhere else), a `component`, `durationInFrames`, `fps`, `width`,
`height`, and optionally `defaultProps`.

### 1.2 Exact steps to add one new renderable composition

1. Create the component file, typically `video/src/<location>/<Name>.tsx`,
   exporting the component and (by convention) a `<NAME>_TOTAL` or `<NAME>_DUR`
   constant in **design frames** (see 4.2).
2. In `video/src/Root.tsx`: add an import for the component and its duration
   constant, then add a `<Composition>` block, normally:
   ```tsx
   <Composition
     id="MyNewThing"
     component={MyNewThing}
     durationInFrames={toRenderFrames(MY_NEW_THING_TOTAL, BASE_FPS)}
     fps={BASE_FPS}
     width={1920}
     height={1080}
   />
   ```
3. Add an npm script in `video/package.json` under `scripts`, following the
   existing naming convention (see 1.4): `"film:my-new-thing": "remotion render
   src/index.ts MyNewThing out/films/my-new-thing.mp4"`.
4. Verify: `npx remotion compositions src/index.ts` lists the new id; `npm run
   typecheck` is clean; a still render works (see section 5).

That is the whole registration surface. There is no separate manifest, no
build step beyond Remotion's own webpack bundling, and no code generation.

**Important caveat found this pass:** `Root.tsx` is one of the actively-edited
shared files. Adding a `<Composition>` block here is a two-line diff, but it
is a diff against a file other sessions are also touching, so a merge
conflict is likely if several prototype tasks land at once. Section 3 below
covers an alternative that avoids editing this file at all.

### 1.3 npm script convention

Three prefixes exist today, all pointing at `remotion render src/index.ts
<CompId> out/<subfolder>/<name>.mp4`:

| Prefix | Meaning | Example |
| --- | --- | --- |
| `film:*` | Finished Willow films | `film:aside-cut` renders `WillowAsideCut` |
| `workshop:*` | Reference-led feature studies | `workshop:claude-a` renders `WorkshopClaudeScienceA` |
| `sandbox:*` | Disposable engine/tool proofs | `sandbox:three` renders `SandboxThree` |

There is no `prototype:*` or `lab:*` prefix yet. A new batch of technique
prototypes will need to either extend one of these three or introduce a
fourth (see "Open questions").

### 1.4 Default fps, dimensions, determinism-affecting config

| Setting | Value | Where |
| --- | --- | --- |
| Default fps | 30 (`BASE_FPS`) | `video/src/timing.ts` line 18 |
| Second fps in use | 60, only for `WillowPoly60` | `video/src/Root.tsx` |
| Default dimensions | 1920x1080 | every `<Composition>` in `Root.tsx` except `RemocnReel`, which reads its own `REEL.width/height` from `video/src/films/remocn-reel/theme.ts` |
| Video image format | `jpeg` | `Config.setVideoImageFormat('jpeg')` in `remotion.config.ts` |
| Output overwrite | on | `Config.setOverwriteOutput(true)` |
| GL renderer | `angle` (ANGLE), project-wide | `Config.setChromiumOpenGlRenderer('angle')`; required for `@remotion/three` / WebGL on macOS headless Chrome |
| Path alias | `@` -> `video/src/` | `Config.overrideWebpackConfig` in `remotion.config.ts`, and mirrored in `tsconfig.json`'s `paths` for the type checker. Remotion's bundler ignores `tsconfig.json` paths, so both places must agree. |

Determinism rules (see section 4.4) are convention, not enforced by config:
nothing in `remotion.config.ts` or eslint blocks `Math.random()`, they are
documented bans that a prototype must self-police.

`npx remotion compositions src/index.ts` run this pass returned all 21
current ids with their fps/dimensions/frame counts; see section 5.2.

---

## 2. The existing primitive library

This is organized by how reusable each thing actually is, because that
distinction did not hold up cleanly during this survey. There are three
tiers, and getting the tier wrong is the most likely way a prototype task
spec goes wrong:

- **Tier A, generic and exported**: importable from anywhere in the project
  today, no changes needed.
- **Tier B, exported but stage-bound**: importable, but carries assumptions
  (a specific palette, a specific film's beat clock) that a prototype must
  either accept or override.
- **Tier C, present but private**: the code exists and does the thing, but it
  is an unexported local function or `const` inside a film file. A prototype
  that wants it must either copy the pattern into its own file or export it
  from the source file first (a small, real edit to a shared file).

### 2.1 Tier A: generic, exported, reusable as-is

From `video/src/films/aside-cut/primitives.tsx` (the "Aside-grammar" motion
primitives; imports `STAGE` from the same folder's `palette.ts`, see 2.2):

| Export | Signature | One line |
| --- | --- | --- |
| `enter` | `(local: number, delay = 0, len = 8) => number` | Standard brisk-entrance ramp: 0 to 1 over `len` frames with `easeOut`, then holds. |
| `rand` | `(seed: number) => number` | Deterministic pseudo-random in `[0, 1)` from an integer seed (sine-hash, no `Math.random()`). |
| `TypeOn` | `{ text, local, delay?, perChar?, tumbleFrom?, tumbleCount?, style? }` | Letters arrive left to right; optionally the tail rotates/tumbles off if `tumbleFrom` is set. |
| `WordRise` | `{ text, local, delay?, anchors?, gap?, style? }` | Waterfall word entry: gaps shrink across the cascade, `anchors` words travel further/take longer. |
| `RedactionBlock` | `{ text, local, slideDelay?, revealDelay?, direction?, fontSize? }` | A solid block slides in, then a wipe reveals (or, `direction="hide"`, conceals) the text inside it. |
| `Chip` | `{ children, style?, accent? }` | A rounded pill on the dark stage; `accent` swaps to the brand accent fill. |
| `ChipPile` | `{ label, word, local, count?, collapseAt? }` | `count` chips scatter into a growing pile with per-chip blur, then clear in 4 frames and a payoff `word` lands. |
| `WordRoulette` | `{ rows: {glyph, word}[], local, perRow?, rowHeight? }` | Vertical 3D slot-reel with a trapezoidal velocity profile and vertical-only SVG shutter-smear. |
| `Pointer` | `{ x, y, scale? }` | An oversized cursor SVG, absolutely positioned at `x, y`. |

From `video/src/anim.ts` (project-wide, no palette dependency):

| Export | Signature | One line |
| --- | --- | --- |
| `easeOut` | `Easing.bezier(0.16, 1, 0.3, 1)` | Front-loaded ease, "calm, confident" house feel. |
| `easeInOut` | `Easing.bezier(0.65, 0, 0.35, 1)` | Symmetric ease for motion with no preferred direction. |
| `ramp` | `(frame, points, values, opts?) => number` | `interpolate` with both edges clamped; `opts.easing` optional. |
| `sceneOpacity` | `(frame, duration, fadeIn=16, fadeOut=18) => number` | Whole-scene fade in then out in local sequence frames. |

From `video/src/timing.ts` (project-wide, mandatory for any new film-level
composition, see 4.2):

| Export | Signature | One line |
| --- | --- | --- |
| `BASE_FPS` | `30` | The design-frame rate every film is authored against. |
| `useDesignFrame` | `() => number` | Frame count scaled to `BASE_FPS` regardless of the composition's real fps. Use instead of `useCurrentFrame()`. |
| `toRenderFrames` | `(designFrames, fps) => number` | Converts a design-frame count to real frames at a given fps. |
| `useToRenderFrames` | `() => (designFrames: number) => number` | Hook form of the above, for `Sequence`/`Audio` boundaries inside a component. |

From `video/src/font.ts`:

| Export | One line |
| --- | --- |
| `fontFamily` | The loaded Geist family name from `@remotion/google-fonts/Geist`. |
| `FONT_STACK` | `${fontFamily}, ${TYPE.fallback}`, the string to actually put in CSS. |

From `video/src/config.ts` (film switches, not primitives, but read by any
film): `MUSIC_FILE` (string filename under `public/`, or `null`),
`MUSIC_VOLUME`, `CTA` (end-card call to action string).

From `video/src/components/` (generic-in-practice, but see the "known drift"
note in 2.4, they physically sit in a mixed folder):

| Export | File | Props | One line |
| --- | --- | --- | --- |
| `Ambient` | `components/Ambient.tsx` | `{ children? }` | The steady near-white backdrop with a lilac glow top and cool pool base; used behind almost every workshop/tool-demo composition. |
| `KineticText` | `components/KineticText.tsx` | `{ text, delay?, stagger?, rise?, style?, wordStyle? }` | Word-by-word spring-up-and-fade-in, staggered by `stagger` frames per word. |
| `StreamText` | `components/StreamText.tsx` | `{ text, start, perLetter?, wordGap?, style?, boldWords?, caret? }` | Types like a person: fast within a word, a small beat before the next word's letters start. |
| `Cursor` | `components/Cursor.tsx` | `{ path: PathPoint[], taps?: number[] }` | Desktop arrow cursor following an eased path from `cursorPath.ts`, with click ripples at `taps` frames. |
| `Eyebrow` | `components/Eyebrow.tsx` | `{ children, style? }` | The lilac uppercase "SECTION X OF N"-style label. |

### 2.2 Tier B: exported but stage-bound

| Export | File | Depends on | One line |
| --- | --- | --- | --- |
| `STAGE` | `films/aside-cut/palette.ts` | `brand`'s `SCHEMES.dark`/`SCHEMES.light` and `emphasis()` | The two-tone (charcoal/light) palette every Aside-cut primitive reads internally. Exported, so importable cross-film (`import { STAGE } from "../aside-cut/palette"`), but every Tier A Aside primitive (`Chip`, `ChipPile`, `WordRoulette`, `RedactionBlock`) hardcodes `STAGE.*` rather than taking a colour prop, so reusing them outside the Aside-cut film means either accepting Aside's palette or editing the primitive to accept a theme prop. |
| `REVEAL_GRADIENT`, `REVEAL_WORDMARK` | `films/aside-cut/palette.ts` | same | The single saturated brand-reveal gradient and its low-contrast wordmark tint. |
| `PolyAvatar` | `components/PolyAvatar.tsx` | `brand` only, otherwise pure/stateless | Willow's mascot; generic mechanically (no frame dependency) but Willow-specific by content. Fine to reuse if a prototype wants the mascot; irrelevant otherwise. |
| `WebShell` | `components/WebShell.tsx` | `brand`, `WillowLogo` | A full browser-chrome shell (title bar, URL pill, sidebar) sized 1480x884. Reusable as a "put a UI demo inside a browser" wrapper, but it is a whole Willow-app shell, not a small primitive. |
| Remocn components (`components/remocn/*.tsx`) | see 2.3 | `@/lib/remocn-ui` via the `@` alias | Vendored, owned, editable. Generic by construction (shadcn-style copy-in), but each reads a `RemocnTheme` object rather than the project's `brand` tokens directly (see 4.3). |

### 2.3 Remocn components (vendored UI primitives)

Location: `video/src/components/remocn/*.tsx`, backed by `video/src/lib/remocn-ui/*` (theming, easings, timeline hooks) and `video/src/lib/remocn-icons/`. These are "shadcn for Remotion": copied into the repo, not installed as a dependency, and meant to be edited.

| Export | File | Key props | One line |
| --- | --- | --- | --- |
| `Cursor` | `remocn/cursor.tsx` | `{ style?: CursorStyle, variant?, size?, theme?, rippleColor?, className? }` | Pointer-with-ripple whose entire visual state (`x, y, scale, rippleOpacity, rippleScale, pressScale`) is a plain object, meant to be produced by a `use-cursor-path` hook as a pure function of frame. |
| `Progress` | `remocn/progress.tsx` | see `ProgressProps` | Frame-derived progress bar/ring. |
| `Toast` | `remocn/toast.tsx` | `{ state: "hidden"\|"visible", variant?, ... }` plus `toastStyle(state)` helper | Toast notification whose enter/exit is a pure function of a `ToastState`. |
| `ValueSwap` | `remocn/value-swap.tsx` | see `ValueSwapProps` | Cross-fades/swaps a displayed value (a number or short string) on a timeline trigger. |
| `CheckIcon`, `CheckIconStatic` | `remocn/icon-check.tsx` | | Animated and static checkmark icon. |
| `focusPull` | `remocn/focus-pull.tsx` | see `FocusPullProps` | Depth-of-field style focus pull helper; flagged in `sandbox/REMOCN.md` as "whites out" under some settings, see 4.3 gotchas. |
| `SoftBlurIn` | `remocn/soft-blur-in.tsx` | see `SoftBlurInProps` | Blur-to-sharp entrance. |

All of the above use `useCurrentFrame()` directly (not `useDesignFrame()`),
which is a real timing-drift risk if mixed into a 60fps composition; see 4.2
and the "Common failure modes" table cited from `docs/toolkit.md`.

### 2.4 Tier C: present in code, but private (not importable without an edit)

`video/src/films/aside-cut/WillowAsideCut.tsx` is the single biggest source
of implemented-but-unexported techniques. Its only exports are:

```
ASIDE_CUT_TOTAL, WillowAsideCut, Conquered, AnythingYouCan, ANYTHING_YOU_CAN
```

Every other component in that 1,140-design-frame file, including the ones
directly requested for inventory, is a private `const` with no `export`
keyword:

| Name (private) | Local frames | What it implements |
| --- | --- | --- |
| `Beat` | wrapper | The seam-handoff wrapper: overlapping in/out ramps so beats never start from rest on a blank frame (catalogue 5.1, confirmed intact, see 2.5). |
| `AskBar` | beat `askBar` | Letter-by-letter type-on inside a search bar (catalogue 1.1). |
| `Gate` | beat `gate` (48f) | "Assemble-in-place": surface arrives, accent band wipes across via `clipPath: inset()`, label and body land after (catalogue 1.6). |
| `RedactionBeat` | beat `redaction` | Redaction block as a carrier for a reveal (catalogue 3.1), thin wrapper over `RedactionBlock`. |
| `ForgetStack` | beat `forgetStack` | Physical disposal: rows plus a pointer, see 2.5 for the confirmed defects. |
| `Wipe` | beat `wipe` (12f) | Icon/circle unfold to a full-frame wipe via `clipPath: circle()` (catalogue 5.6), see 2.5 for confirmed defects. |
| `HandsAnswer` | beat `handsAnswer` | Container morph (catalogue 3.6), see 2.5 for confirmed defect. |
| `UrlSlot` | beats `url`, referenced by 3.11/2.2 | Word-slot type-in with outer-word dim-away (catalogue 2.2 and 3.11 are the same implementation). |
| `Stage` | wraps everything | The persistent stage (catalogue 5.0): a single `AbsoluteFill` background that swaps dark/light rather than cutting to a new background per beat, and the over-brighten wash (catalogue 5.7, see 2.5). |
| `ScaleThrough` | beat `scaleThrough` | Scale-through exit (catalogue 2.3), see 2.5 for the confirmed defects. |
| `Wordmark`, `Promise`, `Pick`, `Run`, `Verdicts`, `Introducing`, `MarkBeat`, `ThinkItThrough`, `BeatLayer`, `Centered`, `Line`, `RevealField` | various | Scene-specific composition and layout helpers, not general primitives. |

**What this means for a prototype task spec:** if a task says "reuse the icon
unfold wipe from Aside," the honest instruction is "copy the 4-line `Wipe`
component (`WillowAsideCut.tsx` around line 613) into your new file," not
"import `Wipe` from `WillowAsideCut`." Exporting it first is also an option
but is an edit to a heavily-contended shared file. Decide which up front per
task; do not leave it to the executing subagent to discover.

The five `workshop/current/` components (`BrandSettleKinetic`, `LessonProof`,
`HintsHandoff`, `GuideProgress`, `ContrastPayoff`) are the opposite case:
each is its own file, each is exported with a paired `<NAME>_DUR` constant,
and each already follows the "one technique, one file, one duration export"
shape a new prototype should copy. See section 3.1.

### 2.5 The five flagged techniques, checked against current code

| Catalogue id | Status in catalogue | Where implemented | Defect check this pass |
| --- | --- | --- | --- |
| 2.3 Scale-through exit | `PARTLY BUILT, and the built version is wrong` | `ScaleThrough` (private), `WillowAsideCut.tsx` | **Still present.** `ScaleThrough` scales a glyph `1 -> 34` over 45 frames via `ramp(..., easing: easeInOut)` (symmetric ease, so it starts at zero velocity rather than already moving) and fades opacity `1 -> 0.15` over the last 15 frames. The catalogue's three complaints (carrier teleport, zero initial velocity, opacity ramp killing the vector) all trace to this same block; none has been reworked. |
| 2.5 Physical disposal | `BUILT` | `ForgetStack` (private), `WillowAsideCut.tsx` | **Confirmed present as documented.** Uses `Pointer` from `primitives.tsx` positioned at fixed coordinates with no path-based entry, so the cursor appears rather than arriving; no tap/press interaction is modeled; rows animate off without a destination (no trash-can element). |
| 3.6 Container morph | `BUILT` | `HandsAnswer` (private), `WillowAsideCut.tsx` | **Confirmed present as documented.** `morph` is a single `ramp(local, [0, 11], [0, 1], { easing: easeOut })` driving a `width` shrink from 1080 to 620; there is no separate handling for query text or chips clearing/shrinking first, they are simply not rendered in this beat, i.e. they vanish on the cut into it rather than visibly clearing. |
| 5.6 Icon unfold to full-frame wipe | `BUILT` | `Wipe` (private), `WillowAsideCut.tsx` | **Confirmed present as documented.** `Wipe` is `clipPath: circle(${t * 130}% at 50% 52%)` driven by a 12-frame `ramp` with `easeInOut`, starting from `t=0` (a zero-radius circle at frame centre) with no cursor-click trigger tied to it; coverage passes 50% partway through the 12-frame window, i.e. saturates well before the beat ends. |
| 5.7 Over-brighten wash | Catalogue treats as intentional, not a defect | `Stage` (private), `WillowAsideCut.tsx`, beat `wash` (15 frames) | **Confirmed present and matches the catalogue's description.** Could not independently verify "near-white for eight frames" as an exact frame count without instrumenting a render; the beat's declared duration is 15 design frames, consistent with a multi-frame hold rather than a single-frame flash. |

None of the five needed a fix as part of this survey (out of scope by the
rules above); each row above is a confirmation of what a prototype task
should expect to find, not a proposed change.

---

## 3. Existing gallery, lab, or demo patterns

There is no single canonical pattern; there are **four**, doing different
jobs, and the "extend rather than invent" instruction should pick among them
per prototype rather than assume one fits all.

### 3.1 `workshop/current/`: one exported component + duration constant per technique, plus a stitched survey

Location: `video/src/workshop/current/`. Five current files, each a single
technique proof: `BrandSettleKinetic.tsx`, `LessonProof.tsx`,
`HintsHandoff.tsx`, `GuideProgress.tsx`, `ContrastPayoff.tsx`. Each exports:

```ts
export const <NAME>_DUR = <number>;               // design frames
export const <Name>: React.FC<{ dur?: number }> = ...
```

Each is wrapped by a thin "isolated segment" composition (`ClaudeScienceA`
through `ClaudeScienceE` in `ClaudeScience{A,B,C,D,E}.tsx`, though B is a
separate file not yet read line-by-line this pass) that puts it on an
`Ambient` background and nothing else, so it can be studio-previewed or
rendered completely alone. A sixth file, `ClaudeScienceSurvey.tsx`, imports
every segment's component and duration constant and lays them end to end on
one timeline using `<Sequence from={r(FROM.x)} durationInFrames={r(D.x)}>`
with an 18-frame `GAP` between segments, so the whole set can be watched back
to back as one reel.

All six are registered normally in `src/Root.tsx` (ids
`WorkshopClaudeScienceA`.."E" and `WorkshopClaudeScienceSurvey`), and each has
its own npm script (`workshop:claude-a` .. `workshop:claude-e`,
`workshop:claude-survey`, plus `workshop:claude-all` chaining all six).

**To add a new entry to this pattern:** create `video/src/workshop/current/<Name>.tsx`
exporting `<NAME>_DUR` and `<Name>: React.FC<{ dur?: number }>`; add it to
`ClaudeScienceSurvey.tsx`'s `D`/`FROM`/`<Sequence>` blocks (or start a new
survey file for a new set); register a `<Composition>` in `Root.tsx`; add an
npm script. This still touches `Root.tsx`.

### 3.2 `InversionLab`: one composition that cycles several candidates for the same technique

Location: `video/src/films/aside-cut/inversion/InversionLab.tsx`, registered
in `Root.tsx` as `InversionLab` (336 design frames / 11.2s at BASE_FPS).
Sequences `InversionHardCut`, `InversionSixMoves`, `InversionKineticLetters`,
`InversionCarrierRibbon` back to back inside one composition with captions,
so several implementations of one technique (stage inversion, catalogue 6.2)
can be compared by scrubbing one timeline rather than switching
compositions. `InversionCarrierRibbon` is the one actually used inside
`WillowAsideCut`; the other three are kept only for this comparison.

This pattern suits "we tried N approaches to the same beat and want them
side by side," not general prototyping of unrelated techniques.

### 3.3 Private lab roots: a second `registerRoot` per film, entirely outside `Root.tsx`

This is the pattern most directly relevant to a batch of independent
technique prototypes, and it is already used twice:

```
video/src/films/spatial/lab/entry.ts   + Root.tsx   (plus nested sub-labs:
                                                        pane/, through/, field/,
                                                        drop/, fold/, dispersion/,
                                                        floor/, devices/, each with
                                                        its own entry.ts + Root.tsx)
video/src/films/falcon/lab/entry.ts    + Root.tsx
```

Each `entry.ts` is three lines, identical in shape to the real `src/index.ts`:

```ts
import { registerRoot } from "remotion";
import { FalconLabRoot } from "./Root";
registerRoot(FalconLabRoot);
```

Each `Root.tsx` is a normal `<Composition>` list, exactly like the shared
`src/Root.tsx`, but it registers as many candidate compositions as the film
needs (the Falcon lab currently registers over 30). Crucially, **these roots
are never imported by `src/Root.tsx` and never touch the shared composition
count.** The comment at the top of `falcon/lab/Root.tsx` states the intent
directly:

> "Same arrangement as `films/spatial/lab`: these are probes rather than
> deliverables, so they stay out of `src/Root.tsx` and off the project's
> composition count."

Rendered by pointing the CLI straight at the lab's own entry file instead of
`src/index.ts`, per the comment in that same file:

```bash
npx remotion studio src/films/falcon/lab/entry.ts
npx remotion render src/index.ts... 
# becomes, for a lab:
npx remotion render src/films/falcon/lab/entry.ts HsFullHybrid out.mp4
```

**To add a new entry to this pattern:** create `video/src/films/<film>/lab/entry.ts`
and `Root.tsx` (about 10-15 lines together for a one-composition lab), write
the candidate component(s), register them in the lab's own `Root.tsx`. No
edit to the shared `src/Root.tsx`, `src/index.ts`, or `package.json` is
required; the lab is invoked by pointing the CLI at its `entry.ts` directly,
or an ad hoc npm script can be added if a durable one is wanted. This is the
only one of the four patterns that fully avoids editing contended shared
files.

**Not yet documented anywhere else:** `STRUCTURE.md`'s "Where new work goes"
table does not mention this lab-root convention at all, even though it is
real, working code in two films. Whoever writes the plan should decide
whether to point new prototype tasks at this pattern explicitly, since a
subagent reading only `STRUCTURE.md` would not discover it.

### 3.4 `tool-demos/`: one composition per underlying engine, smoke-testing that it renders at all

Location: `video/src/tool-demos/` (`LottiePulse.tsx`, `RemocnBlur.tsx`,
`SpeakerForTheDead.tsx`, `SpeakerPhotoreal.tsx`, `ThreeOrbit.tsx`). Each is
registered normally in `src/Root.tsx` under the `Sandbox*` ids and rendered
via `sandbox:*` npm scripts. `STRUCTURE.md`'s "Where new work goes" table
names this explicitly: "A first look at a new engine -> `src/tool-demos/`
plus a `scripts/sandbox-*.sh`." This pattern is about proving an *engine*
(Three.js, Lottie, Remocn) works at all, not about comparing *techniques*
within Remotion, so it is a weaker fit for the upcoming prototype batch than
3.1 or 3.3.

### 3.5 Recommendation implied by the above (not a decision, a fact pattern)

If the plan wants prototypes to be individually renderable, independently
owned by one subagent each, and to avoid `Root.tsx` merge conflicts, pattern
3.3 (private lab root) is the closest existing fit and is already proven
twice. If the plan wants every prototype visible in the main Studio alongside
the shipping films, pattern 3.1 (`workshop/current/` plus a stitched survey)
is the closest fit and is also already proven. Both are real, both are
"extend, don't invent."

---

## 4. House conventions

### 4.1 TypeScript conventions

- `tsconfig.json`: `"jsx": "react-jsx"`, `"strict": true`, `"noEmit": true`
  (type-checking only, no separate build output), path alias `"@/*": ["./src/*"]`.
- Component signature convention: `export const Name: React.FC<{ ...props }> = ({ ... }) => ...`.
  The vendored Remocn components deviate slightly and use `export function
  Name(props: NameProps) { ... }`; both compile and both are in active use, so
  either is acceptable, but match whichever family a prototype extends.
- No repo-wide style/formatting tool was found (no `.eslintrc*`, no
  `biome.json`, no `.prettierrc*` in `video/`).

### 4.2 Animation timing: design frames, not seconds, not raw render frames

All motion in this repo is authored in **design frames at `BASE_FPS = 30`**
(`video/src/timing.ts`), read through `useDesignFrame()` rather than
Remotion's own `useCurrentFrame()`. This is what lets the same source render
at 30fps (fast iteration) or 60fps (smooth final, `WillowPoly60`) with
identical wall-clock timing: at 60fps `useDesignFrame()` returns half-integer
values rather than doubling every literal in the codebase.

At the outer boundary, where Remotion needs real integer frames
(`<Composition durationInFrames>`, `<Sequence from/durationInFrames>`,
`<Audio>` offsets), convert with `toRenderFrames(designFrames, fps)` or the
hook form `useToRenderFrames()`.

**The one documented failure mode here, confirmed present in the Remocn
components:** anything driven by `useCurrentFrame()` directly (all seven
files in `components/remocn/`, and the `timeline.ts` hooks in
`lib/remocn-ui/`) will silently retime if it ends up inside a composition
rendered at a different fps than it was tuned against. This is called out in
`docs/toolkit.md`'s failure-mode table: "Motion timing changes at 60fps / Used
`useCurrentFrame()` directly / Use `useDesignFrame()`." A prototype combining
a Remocn component with `useDesignFrame()`-based primitives should either
keep the whole composition at 30fps or budget time to convert the Remocn
piece.

One exception exists on purpose: `RemocnReel` is commented in `Root.tsx` as
"authored in raw render frames, not design frames," and reads its own
`REEL.fps`/`width`/`height` from `films/remocn-reel/theme.ts` rather than
`BASE_FPS`/1920x1080.

### 4.3 Easing helpers

`video/src/anim.ts` exports `easeOut` (front-loaded, `Easing.bezier(0.16, 1,
0.3, 1)`) and `easeInOut` (symmetric, `Easing.bezier(0.65, 0, 0.35, 1)`), plus
`ramp()` (a clamped `interpolate` wrapper) and `sceneOpacity()` (fade in then
out). `films/aside-cut/primitives.tsx` additionally exports `enter()`, a
one-line wrapper around `ramp(..., easing: easeOut)` for the house's
"standard brisk entrance, then hold" shape; several `WillowAsideCut.tsx` beats
call `enter()` rather than reimplementing the ramp.

The vendored Remocn code has its own, separate easing set: `easings` and
`springs` exported from `video/src/lib/remocn-ui/motion.ts` (`EasingName`,
`SpringName` types). These are not merged with `anim.ts`; a prototype mixing
house primitives and Remocn components will have two easing vocabularies in
scope.

### 4.4 Font loading

`video/src/font.ts` loads Geist via `@remotion/google-fonts/Geist` and
exports `fontFamily` and `FONT_STACK` (family plus `TYPE.fallback` from the
brand). The family and weights are declared once here; nothing else in the
project calls `loadFont` directly. A prototype should `import { fontFamily }
from "@/font"` (or a relative path) rather than loading a font itself.

### 4.5 Colour and token definitions

Single source of truth: `video/src/brand/` (`contract.ts` for the
`BrandScheme`/interfaces, `index.ts` for the resolved values, backed by one
JSON file per `STRUCTURE.md`). Exports: `BRAND`, `COLORS` (the default
scheme), `SCHEMES` (all named schemes, e.g. `.dark`/`.light`), `ACCENT`,
`DATA_HUES`, `SHADOW`, `RADIUS`, `GRADIENT`, `MARK`, `TYPE`, `TINTS`, plus the
`EMPHASIS` constant and helper functions (`emphasis()`, `dataHue()`,
`assertRenderable()`, `withAlpha()`, etc., re-exported from `contract.ts`).

**House rule, stated in both `STRUCTURE.md` and `docs/toolkit.md`:** "A hex
literal outside `willow.json` is a bug," with three named exceptions (mask
gradients, the vendored Remocn primitives, and illustrations that
deliberately depict a different, non-Willow product). A new prototype should
read colours from `@/brand` (or a film-local palette built from it, like
`films/aside-cut/palette.ts`'s `STAGE`), never write a hex literal directly,
except inside one of those three named exceptions.

`COLORS.accent` can be `null`; read `COLORS.action` for "this is interactive"
and `EMPHASIS` for "this is decoration." Both happen to be the same hex in
Willow today, which the docs flag as an easy distinction to lose.

### 4.6 Lint / typecheck commands

```bash
cd video
npm run typecheck   # tsc --noEmit
```

Confirmed clean on this pass (exit code 0, no output). **No lint command
exists** (no ESLint, Biome, or Prettier config found in `video/`).

### 4.7 Determinism rules

Stated identically in `README.md` and `docs/toolkit.md`, enforced by
convention only (no automated check found beyond visual/render inspection):

- Never use `Math.random()`. Use `rand(seed)` from
  `films/aside-cut/primitives.tsx` (a deterministic sine-hash) for anything
  needing pseudo-randomness, or a project-local equivalent.
- Never use `Date.now()` or any wall-clock read.
- Never use CSS animations or transitions; drive everything from the frame
  number.
- 3D content must be driven by `useCurrentFrame()`, never React Three
  Fiber's own `useFrame()` (which runs on wall-clock time and will flicker
  across a render).
- Headless Chrome needs the ANGLE renderer for WebGL; already the project
  default in `remotion.config.ts`, do not pass `--gl=angle` manually.

None of these are lint rules today; a prototype task spec should restate them
explicitly rather than assume a linter will catch a violation.

---

## 5. Test and verification story

### 5.1 What exists

There is **no test runner** configured for `video/` (no Jest, Vitest,
Playwright component tests, or similar found in `package.json` or the
directory tree). Verification is: type-checking, composition listing, and
visual inspection of a still or a render.

| Command | What it checks | Confirmed this pass |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Whole-project type correctness | Yes, exit 0 |
| `npx remotion compositions src/index.ts` | Every `<Composition>` in `Root.tsx` is discoverable, with its fps/dimensions/frame count | Yes, returned 21 ids, see 5.2 |
| `npx remotion still src/index.ts <CompId> out/frame.png --frame=<N>` | One composition actually renders one frame without throwing | Yes, rendered `SandboxThree` frame 30 to a PNG in about 2.4s |
| `npx remotion render src/index.ts <CompId> out/<name>.mp4` | Full render | Not run (rule: do not run a full render) |
| `ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 out.mp4` | A rendered file's duration, sanity-checks against the expected frame count | Documented in `docs/toolkit.md`'s workflow step 6, not re-run here |

### 5.2 Live composition list (this pass, `npx remotion compositions src/index.ts`)

```
WillowPoly                     30fps  1920x1080   5320f (177.33s)
WillowPoly60                   60fps  1920x1080  10640f (177.33s)
WillowAsideCut                 30fps  1920x1080   1140f (38.00s)
SoftReveal                     30fps  1920x1080   1812f (60.40s)
InversionLab                   30fps  1920x1080    336f (11.20s)
WillowSession                  30fps  1920x1080   1143f (38.10s)
WillowSpatial                  30fps  1920x1080    750f (25.00s)
TrialsFeature                  30fps  1920x1080   1800f (60.00s)
WorkshopClaudeScienceSurvey    30fps  1920x1080   1661f (55.37s)
WorkshopClaudeScienceA         30fps  1920x1080    165f (5.50s)
WorkshopClaudeScienceB         30fps  1920x1080    260f (8.67s)
WorkshopClaudeScienceC         30fps  1920x1080    422f (14.07s)
WorkshopClaudeScienceD         30fps  1920x1080    502f (16.73s)
WorkshopClaudeScienceE         30fps  1920x1080    240f (8.00s)
SandboxThree                   30fps  1920x1080    150f (5.00s)
SandboxLottie                  30fps  1920x1080     60f (2.00s)
SandboxRemocn                  30fps  1920x1080     90f (3.00s)
SandboxSpeaker                 30fps  1920x1080    330f (11.00s)
SandboxSpeakerPhotoreal        30fps  1920x1080    300f (10.00s)
RemocnReel                     30fps  1920x1080    834f (27.80s)
SoundLab                       30fps  1920x1080   2249f (74.97s)
```

21 total. This confirms `README.md`'s stated count of 19 is stale by two
(likely `TrialsFeature` and `SoundLab`, the two most recently added by their
position in `Root.tsx`); worth a one-line fix when someone next touches that
file, out of scope for this survey.

### 5.3 Fastest way to check one new composition without a full render

`remotion still` on a single frame is the cheapest real signal (a couple of
seconds; confirmed above). For checking motion over a short span rather than
one instant, `docs/toolkit.md` recommends iterating on stills over clips
generally ("a still is about a second; a 60s film is about twenty"), and
Manim's `-n <start>,<end>` partial-render flag is the only documented
"render a frame range" mechanism found; no equivalent `--frames` range flag
was found documented for the Remotion `render` command itself in this
project's own docs (Remotion's CLI does support frame-range rendering
generally; whether this project has adopted it was not established, see open
questions).

The live preview (`npm run studio`, or `npx remotion studio
<entry.ts>` for a lab root per 3.3) is the other fast path: scrub the
timeline without rendering anything to disk at all.

---

## 6. Cost of a new prototype

Two different skeletons, matching the two patterns most likely to be chosen
(3.1 vs 3.3). Both assume the technique itself is a small, isolated visual
(the scope implied by "prototype the most promising techniques" against a
catalogue of already-scoped, timestamped techniques), not a multi-beat film.

### 6.1 Skeleton A: `workshop/current/`-style single component (extends the shared root)

Files created:

- `video/src/workshop/current/<Technique>.tsx` (one file). Exports
  `<TECHNIQUE>_DUR: number` and `<Technique>: React.FC<{ dur?: number }>`.
  Roughly 40 to 120 lines depending on the technique's visual complexity,
  based on the size of the five existing files in this folder (the smallest,
  `ContrastPayoff.tsx`, and largest were not both fully read this pass, but
  `BrandSettleKinetic.tsx`/`ClaudeScienceA.tsx` together are under 20 lines
  for the wrapper, so most of the budget is the technique's own JSX/motion
  math).

Files edited:

- `video/src/Root.tsx`: add one import block (2-6 lines) and one
  `<Composition>` block (about 7 lines).
- `video/package.json`: add one `workshop:<technique>` script line.
- Optionally `video/src/workshop/current/ClaudeScienceSurvey.tsx` (or a new
  survey file) if the prototype should also appear in a stitched reel: a few
  lines added to its `D`/`FROM` objects and one `<Sequence>` block (about 6
  lines).

Total: 1 new file (~50-150 lines), 2-3 edited files (~15-25 lines of diff
total), all in shared/contended files.

### 6.2 Skeleton B: private lab root (isolated, per 3.3)

Files created:

- `video/src/films/<technique-or-film>/lab/entry.ts` (3 lines, copy the
  `registerRoot` pattern verbatim).
- `video/src/films/<technique-or-film>/lab/Root.tsx` (10-20 lines: one or a
  handful of `<Composition>` blocks, one per candidate implementation of the
  technique).
- One component file per candidate, e.g.
  `video/src/films/<technique-or-film>/lab/<Candidate>.tsx` (40-150 lines
  each, same order of magnitude as Skeleton A's single file).

Files edited: **none** in the shared registry. A durable npm script is
optional; if wanted, one line added to `package.json` in the same style as
`sandbox:*`/`film:*`.

Verification for either skeleton: `npm run typecheck`, then either
`npx remotion compositions src/index.ts` (Skeleton A) or
`npx remotion compositions src/films/<x>/lab/entry.ts` (Skeleton B) to
confirm the id registers, then a still render of the new id.

### 6.3 Shared cost regardless of skeleton

Every technique prototype will also need, at minimum:

- A design-frame duration decision (a single number, or computed from
  beat-style sub-durations as `films/aside-cut/beats.ts` does for a whole
  film; a single technique demo likely just needs one constant).
- A decision on palette: read `@/brand` directly, or build a small
  film-local palette object the way `films/aside-cut/palette.ts` does. Do not
  hardcode hex values (4.5).
- A decision on whether it needs `Ambient` as a backdrop (used by every
  `workshop/current/` and most `tool-demos/` compositions) or a bespoke
  background.

None of this requires touching `video/remotion.config.ts`,
`video/src/index.ts`, or `video/tsconfig.json`; those are stable and no
task should need to edit them.

---

## Open questions for the plan author

1. **Which gallery pattern should new prototypes use?** Section 3 found four
   live patterns with different tradeoffs (contended shared file vs.
   isolated root; visible in main Studio vs. not). This survey did not
   decide between them because that is a plan-level call, not a discovery
   fact. Picking one per prototype (or one for all of them) should happen
   before task specs are written, or different subagents will independently
   invent different conventions.

2. **Should Tier C techniques (2.3, 2.5, 3.6, 5.6, 5.7, and others private to
   `WillowAsideCut.tsx`) be exported from that file, or copied into new
   prototype files?** Exporting touches a shared, actively-edited file for
   what might be a one-line `export` keyword change per component; copying
   avoids that edit but risks the copy drifting from the original. This
   should be decided per technique, not left implicit in a task
   description that says "reuse X."

3. **Is `README.md`'s stated composition count (19, actually 21) the only
   piece of stale documentation, or are there others not caught by this
   survey?** `STRUCTURE.md`'s "Where new work goes" table also does not
   mention the private lab-root pattern (3.3) despite it existing in two
   films. A prototype task spec that only tells a subagent to "read
   STRUCTURE.md" will not discover that pattern; the plan should either
   point at this document or restate the pattern directly in task specs.

4. **Does Remotion's CLI support a frame-range render flag in this project's
   configured version, and if so what is the exact syntax?** Section 5.3
   could not confirm a `--frames` (or similarly named) range flag for
   `remotion render` from this project's own documentation; only Manim's
   analogous `-n <start>,<end>` flag was confirmed. If a fast
   "render just a few seconds to check motion" path matters for the
   prototype workflow, this should be checked against the installed
   `@remotion/cli` version's own `--help` output before task specs assume it
   exists.

5. **How many of the 15 "built" Aside techniques beyond the five flagged
   ones are Tier A/exported vs. Tier C/private?** This survey confirmed the
   file locations and defect status of the five explicitly flagged
   techniques (2.3, 2.5, 3.6, 5.6, 5.7) plus several adjacent ones found
   along the way (1.1, 1.6, 2.2, 3.1, 3.11, 5.0, 5.1, 5.10), and found that
   almost everything inside `WillowAsideCut.tsx` itself is Tier C (private).
   A full line-by-line audit of every remaining catalogued Aside technique
   against `WillowAsideCut.tsx` was not completed in this pass; if a
   specific prototype task depends on one not listed in section 2, verify
   its export status before writing the task spec.

6. **Are the vendored Remocn components (2.3) meant to be used in new
   prototypes at all, or only in the existing `RemocnReel`/`SandboxRemocn`
   demos?** `docs/tooling-policy.md` says to treat Remocn "as a library to
   shop in," which suggests yes for the timeline UI primitives specifically,
   but the fps-mismatch risk in 4.2 is real and unresolved by any existing
   code; a prototype combining a Remocn primitive with `useDesignFrame()`
   content is untested territory.

---

## Summary

- **A gallery/lab pattern already exists, in four overlapping forms**, not
  one. The closest fit for a batch of independent technique prototypes is
  the private lab root (`films/*/lab/entry.ts` + `Root.tsx`), already used
  by the `spatial` and `falcon` films, because it is the only one of the four
  that adds zero edits to the shared, actively-contended `src/Root.tsx`.
- **Reusable primitives found: 9 Tier A exports** in
  `films/aside-cut/primitives.tsx` (`enter`, `rand`, `TypeOn`, `WordRise`,
  `RedactionBlock`, `Chip`, `ChipPile`, `WordRoulette`, `Pointer`), plus
  **4 house-utility modules** (`anim.ts`, `timing.ts`, `font.ts`, `config.ts`)
  and **5 generic exported components** (`Ambient`, `KineticText`,
  `StreamText`, `Cursor`, `Eyebrow`), plus **7 vendored Remocn components**
  with their own theming layer. Separately, **at least 20 techniques
  implemented inside `WillowAsideCut.tsx` exist only as private, unexported
  code**, including all five of the specifically flagged defective
  techniques; reusing any of them requires a copy or an export, not a plain
  import.
- **Exact command sequence to add and verify one new composition**
  (Skeleton A shape): create the component file exporting a duration
  constant and the component; add an import and a `<Composition>` block to
  `video/src/Root.tsx`; add a script line to `video/package.json`; then run
  `npm run typecheck`, `npx remotion compositions src/index.ts` (confirm the
  new id appears), and `npx remotion still src/index.ts <Id> out/frame.png
  --frame=<N>` (confirm it renders one frame). For the isolated-lab shape
  (Skeleton B), the same three verification commands point at
  `src/films/<x>/lab/entry.ts` instead of `src/index.ts`, and no shared file
  needs editing at all.
- **Three biggest risks or unknowns for someone writing prototype task
  specifications:** first, most of the "already built" Aside techniques a
  task might say "reuse" are private to one large, concurrently-edited film
  file and are not actually importable, so a task spec must say explicitly
  whether the subagent should copy or export; second, there is no linter and
  no test runner, so a task spec's only automatic safety nets are
  `tsc --noEmit` and a still render, both of which must be named explicitly
  in the spec or a subagent may skip verification entirely; third, the
  gallery pattern choice (four live options, section 3) is undecided, so
  without a plan-level ruling different prototype tasks executed by
  different subagents will likely invent different, incompatible
  conventions for where their own work lives.
