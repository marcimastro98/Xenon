// The disk screen in a window over the page (js/disk-widget/disk-window.js): a dialog that draws the same view as the
// tile, holds the focus, closes every way a dialog does and opens once at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const SRC = readFileSync(new URL('../js/disk-widget/disk-window.js', import.meta.url), 'utf8');

function rig() {
  const { document } = makeDom();
  const said = [];
  const frozen = [];
  let esc = null;
  const ctx = {
    document,
    t: (key) => key,
    makeEl: (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; },
    ambientFreeze: (who, on) => frozen.push(on),
    DialogFocus: { hold: (box, { onEsc }) => { said.push('held:' + box.getAttribute('role')); esc = onEsc; return () => said.push('let go'); } },
    DiskWidget: { reload: () => said.push(`read into ${document.querySelectorAll('.diskw-window .disk-widget-mount').length}`) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { W: ctx.DiskWindow, document, said, frozen, esc: () => esc(), up: () => document.querySelectorAll('.preset-modal-overlay').length };
}

test('it opens as a dialog with the tile\'s own view, reads the drive as it is now, and is one at a time', () => {
  const r = rig();
  r.W.open();
  r.W.open();
  assert.equal(r.up(), 1);
  assert.deepEqual(r.said, ['held:dialog', 'read into 1']);
  assert.equal(r.document.querySelector('.diskw-window').getAttribute('aria-label'), 'layout_widget_disk');
});

test('Esc, the cross and a tap beside it close it, give the focus back and let the page move again', () => {
  const r = rig();
  const ways = [() => r.esc(), () => r.document.querySelector('.preset-modal-close').click(), () => r.document.querySelector('.preset-modal-overlay').click()];
  for (const way of ways) {
    r.W.open();
    way();
    assert.equal(r.up(), 0);
    assert.equal(r.said.at(-1), 'let go');
    assert.equal(r.frozen.at(-1), false);
  }
  r.W.close();
  assert.equal(r.frozen.length, 6, 'closed already: nothing more to do');
});
