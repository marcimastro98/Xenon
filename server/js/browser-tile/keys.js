// The keyboard of a Browser tab: every key goes to the page, and what was copied elsewhere on the PC
// can be pasted into it.
'use strict';

window.BrowserTileKeys = ({ relaySend, cdpModifiers }) => {
  // Keys that move the page and would also scroll, or move the focus of, the dashboard around it.
  const PAGE_KEYS = ['Tab', 'Backspace', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];

  function wireKeys(tab) {
    // A page inside another tile has a text field to type in (embed.js); a Browser tile has its picture.
    const field = tab.group?.typing;
    const target = field || tab.canvas;
    const send = (event) => relaySend({ type: 'input', tile: tab.tileId, event });
    const sendKey = (subtype, e) => send({ kind: 'key', subtype, key: e.key, code: e.code, keyCode: e.keyCode, modifiers: cdpModifiers(e) });
    // The page has a clipboard of its own. What was last copied in the page is pasted from there; once
    // the person has been elsewhere, what they paste is the PC's.
    let copiedHere = false;
    // Escape, then Tab, is the way out for who has only a keyboard: any other Tab belongs to the page.
    let leaving = false;

    target.addEventListener('keydown', (e) => {
      if (!tab.streaming) return;
      if (field && (e.isComposing || e.keyCode === 229 || e.key === 'Dead')) return;   // the field puts the letter together
      if (e.key === 'Tab' && leaving) { leaving = false; return; }
      if (e.key !== 'Shift') leaving = e.key === 'Escape';
      const altGr = e.ctrlKey && e.altKey;                 // how Windows spells AltGr, which types @ # [ ] on many keyboards
      const command = (e.ctrlKey || e.metaKey) && !altGr;
      const letter = e.key.toLowerCase();
      if (command && (letter === 'c' || letter === 'x')) copiedHere = true;
      if (command && letter === 'v' && !copiedHere) return;   // the paste event below brings the text
      sendKey('down', e);
      if (e.key.length === 1 && !command) {
        send({ kind: 'key', subtype: 'char', text: e.key, key: e.key, modifiers: altGr ? 0 : cdpModifiers(e) });
        if (field) e.preventDefault();
      }
      if (PAGE_KEYS.includes(e.key)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => { if (tab.streaming) sendKey('up', e); });
    target.addEventListener('paste', (e) => {
      e.preventDefault();                                  // or the text field would take it too, and send it as typed
      const text = e.clipboardData?.getData('text/plain');
      if (!tab.streaming || copiedHere || !text) return;
      send({ kind: 'text', text });
    });
    target.addEventListener('blur', () => { copiedHere = false; leaving = false; });
    if (!field) return;
    // What no key says: a composed letter, the emoji panel, the on-screen keyboard, dictation.
    const typed = () => {
      const text = field.value;
      field.value = '';
      if (text && tab.streaming) send({ kind: 'text', text });
    };
    field.addEventListener('input', (e) => { if (!e.isComposing) typed(); });
    field.addEventListener('compositionend', typed);
  }

  return { wireKeys };
};
