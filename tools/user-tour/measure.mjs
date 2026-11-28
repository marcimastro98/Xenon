// What a person would trip over on the screen in view, measured in the page (tour.mjs sends
// `measure` as source, so it uses nothing from outside itself): the page wider than the window,
// things past the window's edge, words cut with "...", and targets too small to hit.
// Tested in server/test/user-tour-tool.test.mjs.

/** @param {{ minTarget: number }} opts */
export function measure({ minTarget }) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) return null;
    const cs = getComputedStyle(el);
    return cs.visibility === 'hidden' || Number(cs.opacity) === 0 ? null : r;
  };
  const name = (el) => {
    const words = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const cls = typeof el.className === 'string' ? el.className.split(' ')[0] : '';
    return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${words ? ' "' + words + '"' : ''}`;
  };
  const out = { wide: document.documentElement.scrollWidth > W + 1, past: [], cut: [], small: [] };
  for (const el of document.querySelectorAll('body *')) {
    const r = seen(el);
    if (!r) continue;
    if ((r.right > W + 2 || r.left < -2) && el.children.length === 0 && out.past.length < 12) out.past.push(name(el));
    // Only what is on top, as a tap would reach it: not a key under a sheet or a dialog.
    const hit = document.elementFromPoint(Math.min(W - 1, Math.max(0, r.left + r.width / 2)), Math.min(H - 1, Math.max(0, r.top + r.height / 2)));
    if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && out.cut.length < 20) out.cut.push(name(el));
    const target = el.matches('button, a[href], [role="button"], [role="tab"], [role="switch"], input[type="checkbox"], input[type="radio"], select');
    if (target && (r.width < minTarget || r.height < minTarget) && out.small.length < 20) out.small.push(`${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return out;
}

/** The findings worth reading, one line each; nothing when the screen is clean. */
export function lines(found) {
  const out = [];
  if (found.wide) out.push('the page is wider than the window');
  for (const p of found.past) out.push('past the edge: ' + p);
  for (const c of found.cut) out.push('cut with ...: ' + c);
  for (const s of found.small) out.push('small target: ' + s);
  return out;
}
