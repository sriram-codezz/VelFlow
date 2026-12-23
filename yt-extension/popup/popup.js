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
  vlcMode: 'motion'
};

const SLIDER_KEYS = ['hdrLook', 'exposure', 'contrast', 'saturation', 'shadows', 'sharpness'];
let state = { ...DEFAULTS };

function formatValue(key, val) {
  const n = Number(val);
  if (key === 'hdrLook' || key === 'shadows' || key === 'sharpness') {
    return `${Math.round(n * 100)}%`;
  }
  return n.toFixed(2);
}

function render() {
  document.getElementById('enabled').checked = Boolean(state.enabled);

  for (const key of SLIDER_KEYS) {
    const input = document.getElementById(key);
    const label = document.getElementById(key + 'Val');
    if (input) input.value = state[key];
    if (label) label.textContent = formatValue(key, state[key]);
  }

  document.querySelectorAll('.preset').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });

  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.vlcMode);
  });
}

function save(patch) {
  state = { ...state, ...patch };
  api.storage.local.set(patch);
  render();
}

document.getElementById('enabled').addEventListener('change', (e) => {
  save({ enabled: e.target.checked });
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
      vlcMode: p === 'anime-pop' ? 'anime' : state.vlcMode
    });
  });
});

for (const key of SLIDER_KEYS) {
  const input = document.getElementById(key);
  if (!input) continue;
  input.addEventListener('input', (e) => {
    const num = parseFloat(e.target.value);
    save({ enabled: true, preset: 'custom', [key]: num });
  });
}

document.querySelectorAll('.mode-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    save({ vlcMode: btn.dataset.mode });
  });
});

document.getElementById('resetBtn').addEventListener('click', () => {
  save({ ...DEFAULTS });
});

document.getElementById('launchVlc').addEventListener('click', () => {
  const statusEl = document.getElementById('vlcStatus');
  api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || !tab.id || !tab.url || !/youtube\.com/i.test(tab.url)) {
      statusEl.textContent = 'Open a YouTube video tab first.';
      return;
    }
    api.tabs.sendMessage(
      tab.id,
      { type: 'VELFLOW_LAUNCH_VLC', mode: state.vlcMode },
      () => {
        if (api.runtime.lastError) {
          statusEl.textContent = 'Refresh the YouTube tab once, then try again.';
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
});
