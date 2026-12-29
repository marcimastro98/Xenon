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
  body: 'A dashboard page can be drawn as a honeycomb: hexagons that interlock and fill the screen, each with one thing at a glance (CPU, GPU, RAM, music, clock, weather, timer, volume, lights, next event) and an edge that fills up with its value; it turns amber when a part of the PC runs hot. CPU and GPU say the load large and the temperature small; Settings, Weather, "Large temperature for CPU and GPU" swaps them here, in the System widget, the triangles and the Deck (change_setting hardware_temp_first). Any other widget on the page gets a hexagon with its icon. A tap opens the whole widget, the cross, a tap beside it or Esc closes it; music, volume and lights also have their key right in the hexagon. How to make one: Edit dashboard, Arrange, the last drawing; or ask Bit (honeycomb_page). While editing: drag a hexagon onto another and they change places, the cross takes one away, the + adds one, Undo takes a step back. The tiles under it keep their places: any other drawing in Arrange gives them back. On the PC desktop it is a widget of its own called Honeycomb: Xenon menu, Widgets, Add; its screen there has a switch for each hexagon, so it can also be a single one, and Shape makes them circles (volume and lights are then knobs), triangles or diamonds. In Xenon Maker a page has Honeycomb beside Tiles, and a ready-made one among the starting points; a shared page keeps it.',
};

const PAGES = {
  id: 'pages',
  title: 'Changing page: swipe, drag, mouse wheel, keys and dots',
  keywords: ['change page', 'change pages', 'next page', 'switch page', 'between pages', 'cambiare pagina', 'cambio pagina', 'pagina successiva', 'tra le pagine', 'scroll wheel', 'mouse wheel', 'rotella', 'swipe', 'scorrere', 'trackpad', 'arrow keys', 'frecce'],
  body: 'Pages sit side by side, and there are several ways from one to the next, all free and without Bit: swipe on a touchscreen or a phone; drag the empty background with the mouse; turn the mouse wheel over the empty background or over the page dots; hold Shift and turn the wheel; slide two fingers sideways on a trackpad; press the left and right arrow keys; tap a dot. Over a widget the wheel scrolls the widget, never the page. The plain wheel on the background and the dots came in Xenon 5.5.1; Shift with the wheel works on earlier versions too. The switch "Swipe to change page" in Settings turns swipe, drag and wheel off; the dots and the arrow keys keep working. No pages yet: Edit dashboard, then + beside the page dots.',
};

const SHAPES = {
  id: 'shapes',
  title: 'Shapes that do something: a round knob, triangles for the network, a diamond with keys',
  keywords: ['knob', 'dial', 'circle', 'round', 'turn', 'triangle', 'diamond', 'shape', 'download', 'upload', 'manopola', 'cerchio', 'rotondo', 'girare', 'triangolo', 'triangoli', 'rombo', 'forma', 'perilla', 'bouton rotatif', 'losange', 'drehknopf', 'rund', 'raute'],
  body: 'In some shapes a widget says one thing, large, instead of all it has. Circle: Volume and Lighting become knobs, turned from the ring with a finger, the mouse or the arrow keys; it moves from the value it has, so a touch never jumps to the top. Timer, Music and Weather become a dial that is read. Triangles, only for System: download points down, upload points up, and when the tile is wide CPU, GPU and RAM follow. Diamond, for Music: a key in each point (volume up, next, volume down, previous), play and pause inside. A tap in the middle opens the whole widget. How to make one: Edit dashboard, the palette on the widget, Shape and edges, tap the shape; the switch "One thing only, large" gives the whole widget back inside a circle or a diamond. Bit does it with style_tile. On the PC desktop: the Honeycomb widget, with Shape set to circles, triangles or diamonds, also with a single one. In Xenon Maker: the Shape tab of a tile.',
};

const LIVE_DECOR = {
  id: 'live-decorations',
  title: 'Decorations that follow the PC: a border that wears down with the timer, a glow for the heat, an umbrella when it rains',
  keywords: ['decoration', 'border', 'glow', 'sticker', 'umbrella', 'rain', 'heat', 'hot', 'timer border', 'decorazione', 'bordo', 'cornice', 'bagliore', 'adesivo', 'ombrello', 'pioggia', 'piove', 'caldo', 'scalda', 'si consuma', 'borde', 'paraguas', 'parapluie', 'regenschirm', 'rand'],
  body: 'A decoration can mean something. The edge bar has "It fills with": timer (it wears down as the time goes), music, volume, CPU, GPU or RAM; CPU and GPU turn it amber when they run too hot; with "All around" it is the whole border. A frame, a sticker and a glow have "When you see it": always, while a timer runs, while music plays, near an event (from 15 minutes before), when it rains, when the PC runs hot (85 degrees). Three are ready with one tap: Timer on the edge, Heat warning, Umbrella if it rains. Where: Edit dashboard, the palette on the widget, Frame and decorations. While choosing they are always in sight; on the dashboard they come and go by themselves. Bit does it with style_tile. On the PC desktop: Xenon menu, Widgets, the widget, Decoration, the same three; Bit does it there with place_widget or move_layer_widget, wear. The rain needs a place set for the weather, the heat needs temperatures (Settings, Performance).',
};

const DESKTOP = {
  id: 'desktop',
  title: 'Reaching the desktop from the Xenon app: handle, swipe up, Deck key',
  keywords: ['show desktop', 'show the desktop', 'windows desktop', 'go to the desktop', 'hide xenon', 'mostra desktop', 'mostrare il desktop', 'andare al desktop', 'nascondere xenon', 'swipe up', 'scorri in alto', 'handle', 'maniglia', 'home bar'],
  body: 'In the Xenon app (not in a browser) there are three ways to put the dashboard away and see the desktop: tap the line at the bottom centre of the screen or swipe it up; swipe up quickly with one finger from the lower part of the screen, over any widget; press a Deck key with the action "Show the desktop", which works from a paired phone too, and you can run it yourself. The small round Xenon button that stays on the screen brings the dashboard back. Settings > General has two switches: "Desktop handle" shows or hides the line, "Swipe up for the desktop" turns the swipe on or off, and each works without the other. The handle, the Deck key and the swipe over community widgets came in Xenon 5.5.1. Over a list that can still scroll, the finger scrolls the list.',
};

module.exports = { EDIT_DASHBOARD, HONEYCOMB, PAGES, SHAPES, LIVE_DECOR, DESKTOP };
