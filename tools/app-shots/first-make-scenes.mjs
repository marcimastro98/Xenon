// "How a widget is made", right after the first run (server/js/first-run/first-make.js), on the real widgets of
// server/sdk-example: nothing is installed or saved. `way` is the tab, `at` how long after it starts (it plays for
// about five seconds), `words` what is written once it is over, `done` keeps it; `dash: false` is a PC with widgets only.
async function firstMake({ way = 'bit', at = 7000, words = '', done = false, dash = true, preset = 'gaming', bad = false } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  window.UsageAsk?.close?.();
  window.SurfacePicker.close();
  window.__XENON_NATIVE_CAPS__ = { layers: true, menu: true };
  window.FirstMakeKeep = {
    install: async (id) => ({ src: `sdk-example/${id}/index.html`, reads: id === 'my-drink' }),
    save: async () => true, keep: async () => !bad, toDesk: async () => true,
  };
  await new Promise((resolve) => document.head.append(Object.assign(document.createElement('script'), { src: 'js/first-run/first-make.js', onload: resolve })));
  await window.XenonFirstMake.open({ preset, dash });
  if (way !== 'bit') document.querySelector(`.fm-tab input[value="${way}"]`).click();
  await pause(at);
  if (words) {
    const input = document.querySelector('.fm-input');
    input.value = words;
    input.dispatchEvent(new Event('input'));
    await pause(1500);
  }
  if (done || bad) { document.querySelector('.fm-foot .ua-go').click(); await pause(1500); }
  return '.fm-box';
}

const EVERY = ['desk', 'phone', 'edge', 'small-side', 'laptop'];
export const firstMakeScenes = {
  'first-make-asking': { sizes: ['desk', 'phone'], open: firstMake, arg: { at: 1400 } },
  'first-make-bit': { sizes: EVERY, open: firstMake, arg: { words: 'Movie night' } },
  'first-make-layers': { sizes: ['desk', 'phone'], open: firstMake, arg: { way: 'maker', at: 1900 } },
  'first-make-maker': { sizes: EVERY, open: firstMake, arg: { way: 'maker' } },
  'first-make-tools': { sizes: ['desk', 'phone'], open: firstMake, arg: { way: 'code', at: 3300 } },
  'first-make-code': { sizes: EVERY, open: firstMake, arg: { way: 'code', dash: false } },
  'first-make-bad': { sizes: ['desk', 'phone'], open: firstMake, arg: { bad: true } },
  'first-make-done': { sizes: EVERY, open: firstMake, arg: { done: true } },
};
