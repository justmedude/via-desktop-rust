// Opt-in local rendering counters. Never collect labels, keycodes, or device data.
(() => {
  let labels = 0;
  let frames = 0;
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (...args) {
    labels++;
    return fillText.apply(this, args);
  };
  const requestFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => requestFrame(time => {
    frames++;
    callback(time);
  });
  let previous = performance.now();
  setInterval(() => {
    const now = performance.now();
    window.__TAURI__.core.invoke('diagnostic_report', {report: JSON.stringify({
      rendering: true,
      intervalMs: Math.round(now - previous),
      labelPaints: labels,
      animationCallbacks: frames,
      canvases: document.querySelectorAll('canvas').length,
      hidden: document.hidden,
    })});
    previous = now;
    labels = 0;
    frames = 0;
  }, 5000);
})();
