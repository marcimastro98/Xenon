'use strict';

// The tab bar of the PRIMARY System tile. Duplicated tiles carry their own bar
// with the ids stripped (see wireSystemCloneTabs), so anchoring on the id-bearing
// History button keeps a clone from being mistaken for the original.
function primarySystemTabBar() {
  const anchor = document.getElementById('sys-tab-history');
  return (anchor && anchor.closest('.system-tabs-left')) || document.querySelector('.system-tabs-left');
}

// A one-tab bar is just a decorative pill, so hide it. Which tabs exist is
// decided elsewhere and can change at any time (Volume/Microfono hide when
// extracted, History appears with sensor history), so count what is actually
// shown rather than re-deriving the rules here.
function syncSystemTabBar() {
  const bar = primarySystemTabBar();
  if (!bar) return;
  const shown = Array.from(bar.querySelectorAll('.sys-tab')).filter(b => !b.hidden).length;
  bar.style.display = shown <= 1 ? 'none' : '';
}

function setSystemTab(name, options = {}) {
  // System & Network are merged into one "Sistema" view; map any legacy 'net'.
  if (name === 'net') name = 'main';
  if (!['main', 'volume', 'mic', 'history'].includes(name)) return;
  // The History tab only exists while sensor history is available (opt-in or AI
  // Guardian). A persisted 'history' selection falls back to the Sistema view
  // when it's off, so the tile never lands on a hidden pane.
  if (name === 'history' && !(typeof window.systemHistoryAvailable === 'function' && window.systemHistoryAvailable())) {
    name = 'main';
  }
  // Volume/Microfono move their content into a standalone tile when extracted,
  // leaving an empty hub pane; their tab button is hidden then. Honour that here
  // too, so a persisted selection or a programmatic/keyboard path can't land the
  // tile on a blank pane.
  if (name === 'volume' || name === 'mic') {
    const bar = primarySystemTabBar();
    const extractedTab = bar && bar.querySelector(`.sys-tab[data-systab="${name}"]`);
    if (extractedTab && extractedTab.hidden) name = 'main';
  }
  currentSysTab = name;
  document.querySelectorAll('.sys-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.systab === name);
  });
  const main = document.getElementById('sys-grid-main');
  const net  = document.getElementById('sys-grid-net');
  const audio = document.getElementById('sys-grid-audio');
  const micPane = document.getElementById('sys-grid-mic');
  const histPane = document.getElementById('sys-grid-history');
  const netLabel = document.getElementById('sys-net-label');
  const cap  = document.getElementById('gpu-caption');
  if (main) main.hidden = (name !== 'main');
  if (net)  net.hidden  = (name !== 'main');
  if (netLabel) netLabel.hidden = (name !== 'main');
  // The "Optimize performance" button is contextual to the Sistema view.
  const optBtn = document.getElementById('sys-optimize-btn');
  if (optBtn) optBtn.hidden = (name !== 'main');
  // The History range takes its place while History is open.
  const rangeCtl = document.getElementById('sys-history-range');
  if (rangeCtl) rangeCtl.hidden = (name !== 'history');
  if (audio) audio.hidden = (name !== 'volume');
  if (micPane) micPane.hidden = (name !== 'mic');
  if (histPane) histPane.hidden = (name !== 'history');
  if (cap)  cap.style.display = (name === 'main') ? '' : 'none';

  // Fetch + render the history charts when its tab opens (one-shot, like the
  // overlay; the underlying data only changes every few minutes).
  if (name === 'history' && typeof window.mountSystemHistory === 'function') {
    window.mountSystemHistory();
  }

  // The network stats are shown inside the Sistema view, so poll while it's active.
  if (name === 'main') {
    fetchNetwork();
    if (!netInterval) netInterval = setInterval(fetchNetwork, 3000);
  } else if (netInterval) {
    clearInterval(netInterval);
    netInterval = null;
  }

  if (!options.silent && typeof persistDashboardSystemTab === 'function') {
    persistDashboardSystemTab(name);
  }
}

function applyNetworkInto(root, data) {
  const ping = data.ping;
  const lat  = data.latency;
  const fps  = data.fps;

  const pingVal = sf(root, 'net-ping-value');
  const pingFill = sf(root, 'net-ping-fill');
  if (pingVal) pingVal.textContent = (ping == null ? '--' : ping);
  if (pingFill) setFill(pingFill, ping == null ? 0 : 100 - (ping / 2));

  const fpsVal = sf(root, 'net-fps-value');
  const fpsFill = sf(root, 'net-fps-fill');
  if (fpsVal) fpsVal.textContent = (fps == null ? '--' : Math.round(fps));
  if (fpsFill) setFill(fpsFill, fps == null ? 0 : fps / 2.4);
  // The "N/A" badge and the line about window modes leave once a game's FPS are read. On a PC
  // where they are still to be turned on, the badge gives its place to the key that does it.
  const fpsTag = sf(root, 'net-fps-tag');
  const waits = !!(fpsTag && window.SensorAccess?.offerFps(fpsTag, fps == null && data.fpsSetup === true));
  if (fpsTag) fpsTag.hidden = fps != null || waits;
  const fpsBox = fpsVal ? fpsVal.closest('[data-system-card="fps"]') : null;
  const fpsSub = fpsBox ? fpsBox.querySelector('.stat-sub') : null;
  if (fpsSub) fpsSub.hidden = fps != null || waits;
  // A Mac has no frame-rate reader at all, so the card would say N/D forever. On Linux
  // MangoHud sees only the games started under it: the line says that, not Windows' modes.
  if (fpsBox) fpsBox.toggleAttribute('data-system-card-absent', data.fpsSource === null);
  if (fpsSub && data.fpsSource === 'mangohud' && fpsSub.dataset.i18n !== 'net_fps_sub_mangohud') {
    fpsSub.dataset.i18n = 'net_fps_sub_mangohud';
    fpsSub.textContent = typeof t === 'function' ? t('net_fps_sub_mangohud') : 'Games started with MangoHud';
  }

  const latVal = sf(root, 'net-latency-value');
  const latFill = sf(root, 'net-latency-fill');
  if (latVal) latVal.textContent = (lat == null ? '--' : lat);
  if (latFill) setFill(latFill, lat == null ? 0 : 100 - (lat * 5));

  // A log scale: 1 Mbps and 1 Gbps both fit, and setFill() clamps at 100.
  const downFill = sf(root, 'net-down-fill');
  if (downFill) setFill(downFill, Math.log10(1 + (Number(data.downloadBps) || 0)) * 10);

  const dn = formatBandwidth(data.downloadBps);
  const up = formatBandwidth(data.uploadBps);
  const dnVal = sf(root, 'net-down-value');
  const dnUnit = sf(root, 'net-down-unit');
  const upVal = sf(root, 'net-up-value');
  const upUnit = sf(root, 'net-up-unit');
  if (dnVal)  dnVal.textContent  = dn.value;
  if (dnUnit) dnUnit.textContent = dn.unit;
  if (upVal)  upVal.textContent  = up.value;
  if (upUnit) upUnit.textContent = up.unit;
}

function applyNetwork(data) {
  lastNetworkData = data;
  // This PC's address on the local network, under the speeds, while Settings has networkShowIp
  // on. The server sends lanIp only then (server/system/lan-address.js); the setting is checked
  // here too, so turning it off hides the line at once. It takes the caption's place, so the
  // card keeps its height.
  const on = typeof hubSettings === 'object' && hubSettings !== null && hubSettings.networkShowIp === true;
  const ipText = (typeof t === 'function' ? t('net_lan_ip') : 'IP {ip}').replace('{ip}', typeof data.lanIp === 'string' ? data.lanIp : '--');
  const showLanIp = (root) => {
    const card = root.querySelector('[data-system-card="bandwidth"]');
    if (!card) return;
    const caption = card.querySelector(':scope > .stat-sub');
    let line = card.querySelector(':scope > .net-lan-ip');
    if (on && !line) {
      line = document.createElement('div');
      line.className = 'net-lan-ip';
      if (caption) caption.after(line); else card.appendChild(line);
    }
    if (caption) caption.hidden = on;
    if (!line) return;
    line.hidden = !on;
    line.textContent = on ? ipText : '';
    line.title = on ? ipText : '';
  };
  if (window.DashboardGrid && window.DashboardGrid.forEachInstance) {
    window.DashboardGrid.forEachInstance('system', (root) => { applyNetworkInto(root, data); showLanIp(root); });
  }
}

async function fetchNetwork() {
  if (fetchingNetwork) return;
  // The 3s /network poll is the only frequent fetcher without a visibility gate.
  // Skip it while the tab is hidden, or while every System tile sits on a
  // non-current pager page (mounted but off-screen) — nobody can see the stats.
  if (document.hidden) return;
  const sys = Array.from(document.querySelectorAll('[data-dashboard-widget="system"]'));
  if (sys.length && !sys.some(onVisiblePage)) return;
  fetchingNetwork = true;
  try {
    const res = await fetchWithDeadline(SERVER + '/network', POLL_FETCH_TIMEOUT_MS);
    if (!res.ok) throw new Error('Network unavailable');
    const data = await res.json();
    applyNetwork(data);
  } catch { } finally {
    // Deadline + `finally`: this one has no SSE path behind it, so a single hung
    // request would freeze the network stats until a manual reload (see
    // fetchWithDeadline in utils/page-and-text.js).
    fetchingNetwork = false;
  }
}
