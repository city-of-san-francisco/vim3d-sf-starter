# Salesforce Tower Skyline Equalizer

A standalone Vim3D Spec 2 demo from San Francisco Data. It stages the starter's
Salesforce Tower, Transamerica Pyramid, 181 Fremont and 555 California models
along a composed twilight waterfront. The layout and light show are artistic,
not a survey or a depiction of the buildings' actual lighting.

## Run

From the repository root, with Node 22+ and pnpm:

```sh
pnpm install --frozen-lockfile
node packages/sf-scenes/scenes/salesforce-skyline-equalizer/serve.mjs
```

Open the localhost URL printed in the terminal. The demo plays silently in a
WebGL browser until you select **Play soundtrack**. Use **Mute soundtrack** to
return to silent playback. Stop the server with Ctrl+C. No microphone, downloaded
audio, data service, or generated district scene is needed.

Append `?frame=0` to the viewer URL for the still at the crown's bass peak,
`?frame=6` for the 181 Fremont echo, or `?frame=12` for the 555 California echo.
Remove the parameter to play the loop again.

## Follow the flow

| Feature | Spec 2 route | Visible result |
| --- | --- | --- |
| Bass, mid and high bands | `/audio/spectrum` (`audio:fft`) → `/ch/crown-*` → emission expressions | Three LED crown bands |
| Envelope | `/audio/level` (`audio:envelope`) → `/ch/floor-glow` → emission expressions and object refs | Ohana Floor glass bands and the reveal above them |
| High band and envelope blend | `/ch/beacon-pulse` → emission expressions | Transamerica Pyramid beacon |
| Delayed bass | `/audio/echo-*` → expressions on Salesforce phase-carrier objects → `ref` | 181 Fremont at +200 ms; 555 California at +400 ms |

`score.mjs` generates a four-second score and its normalized features from the
same voice envelopes. These are synthetic features, not browser FFT or microphone
measurements. The viewer supplies them to `evaluateFrame` at 30 fps. Spec 2
audio ports are frame-local, and `ref` does not time-shift an object parameter.
The host therefore samples the looping score six and twelve frames back, while
the scene uses same-frame object refs to copy and attenuate those signals.
An alternate audio host can supply measured features and buffer the same two
delays. The server generates `landmarks.inc` from the starter's landmark
builders and `twilight.hdr` from its atmospheric sky generator; no generated
assets are checked in. With those assets but no supplied audio features, the
scene only shows baseline lighting.

Run the focused Spec 2 evaluation test:

```sh
node --test packages/sf-scenes/test/salesforce-skyline-equalizer.test.mjs
```
