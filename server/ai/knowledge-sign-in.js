// What Bit knows about Xenon starting with the PC (a topic of knowledge-topics.js).
'use strict';

const START_WITH_PC = {
  id: 'start-with-pc',
  title: 'Stopping Xenon from starting with the PC (autostart)',
  keywords: ['autostart', 'startup', 'start with windows', 'launch at login', 'sign in', 'sign-in', 'boot', 'task manager', 'avvio automatico', 'avvio', 'accensione', 'accesso', 'gestione attività', 'disattivare', 'parte da solo'],
  body: 'Since 5.5.0, in the Xenon app, Settings → General → This PC has "Open Xenon when the PC starts" (the same switch as "Open at sign-in" in the tray menu and, on Windows, as Xenon in Task Manager → Startup apps). With it off a second switch appears, "Keep Xenon ready in the background": on, the engine still starts hidden, so a paired phone or a browser connects as soon as the PC is on; off, Xenon starts only when the user opens it, and until then the phone cannot connect. Opening Xenon always starts its engine. The switches are not shown in a browser or on a paired phone. On an install made with INSTALL.bat, Windows may ask for administrator permission to change the second one. On Linux without a systemd user session the second one is not shown. The "Xenon Sensors" service, if the user turned the sensors on, is separate and still starts with Windows.',
};

module.exports = { START_WITH_PC };
