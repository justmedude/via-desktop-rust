# On-demand panels, macro metadata, and keycap updates

Development experiment measured November 29, 2026, against v0.1.4
(`ea2bb30`). These changes are not in the published v0.1.4 download.

## Changes

The default 2D build splits secondary controls and Tester/Design scenes into
on-demand modules. Configure remains eager. Successfully loaded modules are
cached; a local error boundary offers Retry if a panel fails. The console mounts
on its first visit and retains its state while enabled. The optional full renderer
keeps its existing eager UI.

Macro loading passes the count and buffer size already read by the Redux task
into the codec, avoiding two duplicate metadata commands. Full macro contents
still load eagerly for tooltips and exports. Metadata is scoped to that read,
not cached across devices or reconnects. Both codecs retain their standalone
fallback reads, and this change also applies to the optional full renderer.

2D key groups reuse stable scale/combo geometry props and stop computing unused
frame dimensions on every selection or keypress. Label objects still invalidate
keycaps so layer labels update correctly. Resize retains the existing parent
transform behavior.

## Measured results

Apple M4, 16 GiB RAM, macOS 27.2.1, Alice75 over USB, AC power. One successful
warm-up per variant excluded, then six runs in order control/candidate,
candidate/control, control/candidate. Both builds use matching panel-aware
profiling. All accepted runs were visible, loaded four layers with four native
keymap calls and 28 USB requests, and exited normally with Command-Q.

| Metric, median (range) | v0.1.4 behavior | Candidate |
| --- | ---: | ---: |
| Process launch → ready | 957 ms (903–984) | 921 ms (888–933) |
| Frontend navigation → ready | 631 ms (604–637) | 608 ms (584–614) |
| Macro loading phase | 44 ms (44–45) | 38 ms (37–40) |
| Non-keymap HID exchanges at startup | 32 | 30 |
| First Key Tester visit | 90 ms (82–94) | 95 ms (68–103) |
| First Design visit | 85 ms (76–86) | 96 ms (95–101) |
| Key Tester revisit | 53 ms (52–58) | 45 ms (43–55) |
| Initial JavaScript entry, bytes | 1,608,309 | 1,570,652 |

Median startup was 36 ms shorter (3.7%), but ranges overlap and three samples
per build do not establish a reliable general startup improvement. First-use
Design latency increased by 11 ms; Tester increased by 5 ms with substantial
variation. Code splitting moves work to first use. The initial entry is 37,657
bytes smaller (2.34%); this is not a claim about total JavaScript or app size.
The two fewer metadata commands were consistent in every run. Macro loading's
6 ms median reduction is board-specific and does not isolate other changes.

## Deterministic React work

A synthetic 83-key fixture executes the actual key-group component with memoized
probe keycaps, comparing v0.1.4 sources and the patched sources:

| Child render count | Before | After |
| --- | ---: | ---: |
| Initial mount | 83 | 83 |
| First selected key | 83 | 1 |
| Move selection | 83 | 2 |
| One pressed key | 83 | 1 |

The redundant frame-dimension helper ran five times before and zero times after
in that sequence. This counts parent-to-child invalidations, not complete
production keycap renders, CPU time, frame rate, or physical input latency.
Separate regression tests cover label changes, combo geometry, and resize.

## Method and limitations

Startup ends after full keymap readiness, font readiness, and two animation
frames. Route latency begins at history navigation and waits for the route
canvas, no visible lazy-panel loading indicator, fonts, and two animation frames.
It excludes input dispatch and does not wait for the 250 ms slide animation.
UI navigation order: Tester, Configure, Design, Configure, Tester, Configure.
One initial warm-up lacked route samples and was repeated; it is excluded.

All changes are combined in the candidate, so startup differences cannot be
assigned to one optimization. OS caches and local settings were retained; other
desktop activity was not fully controlled. These results do not measure cold
boot, sustained CPU, RAM, battery, frame rate, reconnects, or other keyboards.
No mappings were written. The normal non-profiled build also passed layer/tab
switching, Tester highlight/reset, Design/Settings rendering, and clean quit.

Validation: 54 JavaScript tests with no skips, 15 Rust unit tests, TypeScript,
production bundle guards, native build/signature checks, and patch regeneration.
The opt-in physical comparison test remains ignored by the unit suite.
The published JSON contains aggregate counters/timings and synthetic render
counts only; no definitions, keycodes, macro contents, or personal layout files.
