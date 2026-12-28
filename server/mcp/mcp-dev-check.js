'use strict';
// What check_widget (mcp-dev-tools.js) adds to the install's own answer: what to do about a
// manifest the install refuses, and what the package asks for. The ports named here are
// local-ports.js's lists.

const { DANGEROUS_LOCAL_PORTS, MAX_LOCAL_PORTS, MIN_LOCAL_PORT } = require('../widget-sdk/local-ports.js');

const LOCAL_SECTION = 'See sdk_reference section "A program on this PC".';
const REFUSED_HINTS = Object.freeze({
  loopback_host: `hosts names this PC (localhost/127.x). To read a program on this PC, put its port in "localPorts" instead and fetch http://localhost:<port>/ (or the socket message for a WebSocket). ${LOCAL_SECTION}`,
  bad_local_ports: `"localPorts" takes up to ${MAX_LOCAL_PORTS} whole port numbers from ${MIN_LOCAL_PORT} to 65535, no host. ${LOCAL_SECTION}`,
  refused_local_port: `A port in "localPorts" is one Xenon never opens to widgets: its own (3030, 3443, the port it runs on) or one where one request can take over the PC (${DANGEROUS_LOCAL_PORTS.join(', ')}). ${LOCAL_SECTION}`,
});
const REFUSED_DEFAULT = 'Fix this first: the package cannot install. See sdk_reference section "manifest".';

function refusedHint(reason) {
  return Object.hasOwn(REFUSED_HINTS, reason) ? REFUSED_HINTS[reason] : REFUSED_DEFAULT;
}

function permissionsOf(m) {
  return { streams: m.streams || [], actions: m.actions || [], hosts: m.hosts || [], localPorts: m.localPorts || [], ...(m.localAsApp ? { localAsApp: true } : {}) };
}

module.exports = { permissionsOf, refusedHint };
