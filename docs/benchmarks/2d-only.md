# 2D-only benchmark report

Measured November 28, 2026; published with v0.1.3. This small local comparison
found shorter startup and smaller bundles after removing the 3D dependency graph.
It did not establish a CPU or memory saving.

## What changed

The 2D candidate removes 3D scenes, React Three/Spring Three runtime, WebGL
renderers, GLTF/Draco loaders, and model assets from the shipped frontend. The
key tester no longer waits for unused 3D models. Stored 3D preferences are ignored
and the renderer selector is removed. VIA V2/V3 definitions and slider controls
remain supported. The native Rust batching and HID scheduling are identical in
both benchmark variants.

v0.1.3 additionally replaces the small remaining Three.js color utilities and
avoids legend repainting when only backgrounds or CSS scale change. Those later
changes are covered separately below; they were not in the timed pilot.

## Results

Three measured alternating launches per variant after one excluded successful
warm-up each. Both variants show 2D, including the full-renderer control.

| Measurement | v0.1.2 control | 2D-only candidate |
| --- | ---: | ---: |
| Median startup | 1.111 s | 0.999 s |
| Startup range | 1.095–1.126 s | 0.951–1.088 s |
| Median keymap-read span | 74 ms | 75 ms |
| Median background CPU, % of one core | 0.185% | 0.233% |
| Background CPU range | 0.185–0.230% | 0.139–0.418% |
| Median summed process RSS | 395.4 MiB | 390.1 MiB |
| RSS range | 173.7–566.9 MiB | 302.3–412.3 MiB |
| Main JavaScript | 2,797,307 bytes | 1,621,659 bytes |
| App logical size | 15,426,779 bytes | 13,965,755 bytes |
| Keymap bridge calls / USB requests | 4 / 28 | 4 / 28 |

Median startup was about **10.1% shorter**, main JavaScript **42.0% smaller**,
and the comparable app bundle **9.5% smaller**. CPU was low in both builds;
the candidate's median was slightly higher. Memory varied widely and the ranges
overlapped. Neither resource measurement establishes an improvement.

These bundle sizes describe matching instrumented benchmark builds before final
release license packaging. They are not download sizes or exact v0.1.3 sizes.

## Method

Apple M4, 16 GiB RAM, macOS 27.2.1, Alice75 over USB, AC power. Apps run one at a
time, alternating control/candidate pairs. Startup is timed from process launch
to full keymap readiness, font readiness, and two animation frames with the
window visible. This is a readiness proxy, not a physical display measurement.

After readiness, each app is explicitly hidden with Command-H. The harness
verifies `document.hidden`, waits 10 seconds, then samples CPU/RSS for about
20 seconds (roughly 21.5 seconds including process-sampling overhead). Periodic
checks require the hidden state, root route, and keyboard canvas presence.
CPU includes the app and newly created WebKit helpers; 100% means one core.
RSS is a sum and can double-count shared memory; it is not physical footprint.

Earlier occluded/minimized warm-up attempts failed visibility checks and were
excluded. None of those attempts contributed accepted measured samples. Only
the six accepted runs are included in the public data. No battery test was run.

## Subsequent color and drawing checks

The direct color helper matches the old Three.js output across all **65,536**
8-bit hue/saturation combinations. Color cleanup plus the conservative redraw
change reduced uninstrumented entry JavaScript from 1,621,601 to 1,606,363 bytes
(**15,238 bytes, 0.94%**), before subsequent layout-import validation changes.

A deterministic execution of the actual keycap hook made **10 paints instead of
12** across mount, selection, recreated label object, scaling, background,
changed label, text color, texture size, font completion, and multi-line/centered
label updates. It avoids the scale-only and background-only paints. Label
object changes still repaint. This is a work-count regression check, not an
end-to-end CPU, startup, or frame-rate benchmark. A more aggressive dependency
change showed stale legends in the UI and was removed.

## Validation and limitations

Before the timed pilot: 25 JavaScript tests, 15 Rust unit tests, one read-only
hardware comparison, TypeScript, bundle checks, signature verification, and
GUI/export checks passed. The candidate's four-layer export matched v0.1.2
exactly; private exports remain local and are not supplied as fixtures/data.

By v0.1.3: 36 JavaScript tests, 15 Rust unit tests, TypeScript, and both renderer
builds passed. The revised build passed an Alice75 layer round trip and Key
Tester input/reset. GitHub CI checks both renderer builds; hardware tests are
opt-in and are not run by hosted CI.

This is one machine, one keyboard, three warm launches per variant, with desktop
background activity not fully controlled. QK75 was not physically retested in
this cycle. No cold-boot, physical input-latency, sustained interaction, multi-board,
sleep/wake, unplug/replug, or battery result is claimed. The shipped v0.1.3 has
not undergone a new end-to-end benchmark after the final incremental changes.

## Public data

[Sanitized six-run measurements and aggregate results](2d-only-results.json)
contain timing, traffic counts, CPU, and RSS only. Process IDs, local paths,
keyboard definitions, keymaps, labels, macros, screenshots, profiles, and private
validation exports are omitted.

The [earlier Electron comparison](../../BENCHMARKS.txt) used different builds and
a different protocol. Its figures should not be combined with this pilot.
