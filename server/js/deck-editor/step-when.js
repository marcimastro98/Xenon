// "When": a step of a key runs always, or only while something is on or off. One list to pick from.
// window.DeckEditorStepWhen(step) keeps step.when and gives the row to show.
'use strict';

window.DeckEditorStepWhen = (step) => {
  const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);
  const row = document.createElement('label');
  row.className = 'deck-ed-when';
  const name = document.createElement('span');
  name.className = 'deck-ed-label';
  name.textContent = t('deck_when');
  const select = document.createElement('select');
  select.className = 'deck-ed-input';
  const choices = [null, ...window.DeckTriggerSteps.WHEN_SOURCES.flatMap((source) => [{ source }, { source, not: true }])];
  const same = (a, b) => (a?.source || '') === (b?.source || '') && !!a?.not === !!b?.not;
  choices.forEach((when, i) => {
    const option = document.createElement('option');
    option.value = String(i);
    option.textContent = when ? t('deck_when_' + (when.not ? 'not_' : '') + when.source) : t('deck_when_always');
    select.appendChild(option);
  });
  select.value = String(Math.max(0, choices.findIndex((when) => same(when, step.when))));
  select.addEventListener('change', () => { step.when = choices[Number(select.value)] || undefined; });
  row.append(name, select);
  return row;
};
