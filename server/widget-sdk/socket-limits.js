'use strict';
// The limits of a widget's WebSocket to a program on this PC (local-sockets.js), on their own so the
// table a widget reads in init.limits (sdk-limits/limits.js) can name them without loading the sockets.

// The largest message a program may send: a chat list with its pictures' addresses passes 200 KB.
const MESSAGE_MAX_BYTES = 1024 * 1024;
// Up to this size, as the stream carries it (escaped or base64), a message travels inside the live
// event stream, which every open page hears. A larger one waits in the engine and only the page that owns the socket takes it (socket-parking.js).
// 4 sockets sending 30 of these a second stay under SSE_MAX_BUFFERED, past which a page is dropped.
const INLINE_MAX_BYTES = 8 * 1024;
// What a widget may send: a chat message of 2000 characters fits in any alphabet.
const SEND_MAX_BYTES = 8 * 1024;
// A short burst (what a widget says on opening, a few quick presses), then a steady trickle.
const SENDS_PER_WINDOW = 20;
const SEND_WINDOW_MS = 5000;

module.exports = { MESSAGE_MAX_BYTES, INLINE_MAX_BYTES, SEND_MAX_BYTES, SENDS_PER_WINDOW, SEND_WINDOW_MS };
