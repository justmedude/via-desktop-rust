# Deferred keyboard scenes and startup phases

Development experiment measured November 29, 2026, after v0.1.3. This work is not
in the published v0.1.3 binary. The candidate creates only the active keyboard
scene initially, mounts other scenes on first active visit, and retains committed
scenes through Settings/Console and other hidden routes. Existing tester cleanup
remains; hidden tester effects no longer reset the selected configuration layer.

## Startup and first-use results

Apple M4, 16 GiB RAM, macOS 27.2.1, Alice75 over USB, AC power. Three alternating
pairs, one successful warm-up per variant excluded. Both show 2D and use the same
opt-in phase profiler. All accepted runs loaded the full keymap, remained visible
at readiness, and exited normally using Command-Q.

| Metric, median (range) | Current scene behavior | Deferred scenes |
| --- | ---: | ---: |
| Process launch → ready | 1.015 s (1.006–1.053) | 0.953 s (0.907–1.000) |
| Keymap-ready → presentation proxy | 121 ms (121–126) | 59 ms (57–60) |
| Startup canvas count | 274 | 83 |
| Startup text drawing calls | 233 | 104 |
| First Key Tester visit | 78 ms (72–84) | 96 ms (94–118) |
| First Design visit | 79 ms (75–82) | 89 ms (89–90) |
| Key Tester revisit | 58 ms (57–64) | 54 ms (54–61) |
| Return to Configure after revisit | 61 ms (61–62) | 60 ms (59–69) |

Median startup was **6.1% shorter** (about 62 ms). The candidate created **69.7%
fewer canvases** and made **55.4% fewer text drawing calls** at startup. After
visiting both tools, it reached the same 274 canvases; the saving defers work
rather than eliminating all of it.

The cost appears on first use: median Key Tester readiness was 18 ms longer and
Design 10 ms longer. Revisits were similar within this small sample. No CPU,
RSS, battery, sustained frame-rate, or physical input-latency improvement was
measured. Fewer canvases are not a measured RAM saving.

## Startup phase timings

Elapsed milliseconds inside frontend tasks, medians. These are nested and may
include awaiting native I/O or React work between awaits; do not sum this table
with native round-trip timings or presentation intervals.

| Frontend phase | Control | Candidate |
| --- | ---: | ---: |
| Catalog / persisted definitions initialization | 19 | 19 |
| Compatible-device discovery | 10 | 8 |
| Protocol lookup | 10 | 10 |
| Definition resolution | 0 | 0 |
| Keycode version | 0 | 0 |
| Macro loading | 43 | 43 |
| Layout options | 0 | 0 |
| Lighting/menu loading | 28 | 30 |
| Full keymap task | 128 | 111 |
| Keymap byte decoding | 0 | 0 |
| Redux layer dispatch | 0 | 1 |

Definitions were already available locally. Zero-valued small phases are below
useful timing resolution here, not evidence that they have no cost. The keymap
task includes I/O, decoding, dispatch, and intervening scheduling; it is not a
pure USB latency measurement.

| Native bridge elapsed time, median | Control | Candidate |
| --- | ---: | ---: |
| Enumeration | 10 ms | 7 ms |
| Open | 6 ms | 6 ms |
| Other command exchanges | 75 ms | 76 ms |
| Batched keymap reads | 62 ms | 61 ms |

Every run used four keymap bridge calls and 28 USB requests. Native round trips
include queueing, device I/O, IPC, and scheduling. The essentially unchanged
native keymap interval points to avoided frontend work as the main benefit.
The post-keymap presentation interval fell by approximately the same 62 ms as
median process-to-ready time. This does not isolate a language-runtime effect.

## Measurement and validation details

The startup proxy ends after full keymap readiness, `document.fonts.ready`, and
two animation frames. It is not a physical pixel/display measurement. Route
latency starts at history navigation and waits for a matching route canvas,
font readiness, and two animation frames. It excludes input dispatch and does
not wait for the existing 250 ms slide animation to finish. Tabs were opened
through the app UI in this order: Tester, Configure, Design, Configure, Tester,
Configure. Route canvases were verified on every recorded transition.

Two initial restricted-process calibration launches aborted during macOS AppKit
application registration, before the UI/profiler started. A subsequent calibration
exposed an incomplete bridge counter hook. Those attempts contributed no accepted
samples. After correcting the launch environment and counter hook, both warm-ups
and all six measured runs completed normally; no further crash reports appeared.

Validation passed 42 JavaScript tests, including real React scene lifecycle,
local-state retention, loading/deep-link recovery, and hidden-tester layer
regressions; 15 Rust unit tests; TypeScript; native build/signature checks; and
clean application of all patches to pinned upstream. One opt-in hardware unit
test remains ignored in the default suite. No mappings were edited in the UI.

The measurement window is small, on one machine and board, with OS caches and
local app settings retained and other desktop activity not fully controlled.
The profiler adds overhead to both variants. This comparison does not benchmark
cold boot, other boards, concurrent devices, sleep/wake, or reconnects. Do not
combine its percentage with the earlier [3D removal pilot](2d-only.md): the
baseline, code, and measurement windows differ.

## Inspect or repeat

[Sanitized six-run reports and summary](deferred-keyboards-results.json) contain
only phase/bridge durations, counts, route readiness, and aggregate drawing work.
No definitions, device IDs, keycodes, labels, macro contents, screenshots, or app
storage are included. Warm-ups are excluded from this public data.

Launch the executable with `--startup-profile` to emit local JSON records via
`VIA_UI_DIAGNOSTIC` on stderr. Normal launches do not install this profiler.
Records use `startupProfile: true` and distinguish `kind: startup` from `kind:
route`. Raw Tauri internals are not patched; native calls are measured at the
existing WebHID bridge boundary. Startup task/bridge phases are nested elapsed
intervals and are not additive CPU costs.
