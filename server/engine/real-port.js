'use strict';
// The installed Xenon's port: what runs on another one is a copy, which drives no hardware of its own accord (the
// pump screen, the fans). It is also the port the engine falls back to (port.js), which holds only what moved there.

const REAL_PORT = 3030;

module.exports = { REAL_PORT };
