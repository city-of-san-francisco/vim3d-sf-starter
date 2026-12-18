---
name: constructive-3d-channel-expressions
description: Drive scene parameters with channel expressions. Use for `expr`, `$F`/`$T`/`$TAU`, `ch()`, `chf()`, `cht()`, `chramp()`, `/ch` channel nodes and operators, `range`, audio-reactive or plugin channels, point expressions (`@name`), and the diagnostics they raise.
---

# Channel expressions

An expression is a formula that sets one number every frame: a position, an angle, a colour component, a channel input. The normative text is the [Constructive3D specification](https://github.com/constructive-io/constructive-3d/blob/main/docs/SPEC.md): §1 for paths, §3 for the expression language, §4 for evaluation order, §5 and §7 for audio, plugin contexts and point attributes. When this skill and the spec disagree, the spec wins.

Use [Scene authoring](../constructive-3d-scenes/SKILL.md) for general scene syntax and [SF Scenes](../sf-scenes/SKILL.md) for this repository's recipes. District graphs here are stored and run as [FBP](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/SKILL.md) graphs; see [Expressions and FBP](#expressions-and-fbp) for how the two meet.

## The shape of it

```c3d
load channel ramp.chan
name ramp
add sphere 4
name hero
expr /obj/hero/ty "2 + 8 * ch('/ch/ramp')"
expr /obj/hero/tx "cos($T * $TAU)"
range /obj/hero/ty 0 10
```

- `expr TARGET "EXPRESSION"` drives one writable scalar. TARGET is an absolute path (`/obj/NAME/PARAM`, `/ch/NAME/value`, or a plugin node's numeric input).
- The expression is one scene word: wrap it in double quotes and put paths in single quotes inside it.
- One driver per port. A second `expr`, `register` or `ref` active on the same port at the same time is an error, even if both would give the same value. A port fed by a table cannot also take an expression.
- A driver overrides the authored value for that frame without changing it. `expr` writes absolute values, including rotation angles.
- `range TARGET MIN MAX [clamp|error]` bounds the result before anything reads it. `clamp` is the default; `error` reports `range-violation`.

## Variables

| Name | Value |
| --- | --- |
| `$F` | Sample frame (integer in object expressions; may be fractional inside a sampled channel). |
| `$T` | `$F / $FPS`, in seconds. |
| `$FPS` | Scene frames per second (default 30). |
| `$NFRAMES` | Configured clip length in frames. An error when no length is configured. |
| `$PI`, `$TAU`, `$E` | Constants; `$TAU = 2 × $PI`, so `sin($T * $TAU)` completes one cycle per second. |

There are no user variables, assignment, strings, or host JavaScript. Paths are literals; they cannot be computed.

## Operators and functions

Precedence from loosest to tightest: `+ -`, then `* / %`, then unary sign, then `^`. Sums and products associate left. `^` associates right and binds tighter than a leading sign: `-2^2 = -4`, `2^3^2 = 512`. `%` is a signed remainder; use `modulo(a,b)` for a result that wraps positively.

| Functions | Notes |
| --- | --- |
| `sin cos tan atan2(y,x)` | Radians. `deg(x)` and `rad(x)` convert. |
| `abs floor ceil round sign` | `round` sends ties toward positive infinity. |
| `min(x,...) max(x,...) clamp(x,lo,hi)` | `clamp` needs `lo <= hi`. |
| `lerp(a,b,u)` | Not clamped. |
| `fit(x,a,b,c,d)` | Remap `a..b` to `c..d`, clamped; needs `a < b`. `efit` is the unclamped form. |
| `fit01(x,c,d) fit10(x,c,d) fit11(x,c,d)` | Clamped remaps from 0→1, 1→0 and −1→1 to `c..d`. |
| `smoothstep(a,b,x)` | Needs `a < b`. |
| `pow sqrt exp log` | Real results only: `sqrt` of a negative or `log` of a nonpositive number is an error. |
| `modulo(a,b)` | `a - b × floor(a/b)`; nonzero divisor. |
| `rand(seed)` | Deterministic hash in [0, 1). |
| `noise(x[,seed])` | Deterministic 1D value noise in [−1, 1]; integer lattice, so scale `x` to set the speed. |

Division or remainder by zero, a domain error, or any non-finite result is a diagnostic, never `NaN` in a snapshot. `rand` and `noise` are pure functions of their arguments, so a frame renders the same whether it is reached by playing or by seeking.

## Reading values

| Call | Reads | At |
| --- | --- | --- |
| `ch(path)` | A channel output, or a scalar object parameter | The current sample frame (channel) or scene frame (object). |
| `chf(path, f)` | A channel only | Frame `f`, signed and possibly fractional. |
| `cht(path, t)` | A channel only | `t × $FPS`. |
| `chramp(path, u)` | A `ch:ramp` node | Position `u`, clamped to [0, 1]. |

- `ch('/obj/hero/tx')` returns the authored or driven local parameter, not a value adjusted by a world constraint.
- `chf('/ch/music/travel', $F - 20)` is a 20-frame delay; `cht('/ch/ramp', $T * 0.5)` plays a channel at half speed. Off-time reads do not run `at` events for the queried time.
- Inside a channel that is being sampled off-time, `$F`, `$T` and a plain `ch()` use the queried time, so a delay applies to everything upstream of it.
- `chf` and `cht` on an object path fail with `off-time-object-reference`.

### Paths

| Form | Meaning |
| --- | --- |
| `/obj/hero/tx` | A scalar parameter of an object. |
| `/ch/music/bass` | Output `bass` of channel node `music`. |
| `/ch/ramp` | Short for `/ch/ramp/value` when the node has exactly that one output. |
| `tx`, `./tx` | A parameter of the node that owns the expression. |
| `../ramp`, `../hero/tx` | A peer in the same context; `..` is a path scope, not a transform parent. |

Paths are case-sensitive and resolved at compile time, after all `name` commands. An unresolved path or ambiguous shorthand is a compile diagnostic.

Scalar ports: every transform has `tx ty tz`, `rx ry rz`, `sx sy sz`. Materials and lights have `diffr diffg diffb diffa` plus the matching `spec*` and `amb*` components, and materials have `shine`. Cameras add `fovy`, `znear`, `zfar`. Colour components are clamped to [0, 1] unless you declare a `range`.

## The `/ch` context

`/ch` is the network of time-varying numbers. It is evaluated after audio and before geometry and objects, so **a channel may read other channels and audio, never an object** (`channel-object-reference`).

| Create it with | You get |
| --- | --- |
| `load channel FILE.chan` | One `value` output from a table of `x y` rows, one row per frame, `step` sampled and wrapping by default. |
| `load channel FILE.json` | Named outputs from `{"sampleRate":30,"boundary":"clamp","interpolation":"linear","channels":{"bass":[0,1],"onset":[0,0]}}`. |
| `add channel` | An empty channel whose `value` you drive: `expr /ch/wave/value "$F + ch('../ramp')"`. |
| `add /ch/NAME ch:ramp` | A curve read with `chramp`. `set stops [{"pos":0,"value":0,"interp":"smooth"},{"pos":1,"value":1}]`; `interp` is `linear`, `smooth` or `constant`. |
| `add /ch/NAME ch:limit` | Clamp, `loop` or `zigzag` between `min` and `max`, with optional `quantize`. |
| `add /ch/NAME ch:lag` | Ease toward the input with `lagUp` and `lagDown` time constants in seconds. |
| `add /ch/NAME ch:spring` | A damped spring that follows the input (`stiffness`, `damping`, `mass`). |
| `add /ch/NAME ch:filter` | A `gaussian` or `box` average over `width` seconds. |

Name a channel right after creating it (`name ramp`); unnamed ones are `ch1`, `ch2`, …. Feed an operator with `connect /ch/SOURCE /ch/NAME/value` or `expr /ch/NAME/value "..."`, and read it as `ch('/ch/NAME')`. `set extend hold|cycle` changes what a channel does outside its samples (`cycle` needs a configured frame count on procedural channels).

`register OBJ PARAM CHANNEL [FREQ SCALE OFFSET SHIFT]` is the table-driven shorthand for the same thing; prefer `expr` when you need any arithmetic.

Lag, spring and filter are computed from the scene's inputs from frame zero, not from playback state, so seeking gives the same answer as playing. They need history, so they cannot follow live or current-frame-only audio; `ch:limit` can.

## Audio and extension channels

- **Recorded features (portable).** Analyse the audio ahead of time and load a JSON track with ports such as `loudness`, `bass`, `mid`, `treble`, `onset`, `travel`. This is the deterministic route and supports `chf`/`cht`.

  ```c3d
  load channel features.json
  name music
  add cube
  name speaker
  expr /obj/speaker/ty "fit01(ch('/ch/music/bass'), 0, 2)"
  expr /obj/speaker/tx "chf('/ch/music/travel', $F - 20)"
  range /obj/speaker/ty 0 2
  ```

- **`/audio` nodes (host-supplied).** `audio:file`, `audio:mic`, `audio:fft` (`bass`, `mid`, `high`, `centroid`, `flux`) and `audio:envelope` expose numbers the host passes in for each frame. Read them with `ch('/audio/NAME/PORT')` from a channel, object or plugin expression. They exist for the current frame only: no off-time reads, and a deterministic export needs recorded inputs.
- **Plugin contexts.** A host can register contexts and node types. `expr /CTX/NAME/INPUT "..."` drives a numeric plugin input, and inside it `ch()` reads any numeric source at the current frame. Built-in expressions cannot read plugin outputs, and `chf`/`cht` still read only built-in channels.
- Evaluation order is audio → channels → geometry → objects → media → projectors → evaluate plugins → output plugins. A dependency cannot point at a later stage.

## Point expressions

`geo:attributeSet` evaluates an expression once per point rather than once per frame. It uses the same operators and functions, with `@` references in place of channels:

```c3d
use @constructive-3d/core
add /geo/heights geo:attributeSet
set attributes [{"name":"height","expression":"@floors * 3 + @distance / 10"}]
connect /geo/lots/points /geo/heights/points
```

- `@name` reads a numeric attribute (a top-level sample field first, then `attributes`); `@position.x`, `@tangent.z` read a vector component; `@index` and `@total` give the point's place in the set.
- `$PI`, `$TAU` and `$E` work. `$F`, `$T`, `$FPS`, `$NFRAMES` and every `ch*()` call do not: geometry nodes are pure functions of their props and inputs.
- Entries run in order, so a later entry can read an attribute written by an earlier one. `geo:attributeRandom` supplies seeded per-point numbers, integers and weighted choices to feed them.
- `@` is a syntax error in `expr`. To vary geometry over time, drive a numeric node input with `expr` or `connect` instead.

## Patterns used in this repository

Scenes here are generated, so expressions are emitted by JavaScript in [`src/c3d.mjs`](../../../packages/sf-scenes/src/c3d.mjs) and [`src/characters/animation.mjs`](../../../packages/sf-scenes/src/characters/animation.mjs). Edit the recipe or the emitter, not the output in `dist/`.

```c3d
# Camera orbit that eases to a stop after 8 s
expr /obj/Orbit/tx "120 + 300 * cos(0.4 + 1.2 * clamp($T / 8, 0, 1))"
expr /obj/Orbit/tz "-40 + 300 * sin(0.4 + 1.2 * clamp($T / 8, 0, 1))"

# Looping pulse on an emissive colour, offset per lamp by a phase
expr /obj/lamp3/ambr "0.9 * (0.06 + 0.94 * pow(0.5 + 0.5 * cos($TAU * (0.3 - $T * 0.5)), 3))"

# Walk cycle: a ramp per joint axis, replayed every 1.2 s with a per-character phase
add /ch/hip-rx ch:ramp
set stops [{"pos":0,"value":-20},{"pos":0.5,"value":20},{"pos":1,"value":-20}]
expr /obj/hip/rx "chramp('/ch/hip-rx', ($T / 1.2 + 0.25) % 1)"
```

Keep `$T` nonnegative when using `%` for a loop, or use `modulo`.

## Expressions and FBP

Constructive3D stores a compiled scene as an FBP graph in the `@fbp/spec` storage schema (spec §2), and this starter builds each district from FBP graphs in [`districts/`](../../../packages/sf-scenes/districts/) with `@fbp/evaluator`. Read the [FBP skill](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/SKILL.md) and its [types](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/references/fbp-types.md), [spec](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/references/fbp-spec.md), [evaluator](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/references/fbp-evaluator.md) and [graph editor](https://github.com/constructive-io/fbp/blob/main/.agents/skills/fbp/references/fbp-graph-editor.md) references before editing graph structure.

- Every reference in an expression, including one inside a `chf`/`cht` time argument, becomes a dependency edge in the graph. That is what orders evaluation and what cycle detection walks.
- The FBP graph editor recognises `ch("...")` and `$VAR` in property values and shows them as connected parameters. Both quote styles are valid in the expression grammar; scene text needs single quotes only because the whole expression is already inside double quotes.
- An FBP edge's `channel` field (`"main"`, `"error"`, …) names a routing lane between nodes. It is unrelated to the `/ch` context.

## Check it

| Diagnostic | Usual cause |
| --- | --- |
| `channel-object-reference` | A `/ch` expression reads `/obj/...`. Move the formula onto the object, or feed the channel from another channel. |
| `off-time-object-reference` | `chf`/`cht` given an object path or a relative parameter such as `'ty'`. |
| `range-violation` | A `range ... error` bound was exceeded. |
| `dependency-cycle` | Two drivers read each other; `dependencyPath` lists the loop in order. Changing the sample time does not break a cycle. |
| `overlapping-drivers` | Two drivers active on one port. |
| `expression-syntax` | Unknown function or variable, an `@` reference outside a point expression, or a computed path. |

1. Compile and evaluate a few frames far apart with `@constructive-3d/core` (`compileScene`, then `evaluateFrame`), and read `channels` and each object's parameters in the snapshot. Pass `fps` and `frameCount` if the scene uses `$NFRAMES` or `cycle`.
2. Compare against the upstream [conformance cases](https://github.com/constructive-io/constructive-3d/tree/main/conformance/v2/cases) (`channels`, `ch-operators`, `ranges-and-fit`, `audio`) and their [expected snapshots](https://github.com/constructive-io/constructive-3d/tree/main/conformance/v2/expected) when behaviour is unclear.
3. In this repository, run `pnpm build && pnpm check && pnpm test`, then render frames from the start, middle and end of the motion: `pnpm render dist/<name>.c3d --frames 0-120:60 --out dist/<name>-render`.
