// Opt-in aggregate startup/route timings. Never serialize device or keyboard data.
(() => {
  const phases = {};
  const bridge = {};
  const allowed = new Set(['catalog', 'discovery', 'protocol', 'definitions', 'keycodes', 'macros', 'layoutOptions', 'lightingMenus', 'keymap', 'keymapDecode', 'keymapDispatch']);
  const routes = new Set(['/', '/test', '/design']);
  let complete = false, readyRequested = false, paints = 0, paintMs = 0, keymapUsbRequests = 0;
  const seen = new Set(['/']);
  const now = () => performance.now();
  const record = (table, name, start, failed) => {
    if (complete) return;
    const end = now(), row = table[name] ||= {calls: 0, totalMs: 0, firstStartMs: start, lastEndMs: end, failures: 0};
    row.calls++; row.totalMs += end - start; row.lastEndMs = end;
    if (failed) row.failures++;
  };
  const measure = (table, name, work) => {
    const start = now();
    try {
      const result = work();
      if (result && typeof result.then === 'function') return result.then(
        value => { record(table, name, start, false); return value; },
        error => { record(table, name, start, true); throw error; },
      );
      record(table, name, start, false); return result;
    } catch (error) { record(table, name, start, true); throw error; }
  };
  const report = value => window.__TAURI__.core.invoke('diagnostic_report', {report: JSON.stringify({startupProfile: true, ...value})});
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (...args) {
    const start = now();
    try { return fillText.apply(this, args); }
    finally { paints++; paintMs += now() - start; }
  };
  const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const snapshot = route => ({
    hidden: document.hidden,
    panelLoading: [...document.querySelectorAll('[data-panel-loading]')].some(node => node.getClientRects().length > 0),
    canvases: document.querySelectorAll('canvas').length,
    routeCanvases: document.querySelector(`[data-keyboard-route="${route}"]`)?.querySelectorAll('canvas').length || 0,
  });
  window.__viaStartupProfile = {
    native: (command, args, work) => {
      if (!complete && ['hid_list', 'hid_open', 'hid_exchange', 'hid_read_keymap'].includes(command)) {
        if (command === 'hid_read_keymap') keymapUsbRequests += Math.ceil(args.size / 28);
        return measure(bridge, command, work);
      }
      return work();
    },
    measure: (name, work) => allowed.has(name) && !complete ? measure(phases, name, work) : work(),
    measureSync: (name, work) => allowed.has(name) && !complete ? measure(phases, name, work) : work(),
    ready: async () => {
      if (readyRequested) return;
      readyRequested = true;
      const keymapReadyMs = now();
      await document.fonts.ready;
      await frames();
      complete = true;
      report({kind: 'startup', navigationMs: now(), keymapReadyMs, presentationAfterKeymapMs: now() - keymapReadyMs, phases, bridge, keymapUsbRequests, textPaintCalls: paints, textPaintMs: paintMs, ...snapshot('/')});
    },
  };
  let navigation = 0;
  const routeChanged = async (route, start, initialPaints) => {
    if (!complete || !routes.has(route)) return;
    const token = ++navigation;
    const firstVisit = !seen.has(route);
    seen.add(route);
    const deadline = now() + 5000;
    while ((!snapshot(route).routeCanvases || snapshot(route).panelLoading) && now() < deadline && token === navigation) await new Promise(resolve => setTimeout(resolve, 10));
    if (token !== navigation) return;
    await document.fonts.ready;
    await frames();
    if (token === navigation && location.pathname === route) report({kind: 'route', route, firstVisit, latencyMs: now() - start, textPaintCalls: paints - initialPaints, ...snapshot(route)});
  };
  for (const method of ['pushState', 'replaceState']) {
    const original = history[method].bind(history);
    history[method] = (...args) => {
      const start = now(), initialPaints = paints, previous = location.pathname;
      const result = original(...args);
      const route = location.pathname;
      if (route !== previous) setTimeout(() => routeChanged(route, start, initialPaints), 0);
      return result;
    };
  }
})();
