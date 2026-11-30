# VIA Desktop Rust

An unofficial VIA desktop app that retains VIA’s familiar interface while replacing Electron with Rust and Tauri. On macOS, it uses the system WebKit engine and a native Rust USB HID backend instead of bundling Chromium and Node.js.

This is an early macOS prototype, not an official VIA release or a complete Rust rewrite. The frontend remains VIA’s React/JavaScript application.

## How it differs

- Rust `hidapi` transport for VIA/QMK raw-HID commands, with bounded timeouts and response validation.
- Tauri 2 shell using macOS WebKit.
- 2D-only interface by default since v0.1.3, with no Three.js runtime or 3D models in the shipped frontend.
- Native file export dialogs and bundled fonts.
- A substantially smaller macOS app bundle in the tested prototype.
- Upstream VIA keyboard catalog bundled for local use. Vendor-only definitions must be imported by the user; no Alice75 vendor JSON or personal keyboard layouts are included in this repository.

## 2D-only changes and benchmarks

v0.1.3 removes the 3D scenes, renderer dependencies, model loaders, and model
assets from the desktop frontend. It also replaces the remaining Three.js color
utilities and avoids legend redraws when only keycap backgrounds or CSS scale
change. VIA V2/V3 definitions, Key Tester, slider controls, and local JSON import
remain supported. The full renderer remains available as a source-build option.

A three-pair local pilot on Apple M4/16 GiB/macOS 27.2.1 with Alice75, both builds
showing 2D, found:

| Measurement | v0.1.2 full-renderer control | 2D-only candidate |
| --- | ---: | ---: |
| Median startup | 1.111 s | 0.999 s (~10% shorter) |
| Main JavaScript | 2.80 MB | 1.62 MB (~42% smaller) |
| Comparable app bundle | 15.43 MB | 13.97 MB (~9.5% smaller) |
| Median background CPU, one core | 0.185% | 0.233% |
| Median summed RSS | 395.4 MiB | 390.1 MiB |

CPU stayed low and RSS ranges overlapped substantially: **no reliable CPU or RAM
saving was demonstrated**. These are warm pilot measurements before final
color/import changes and release packaging, not exact v0.1.3 download sizes or a
general speed guarantee. Subsequent color/redraw cleanup removed another 15.2 KB
of JavaScript and avoided two paints in a deterministic test sequence; no new
end-to-end speed result is claimed for those changes.

Read the [full 2D benchmark report](docs/benchmarks/2d-only.md) for ranges,
methodology, validation, and limitations, or inspect the
[sanitized measurements](docs/benchmarks/2d-only-results.json). No personal
keyboard configuration is included in the published data.

## Earlier Electron comparison

Five measured warm launches per app after one excluded warm-up, on an Apple M4 Mac with 16 GiB RAM, on AC power. Medians:

| Measurement | Updated Electron build | Rust/Tauri prototype |
| --- | ---: | ---: |
| Launch to keyboard UI ready | 1.29 s | 1.04 s |
| Summed process RSS, including helpers | 663 MiB | 620 MiB |
| Short-window idle CPU (% of one core) | 0.37% | 1.30% |
| App bundle size | 294.4 MiB | 16.4 MiB |

The prototype had about 19% shorter median warm startup and a 94% smaller bundle. Memory savings were modest, and idle CPU was higher. This does not establish universally better speed, memory efficiency, or battery life. System WebKit is not counted in the app bundle size.

These measurements compare our updated Electron build against the earlier Rust prototype at commit `c9af281` in [via-desktop](https://github.com/justmedude/via-desktop/tree/c9af281). Both benchmark builds included a locally supplied Alice75 definition. The standalone build here omits that file and has not been rebenchmarked. The official VIA 3.0.0 binary was not the baseline because it did not launch on the test machine. See [benchmark methodology](BENCHMARKS.txt).

## Build on macOS

Requires Node.js 20 or later, npm, Git, stable Rust, and the Xcode command-line tools. Apple Silicon is the tested target.

```sh
npm ci --ignore-scripts
npm run build:frontend
npm run tauri:build
```

The frontend script downloads pinned VIA application source into the generated `.frontend/` directory and applies the included patches. Changes inside that generated checkout are overwritten on rebuild. The keyboard catalog comes from upstream VIA’s dependency lockfile; the build does not inject vendor profiles.

Output: `src-tauri/target/release/bundle/macos/VIA Desktop Rust.app`.

Apple Silicon macOS prerelease builds are available from [GitHub Releases](https://github.com/justmedude/via-desktop-rust/releases). Builds are ad-hoc signed, not Apple notarized, and have no automatic updater. Intel Mac builds are not provided.

## Keyboard definitions

Connect a VIA-compatible keyboard over USB. Keyboards present in VIA’s catalog should be recognized. For a vendor-only keyboard, obtain its definition from the vendor, enable the Design tab in Settings, and import the definition there. Use the appropriate definition version supplied by the vendor. Keep these files outside the checkout.

A hardware definition describes the keyboard; a saved layout contains personal mappings and macros. Neither needs to be committed to this project. VIA’s Save + Load pane handles personal layout backups.

## Tests

```sh
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Run these after preparing the frontend with the build steps above. Five JavaScript bridge tests and ten Rust transport tests use synthetic fixtures. They cover discovery, filtering, framing, disconnects, timeouts, malformed replies, unsolicited-report bounds, and native export bytes.

A prior Alice75 hardware test verified matching Rust/Electron exports, a reversible single-key remap read back through Electron, and full backup restoration confirmed after restart. No personal exports or macros are included here.

Optional read-only hardware probe, after building and closing other configurators:

```sh
npm run tauri:probe
```

The probe prints live keymap bytes locally. Do not paste private keyboard output into public issues.

## Hardware compatibility

Testing so far is on macOS over USB; this is not a guarantee of every feature on every firmware revision.

| Keyboard | Observed firmware protocol | Verified behavior | Remaining limitations |
| --- | --- | --- | --- |
| Feker Alice75 | VIA 12 | Layout reading, matching Rust/Electron exports, reversible single-key remap, full backup restoration after app restart | Physical keypress/knob behavior, unplug/reconnect, sleep/wake, and lighting remain unverified |
| Qwertykeys QK75 ANSI | VIA 9 | Detection, live layout reading, four-layer controls, layer switching, and imported-definition persistence after app restart; user reports basic use works | Remap/restore, export/import accuracy, physical keypress/knob behavior, unplug/reconnect, and sleep/wake remain unverified; some macro labels decode incorrectly |

The QK75 test used a locally imported V2 definition. The current vendor download matched the device ID and layout but lacked the V2-required `lighting` field; the local compatibility copy added `"lighting": "none"`, leaving the matrix and layout unchanged. This disables definition-based lighting controls and does not alter keyboard firmware or mappings. Neither that definition nor any personal configurations are distributed here.

Qwertykeys' [QK75 build guide](https://qwertykeys.notion.site/QK75-Build-Guide-b55a15fd9d704624a9c5c9ed5bd62255) also notes possible VIA macro incompatibility. Macro editing and restoration on the tested QK75 firmware are not validated. No mappings or firmware were changed during this read-only test.

## Limitations

- Other keyboards, firmware revisions, and operating systems are unverified.
- QMK’s separate HID console interface is not implemented.
- Unsolicited synchronization reports are read during command exchanges; idle notifications are not continuously consumed.
- The file export adapter implements VIA’s Blob-write flow, not the full File System Access API.
- Physical-key latency, unplug/replug, sleep/wake, lighting changes, cold startup, and battery impact have not been validated.

## License and upstream credit

GPLv3; see [LICENSE](LICENSE) and [NOTICE](NOTICE). Derived from [cebby2420/via-desktop](https://github.com/cebby2420/via-desktop), with the frontend from [the-via/app](https://github.com/the-via/app). Existing notices remain applicable. This project is independent and is not endorsed by the VIA maintainers.

Changes dated 2026-11-26 include the Rust/Tauri shell, native HID and file bridges, WebKit font/redraw patches, synthetic transport tests, and separation from the Electron wrapper. Binary releases must provide the complete corresponding source, build scripts, and applicable dependency notices; a link to an unmodified upstream release alone is insufficient.

### Local optimization work

The desktop bridge coalesces concurrent device-list requests and caches enumeration
for one second. Discovery starts at 1.5-second intervals, backs off to five seconds
when stable, and uses fifteen seconds while the window is hidden. Focus or a
visibility change triggers a fresh scan. This trades background hotplug detection
latency for fewer wakeups; manual device reloads still query the bridge.

Definition imports now explain V2/V3 mismatches, use UTF-8 text, and await storage
before reconnecting. Device reloads serialize, unresolved devices remain available
for recovery, and reopening a HID handle no longer installs duplicate input-report
listeners. Failed catalog lookups have a 30-second cooldown; a locally imported
definition bypasses that wait.

`npm test` includes deterministic discovery and recovery regressions. Run
`npm run build:frontend` first to enable the tests of patched upstream modules
(otherwise those tests are explicitly skipped). A simulated minute with one stable
device makes 14 visible-window or 4 hidden-window discovery calls, compared with
40 on the previous fixed timer. These are scan counts, not CPU or battery benchmarks.

Manual validation of this local build on Alice75: the V3-in-V2 import warning
appeared correctly, and importing the vendor definition after starting with no
stored definition restored the live four-layer configuration without restarting.
No keymap or macro writes were made during that check.

### Rendering optimization

Configure now mounts only the active keyboard canvas instead of mounting both
the keymap and key-painter canvases and hiding one with opacity. This removes
the hidden canvas's keycap mounts, drawing effects, and font listeners when
painter colors are available. A regression test checks both rendering modes,
painter switching, and current layer data. CPU and memory improvements have not
yet been measured. The 3D frame loop now pauses when the page is hidden or
on non-keyboard routes, and resumes when visible. Visible keyboard scenes render on demand; the loading scene retains continuous
rendering. Animated properties schedule frames through React Three Fiber, and
keycap texture updates explicitly request a frame. Key-color conversions are memoized,
and label memoization now tracks the keycode dictionaries it reads.

For local rendering measurements, launch the executable with `--render-profile`.
Every five seconds it prints aggregate canvas, label-paint, and animation-callback
counts to stderr. It collects no labels, keycodes, macros, or device identifiers.
The counters are disabled during ordinary launches. They measure drawing work,
not React render counts or GPU frame time.

A local Alice75 check with aggregate counters observed roughly 298–299 animation
callbacks per five seconds in the continuous 3D keyboard view, then zero across
multiple five-second samples on Settings. Hidden-window samples also reached
zero. These observations measure scheduled callbacks, not CPU percentage or
battery consumption. The 2D idle view already had zero animation callbacks.

With the on-demand renderer and spring frame driver, the visible 3D scene
reached zero callbacks in consecutive five-second idle samples. Hover animation
produced a burst of frames and settled again. Layer changes were visually
verified in the initial on-demand build; the final spring-driver build was
verified for startup and hover behavior. No keyboard mappings were written.
These are local observations, not a controlled CPU or battery benchmark.

### Local batching and scheduling work

Keymap layers can use a native read path that groups up to eight 28-byte VIA
requests (224 bytes) per JavaScript/Rust bridge call. USB reports remain sequential;
request size, address bounds, response length, command, and echoed address/size
are checked. A failed request stops the batch and closes the affected handle.
Unsolicited synchronization reports are forwarded; normal batch replies do not
enter the frontend's single-command reply buffer. The browser transport retains
its original path when native batching is unavailable.

Discovery uses a separate transport from one FIFO worker per keyboard. A slow
keyboard therefore does not hold a shared transport mutex across other devices
or enumeration. Queues are bounded at 32 pending jobs per worker and 16 registered
sessions; overload reports an error. Enumeration retires disconnected sessions.
A batch holds its keyboard worker until its at-most-eight requests finish; it
does not pipeline requests on USB or interleave writes inside a batch.

Synthetic tests compare batched and legacy layer data, partial chunks, and queue
recovery after failure. A 200-key, two-layer fixture makes four native calls versus
30 legacy calls for the same 30 USB requests. These are bridge-call counts, not
measured hardware latency improvements. A local read-only hardware test passed:
112 bytes read through one batch matched four individual reads, with no keycodes
printed or persisted. Alice75 GUI loading and layer switching also passed with the new bridge.
Multiple physical keyboards concurrently remain to be validated. The same check
found and corrected a 2D label regression from v0.1.1: keycaps now retry their
first paint when fonts become ready, without repeating a successful first paint.

### Measured batching comparison

Five alternating warm launches per build on Alice75 / Apple M4 / 16 GiB /
macOS 27.2.1, visible 2D view and AC power, with one warm-up per build excluded:

| Median | Previous transport | Batched transport |
|---|---:|---:|
| Startup to loaded keyboard | 1.035 s | 1.033 s |
| Keymap read phase | 74 ms | 75 ms |
| Keymap bridge calls | 28 | 4 |
| Keymap USB requests | 28 | 28 |
| Idle CPU, one core | 0.369% | 0.368% |
| Summed RSS | 694.4 MiB | 689.7 MiB |

Both variants used matching UI/font fixes to isolate transport changes. Idle
samples began five seconds after readiness and lasted about 20 seconds. RSS
sums include WebKit helpers and can double-count shared pages. Observed ranges
overlap: this test demonstrates 85.7% fewer keymap bridge calls, not a meaningful
startup, load-time, CPU, or memory improvement on this board. Multi-board hardware
latency was not measured.

### 2D-only desktop build

The default since v0.1.3 is 2D-only. Build with `npm run build:frontend`, followed by
`npm run tauri:build`. This forces 2D even if a 3D preference is stored, removes
the renderer selector, and keeps the key tester independent of model loading.
Slider controls and VIA V2/V3 definitions remain supported. The build rejects
3D scene modules, React Three, WebGL renderers, GLTF/Draco loaders, and GLB models
in the output. Three.js color utilities are replaced with the existing direct
RGB-to-hex conversion, verified against all 65,536 hue/saturation pairs. No
Three.js runtime modules are allowed in the 2D bundle. Keycap legends repaint
when labels, text colors, texture sizes, or fonts change; background colors
and CSS scaling alone do not repaint the legend canvas.

To build the optional full renderer variant, run
`VIA_2D_ONLY=0 npm run build:frontend`, then rebuild the app.
The comparisons below describe the tested 2D candidate before release packaging.

A local Apple M4 pilot (three alternating measured launches per build, Alice75,
macOS 27.2.1) found median startup of 1.111 s for v0.1.2 displaying 2D versus
0.999 s for this variant, about 10% shorter. Main JavaScript shrank from
2,797,307 to 1,621,659 bytes (42%); the app bundle shrank 9.5%. Hidden-app CPU
remained low (0.185% versus 0.233% of one core), and RSS ranges overlapped
substantially: neither establishes a CPU or RAM improvement. Keymap reads
remained 74–75 ms with four bridge calls and 28 USB requests. These are small
local measurements, not a general performance guarantee. Validation passed
25 JavaScript tests, 15 Rust unit tests, one read-only hardware comparison,
TypeScript, bundle/signature checks, and GUI/export checks before benchmarking.

The subsequent color cleanup reduced the uninstrumented entry JavaScript from
1,621,601 to 1,606,363 bytes including the redraw change (15,238 bytes, 0.94%).
A deterministic execution of the actual keycap hook reduced paint calls from
12 to 10 across the tested update sequence, eliminating the background-only
and scale-only paints. Label object changes still trigger painting. This verifies avoided work,
not an end-to-end startup, CPU, or frame-rate improvement.

### Automated tests

Tests live in `tests/` and alongside the Rust modules. They use synthetic boards,
keymaps, macros, and encoder values; never add personal keyboard exports as
fixtures. The JavaScript import/export tests execute the patched upstream
handlers with simulated file I/O and USB write boundaries. They cover V2/V3
source and converted definitions, invalid JSON/schema, all-or-nothing batch
imports, read failures/retry, layout round trips, mismatched boards/layers/macros,
and malformed or unknown keycodes rejected before writes.

Build the frontend before running `npm test`; otherwise frontend-dependent tests
may skip. For the strict CI gate, run:

```sh
VIA_2D_ONLY=1 npm run build:frontend
npm run test:ci
node .frontend/node_modules/typescript/bin/tsc --noEmit -p .frontend/tsconfig.json
npm run prepare:tauri
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

The GitHub Actions workflow builds and typechecks both renderer variants, runs
their JavaScript tests, and runs Rust unit tests on macOS. The 2D gate fails on
any skipped JavaScript test. The ignored physical keyboard comparison is never
run automatically. These checks do not replace real WebKit rendering tests or
manual keyboard testing; the handler tests mock the browser and hardware edges.

Changes to `main` go through pull requests with passing CI. Direct pushes, force
pushes, and branch deletion are blocked, including for administrators.

### Deferred keyboard scenes and phase profiling (v0.1.4)

The desktop creates only the active keyboard scene at startup,
then mounts Key Tester and Design on first visit and retains visited scenes.
A three-pair local comparison against v0.1.3 scene behavior, with matching
profiling enabled, measured median startup of 1.015 s → 0.953 s (~6% shorter)
and 274 → 83 initial canvases. First Key Tester/Design visits cost about 18/10 ms
more; revisits were similar. Native keymap round trips stayed near 61–62 ms.
Included since v0.1.4; no CPU or RAM improvement is claimed.

See the [phase report and limitations](docs/benchmarks/deferred-keyboards.md)
and [sanitized measurements](docs/benchmarks/deferred-keyboards-results.json).
An opt-in `--startup-profile` launch records aggregate discovery, definition,
USB bridge, decode, dispatch, presentation, and route timings locally. The
profiler is disabled during normal launches and collects no keyboard contents.

### On-demand panels and fewer updates (development)

The next optimization batch loads secondary panels and Tester/Design code on
first use, avoids two duplicate macro metadata commands, and stabilizes 2D
keycap geometry props. In a synthetic 83-key React test, selecting one key
invalidated one memoized child instead of 83; moving selection invalidated two.
The initial entry JavaScript is 37.7 KB (2.34%) smaller.

A three-pair local comparison against v0.1.4 measured median startup of
957 → 921 ms, with overlapping ranges, and macro loading of 44 → 38 ms.
First Tester/Design visits cost 5/11 ms more. These small pilot results do not
establish a general startup, CPU, or RAM improvement. This work is not yet in
the v0.1.4 download. See the [report](docs/benchmarks/lazy-panels.md) and
[sanitized measurements](docs/benchmarks/lazy-panels-results.json).
