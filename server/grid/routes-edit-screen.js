// The page that edits this PC's second screen on its monitor: "Edit on your monitor"
// (js/dashboard-layout/edit-on-monitor.js) opens it. Refused to a paired device
// (paired/refused-paths.js): it is for this PC's own screen.

const fs = require('node:fs');
const path = require('node:path');

const PAGE = path.join(__dirname, '..', 'edit-screen.html');

async function editScreen(_req, _res, { sendPage }) {
  await sendPage(await fs.promises.readFile(PAGE, 'utf8'));
}

module.exports = { routes: { 'GET /edit-screen': editScreen } };
