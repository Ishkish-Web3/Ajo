/* Boot: wire the demo engine to the chain adapter and mount the UI. */
(function (root) {
  'use strict';

  const engine = root.AjoEngine.create({ persist: true });
  const chain = root.AjoChain.create(engine, root.AJO_CONFIG);
  const ui = root.AjoUI.create(chain, { splashMs: root.AJO_SPLASH_MS });

  function start() {
    ui.mount(document.getElementById('ajo-root'));
    // Handy for demos and debugging in the browser console.
    root.Ajo = { chain: chain, ui: ui, config: root.AJO_CONFIG };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
