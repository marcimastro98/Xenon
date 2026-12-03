// The check of what a second screen needs and the host that shows the PC's picture on it, made
// when the engine starts: the helper that captures the picture is started only when a screen
// asks.

const { createSecondScreen } = require('../windows-tiles/second-screen.js');
const { createScreenCapture } = require('./screen-capture.js');
const { HELPER_EXE } = require('../engine/paths.js');

// Second-screen prerequisite check + one-click VDD install (UI not wired yet).
const secondScreen = createSecondScreen();
// Second-screen capture host: spawns the Xenon Helper `screen-serve` mode on
// demand and relays its JPEG frames over the /second-screen/ws loopback socket.
// Only where the feature exists: the macOS helper has no `screen-serve`, and a
// host that only checked the file said "available" there and spawned a mode
// that exits at once.
const screenCapture = createScreenCapture({ helperExe: secondScreen.supported ? HELPER_EXE : null });

module.exports = { secondScreen, screenCapture };
