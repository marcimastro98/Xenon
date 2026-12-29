// What Bit knows about editing the dashboard by hand (a topic of knowledge-topics.js).
'use strict';

const EDIT_DASHBOARD = {
  id: 'edit-dashboard',
  title: 'Editing the dashboard by hand: add, move, resize and remove tiles, free and without Bit',
  keywords: ['edit dashboard', 'modifica dashboard', 'layout', 'edit mode', 'customize', 'personalizza', 'add tile', 'add widget', 'aggiungi widget', 'aggiungi riquadro', 'move tile', 'sposta', 'resize', 'ridimensiona', 'remove tile', 'togli', 'pages', 'subscription', 'abbonamento', 'pay to customize', 'edit on monitor', 'bigger screen', 'mirror', 'modifica sul monitor', 'schermo grande', 'anteprima tablet', 'preview', 'anteprima', 'ipad', 'iphone', 'screen size', 'a pagamento'],
  body: 'The dashboard is edited by hand with Edit dashboard, free for everyone: no Bit, no Sparks, no subscription. Say so when somebody thinks changing it takes Bit or money. Where it is: the Edit dashboard button (called Layout before 5.5) in the top bar; with the Minimal bar it is the first button behind the handle on the right edge of the screen; and the first row of Settings → Screens and of Settings → General → Dashboard. While editing: drag a tile to move it, its corner to resize it, Add widget in the bar at the bottom (or the + in a page\'s empty space) to add one, on a new page when this one is full, one tile onto the middle of another to make tabs; + by the page dots adds a page. Done ends it. On a second screen (a Xeneon Edge, a small panel) the same bar has Edit on your monitor: the dashboard opens in the browser of the main monitor, ready to edit, and the second screen shows each change as it is made. A list at the top of that page shows it as it looks on a Xeneon Edge, a monitor, a tablet, a phone (preview only) or any other size, and Rotate turns it upright. With Xenon open in a browser on this PC, Settings → Screens → Preview on other screens opens the same list just to look: an iPad, an iPhone, a Xeneon Edge or any size. It is one layout for every screen, not one each. On a new install with the Minimal bar those buttons stay out with their names until the dashboard was edited once, then they slide behind the handle. A phone has no editor (a tablet does), nor has Widgets only.',
};

const HONEYCOMB = {
  id: 'honeycomb',
  title: 'The honeycomb: a dashboard page or a desktop widget made of hexagons',
  keywords: ['honeycomb', 'hexagon', 'hexagons', 'alveare', "nido d'ape", 'esagono', 'esagoni', 'panal', 'ruche', 'wabe', 'arrange', 'disponi'],
  body: 'A dashboard page can be drawn as a honeycomb: hexagons that interlock and fill the screen, each with one thing at a glance (CPU, GPU, RAM, music, clock, weather, timer, volume, next event) and an edge that fills up with its value; it turns amber when a part of the PC runs hot. Any other widget on the page gets a hexagon with its icon. A tap opens the whole widget, the cross, a tap beside it or Esc closes it; music and volume also have their key right in the hexagon. How to make one: Edit dashboard, Arrange, the last drawing; or ask Bit (honeycomb_page). While editing: drag a hexagon onto another and they change places, the cross takes one away, the + adds one, Undo takes a step back. The tiles under it keep their places: any other drawing in Arrange gives them back. On the PC desktop it is a widget of its own called Honeycomb: Xenon menu, Widgets, Add; its screen there has a switch for each hexagon, so it can also be a single one. In Xenon Maker a page has Honeycomb beside Tiles, and a ready-made one among the starting points; a shared page keeps it.',
};

const PAGES = {
  id: 'pages',
  title: 'Changing page: swipe, drag, mouse wheel, keys and dots',
  keywords: ['change page', 'change pages', 'next page', 'switch page', 'between pages', 'cambiare pagina', 'cambio pagina', 'pagina successiva', 'tra le pagine', 'scroll wheel', 'mouse wheel', 'rotella', 'swipe', 'scorrere', 'trackpad', 'arrow keys', 'frecce'],
  body: 'Pages sit side by side, and there are several ways from one to the next, all free and without Bit: swipe on a touchscreen or a phone; drag the empty background with the mouse; turn the mouse wheel over the empty background or over the page dots; hold Shift and turn the wheel; slide two fingers sideways on a trackpad; press the left and right arrow keys; tap a dot. Over a widget the wheel scrolls the widget, never the page. The plain wheel on the background and the dots came in Xenon 5.5.1; Shift with the wheel works on earlier versions too. The switch "Swipe to change page" in Settings turns swipe, drag and wheel off; the dots and the arrow keys keep working. No pages yet: Edit dashboard, then + beside the page dots.',
};

module.exports = { EDIT_DASHBOARD, HONEYCOMB, PAGES };
