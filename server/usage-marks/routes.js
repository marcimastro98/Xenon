'use strict';
// A new install's first steps and Bit's day-3 question (marks.js).
//   POST /api/usage/mark      {id}      one first step or support-sheet count
//   GET  /api/checkin                   is the question due on this install?
//   POST /api/checkin/filed             it is in Bit's inbox: never file it again
//   POST /api/checkin/answer  {reason}  the answer the person pressed, sent to the hub once
// Every POST is in CSRF_MUTATION_PATHS. A paired phone may reach them: it shows Bit's card
// like any screen, and an answer pressed there is the same answer.

const marks = require('./index.js');

const MAX_BODY = 256;

async function bodyOf(req, readBody) {
  try { return JSON.parse(await readBody(req, MAX_BODY)) || {}; } catch { return {}; }
}

module.exports = {
  routes: {
    'POST /api/usage/mark': async (req, _res, { json, readBody }) => {
      const { id } = await bodyOf(req, readBody);
      json(await marks.mark(id));
    },
    'GET /api/checkin': async (_req, _res, { json }) => {
      json(await marks.checkin());
    },
    'POST /api/checkin/filed': async (_req, _res, { json }) => {
      json(await marks.filed());
    },
    'POST /api/checkin/answer': async (req, _res, { json, readBody }) => {
      const { reason } = await bodyOf(req, readBody);
      json(await marks.answer(reason));
    },
  },
};
