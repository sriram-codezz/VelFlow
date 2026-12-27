const api = typeof browser !== 'undefined' ? browser : chrome;

const PRESETS = {
  'hdr-glow': {
    hdrLook: 0.45,
    exposure: 1.03,
    contrast: 1.08,
    saturation: 1.16,
    shadows: 0.14,
    sharpness: 0.20
  },
  'anime-pop': {
    hdrLook: 0.55,
    exposure: 1.05,
    contrast: 1.12,
    saturation: 1.28,
    shadows: 0.18,
    sharpness: 0.45
  },
  cinema: {
    hdrLook: 0.35,
    exposure: 1.00,
    contrast: 1.10,
    saturation: 1.06,
    shadows: 0.08,
    sharpness: 0.10
  },
  vivid: {
    hdrLook: 0.72,
    exposure: 1.08,
    contrast: 1.16,
    saturation: 1.38,
    shadows: 0.25,
    sharpness: 0.35
  }
};

const DEFAULTS = {
  enabled: true,
  preset: 'hdr-glow',
  ...PRESETS['hdr-glow'],
  flowMode: 'film',
  targetFps: 0,
  flowStrength: 1.0,
  catmullRom: true,
  compareSplit: false,
  vlcMode: 'motion',
  disabledSites: []
};

const SLIDER_KEYS = ['hdrLook', 'exposure', 'contrast', 'saturation', 'shadows', 'sharpness', 'flowStrength'];
let state = { ...DEFAULTS };
let activeHost = '';
let activeTabUrl = '';

function hostFromUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return 'local-file';
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return (u.hostname || '').toLowerCase();
  } catch (_) {
    return '';
  }
}

function isSiteDisabled(host) {
  return Boolean(host && Array.isArray(state.disabledSites) && state.disabledSites.includes(host));
}

function formatValue(key, val) {
  const n = Number(val);
  if (key === 'hdrLook' || key === 'shadows' || key === 'sharpness' || key === 'flowStrength') {
    return `${Math.round(n * 100)}%`;
  }
  return n.toFixed(2);
}

function renderSiteBar() {
  const bar = document.getElementById('siteBar');
  const hostEl = document.getElementById('siteHost');
  const btn = document.getElementById('siteToggleBtn');
  if (!bar || !hostEl || !btn) return;
  if (!activeHost) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  hostEl.textContent = activeHost;
  hostEl.title = activeHost;
  const off = isSiteDisabled(activeHost);
  btn.classList.toggle('site-off', off);
  btn.textContent = off ? 'Paused on site' : 'Active on site';
}

function render() {
  document.getElementById('enabled').checked = Boolean(state.enabled);
  renderSiteBar();

  for (const key of SLIDER_KEYS) {
    const input = document.getElementById(key);
    const label = document.getElementById(key + 'Val');
    if (input) input.value = state[key];
    if (label) label.textContent = formatValue(key, state[key]);
  }

  document.querySelectorAll('.preset').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });

  document.querySelectorAll('[data-flow]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.flow === (state.flowMode || 'film'));
  });

  document.querySelectorAll('[data-fps]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.fps) === (Number(state.targetFps) || 0));
  });

  const catmullBtn = document.getElementById('catmullBtn');
  if (catmullBtn) catmullBtn.classList.toggle('active', state.catmullRom !== false);

  const splitBtn = document.getElementById('splitBtn');
  if (splitBtn) splitBtn.classList.toggle('active', Boolean(state.compareSplit));

  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.vlcMode);
  });
}

function save(patch) {
  state = { ...state, ...patch };
  api.storage.local.set(patch);
  render();
}

function pollStats() {
  const statsEl = document.getElementById('flowStats');
  if (!statsEl) return;
  if (!state.enabled || state.flowMode === 'off') {
    statsEl.textContent = 'Flow OFF';
    statsEl.classList.add('fallback');
    return;
  }
  api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    activeTabUrl = (tab && tab.url) || '';
    activeHost = hostFromUrl(activeTabUrl);
    renderSiteBar();
    if (!tab || !tab.id || !activeHost) {
      statsEl.textContent = 'Open video';
      statsEl.classList.add('fallback');
      return;
    }
    if (isSiteDisabled(activeHost)) {
      statsEl.textContent = 'Site paused';
      statsEl.classList.add('fallback');
      return;
    }
    api.tabs.sendMessage(tab.id, { type: 'VELFLOW_GET_STATS' }, (res) => {
      if (api.runtime.lastError || !res) {
        statsEl.textContent = 'Ready';
        statsEl.classList.remove('fallback');
        return;
      }
      if (res.failed) {
        statsEl.textContent = res.reason || 'Fallback';
        statsEl.classList.add('fallback');
        return;
      }
      statsEl.classList.remove('fallback');
      const src = Math.round(res.srcFps || 0);
      const out = Math.round(res.outFps || 0);
      if (src > 0 && out > 0) {
        statsEl.textContent = `${src} → ${out} fps`;
      } else if (out > 0) {
        statsEl.textContent = `${out} fps Flow`;
      } else {
        statsEl.textContent = 'Active';
      }
    });
  });
}

document.getElementById('enabled').addEventListener('change', (e) => {
  save({ enabled: e.target.checked });
  pollStats();
});

const siteToggleBtn = document.getElementById('siteToggleBtn');
if (siteToggleBtn) {
  siteToggleBtn.addEventListener('click', () => {
    if (!activeHost) return;
    const list = Array.isArray(state.disabledSites) ? state.disabledSites.slice() : [];
    const idx = list.indexOf(activeHost);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(activeHost);
    save({ disabledSites: list });
    pollStats();
  });
}

document.querySelectorAll('[data-flow]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.flow;
    const patch = { flowMode: mode };
    if (mode !== 'off' && !state.enabled) patch.enabled = true;
    if (mode === 'anime') patch.vlcMode = 'anime';
    save(patch);
    pollStats();
  });
});

document.querySelectorAll('[data-fps]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const fps = Number(btn.dataset.fps) || 0;
    const patch = { targetFps: fps };
    if (state.flowMode === 'off') patch.flowMode = 'film';
    if (!state.enabled) patch.enabled = true;
    save(patch);
    pollStats();
  });
});

document.getElementById('catmullBtn').addEventListener('click', () => {
  save({ catmullRom: state.catmullRom === false });
});

document.getElementById('splitBtn').addEventListener('click', () => {
  save({ compareSplit: !state.compareSplit });
});

document.querySelectorAll('.preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = btn.dataset.preset;
    const vals = PRESETS[p];
    if (!vals) return;
    save({
      enabled: true,
      preset: p,
      ...vals,
      flowMode: p === 'anime-pop' ? 'anime' : state.flowMode,
      vlcMode: p === 'anime-pop' ? 'anime' : state.vlcMode
    });
  });
});

for (const key of SLIDER_KEYS) {
  const input = document.getElementById(key);
  if (!input) continue;
  input.addEventListener('input', (e) => {
    const num = parseFloat(e.target.value);
    if (key === 'flowStrength') {
      save({ enabled: true, flowStrength: num });
    } else {
      save({ enabled: true, preset: 'custom', [key]: num });
    }
  });
}

document.querySelectorAll('.mode-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    save({ vlcMode: btn.dataset.mode });
  });
});

document.getElementById('resetBtn').addEventListener('click', () => {
  save({ ...DEFAULTS });
  pollStats();
});

document.getElementById('launchVlc').addEventListener('click', () => {
  const statusEl = document.getElementById('vlcStatus');
  api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    const host = tab && tab.url ? hostFromUrl(tab.url) : '';
    if (!tab || !tab.id || !host) {
      statusEl.textContent = 'Open a video webpage tab first.';
      return;
    }
    api.tabs.sendMessage(
      tab.id,
      { type: 'VELFLOW_LAUNCH_VLC', mode: state.vlcMode },
      () => {
        if (api.runtime.lastError) {
          statusEl.textContent = 'Refresh the tab once, then try again.';
        } else {
          statusEl.textContent = 'Sent to VLC! (Check browser prompt if shown.)';
        }
      }
    );
  });
});

api.storage.local.get(Object.keys(DEFAULTS), (stored) => {
  state = { ...DEFAULTS, ...stored };
  render();
  pollStats();
  setInterval(pollStats, 800);
});
