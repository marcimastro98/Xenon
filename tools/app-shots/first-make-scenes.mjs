// "Make a widget of your own", right after the first run (server/js/first-run/first-make.js), on the real
// widgets of server/sdk-example: nothing is installed or saved. `kind` goes on to the second screen of that
// widget, `done` to the last one; `dash: false` is a PC with widgets only.
async function firstMake({ kind = '', words = '', done = false, dash = true, preset = '', bad = false } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  window.UsageAsk?.close?.();
  window.SurfacePicker.close();
  window.__XENON_NATIVE_CAPS__ = { layers: true, menu: true };
  window.FirstMakeKeep = {
    install: async (id) => ({ src: `sdk-example/${id}/index.html`, reads: id === 'my-drink' }),
    keep: async () => !bad, toDesk: async () => true,
  };
  await new Promise((resolve) => document.head.append(Object.assign(document.createElement('script'), { src: 'js/first-run/first-make.js', onload: resolve })));
  await window.XenonFirstMake.open({ preset, dash });
  await pause(1200);
  if (!kind) return '.fm-box';
  document.querySelector(`.fm-pick:has(img[src*="make-${kind}"])`).click();
  await pause(200);
  if (words) {
    const input = document.querySelector('.fm-input');
    input.value = words;
    input.dispatchEvent(new Event('input'));
  }
  await pause(4500);
  if (done || bad) { document.querySelector('.fm-side .ua-go').click(); await pause(2800); }
  return '.fm-box';
}

const EVERY = ['desk', 'phone', 'edge', 'small-side', 'laptop'];
export const firstMakeScenes = {
  'first-make': { sizes: EVERY, open: firstMake, arg: {} },
  'first-make-neon': { sizes: EVERY, open: firstMake, arg: { kind: 'neon', words: 'Movie night' } },
  'first-make-count': { sizes: EVERY, open: firstMake, arg: { kind: 'count', preset: 'work' } },
  'first-make-drink': { sizes: EVERY, open: firstMake, arg: { kind: 'drink', dash: false } },
  'first-make-bad': { sizes: ['desk'], open: firstMake, arg: { kind: 'neon', bad: true } },
  'first-make-done': { sizes: EVERY, open: firstMake, arg: { kind: 'neon', done: true } },
  'first-make-done-widgets': { sizes: ['desk', 'edge'], open: firstMake, arg: { kind: 'drink', dash: false, done: true } },
};
