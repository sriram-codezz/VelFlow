// ==UserScript==
// @name         VelFlow — YouTube HDR Glow & VLC 120fps Bridge
// @namespace    https://github.com/sriram-codezz/vlc-smooth-hdr
// @version      2.0.0
// @description  Real-time GPU HDR Glow, Anime Pop, Cinema & Vel Sharpness on YouTube + 1-click Open in VLC (60-120 fps Vulkan motion interpolation).
// @author       sriram-codezz
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/sriram-codezz/vlc-smooth-hdr/main/yt-extension/velflow-youtube.user.js
// @updateURL    https://raw.githubusercontent.com/sriram-codezz/vlc-smooth-hdr/main/yt-extension/velflow-youtube.user.js
// ==/UserScript==

(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_ID = 'velflow-svg-filters';
  const FILTER_ID = 'velflow-filter';
  const LUT_SAMPLES = 65;

  const PRESETS = {
    'hdr-glow':  { label: 'HDR Glow',  hdrLook: 0.45, exposure: 1.03, contrast: 1.08, saturation: 1.16, shadows: 0.14, sharpness: 0.20, vlcMode: 'motion' },
    'anime-pop': { label: 'Anime Pop', hdrLook: 0.55, exposure: 1.05, contrast: 1.12, saturation: 1.28, shadows: 0.18, sharpness: 0.45, vlcMode: 'anime'  },
    'cinema':    { label: 'Cinema',    hdrLook: 0.35, exposure: 1.00, contrast: 1.10, saturation: 1.06, shadows: 0.08, sharpness: 0.10, vlcMode: 'motion' },
    'vivid':     { label: 'Vivid',     hdrLook: 0.72, exposure: 1.08, contrast: 1.16, saturation: 1.38, shadows: 0.25, sharpness: 0.35, vlcMode: 'motion' }
  };

  const PRESET_ORDER = ['hdr-glow', 'anime-pop', 'cinema', 'vivid'];

  const DEFAULTS = { enabled: true, preset: 'hdr-glow', ...PRESETS['hdr-glow'] };

  function loadCfg() {
    try {
      const raw = typeof GM_getValue === 'function' ? GM_getValue('velflow_cfg', null) : null;
      if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULTS };
  }

  function saveCfg(cfg) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue('velflow_cfg', JSON.stringify(cfg));
    } catch (_) {}
  }

  let cfg = loadCfg();
  let toastTimer = null;

  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  function buildToneTable(c) {
    const hdr = Number(c.hdrLook) || 0;
    const exposure = Number(c.exposure) || 1;
    const contrast = Number(c.contrast) || 1;
    const shadows = Number(c.shadows) || 0;
    const values = [];
    for (let i = 0; i < LUT_SAMPLES; i++) {
      const x = i / (LUT_SAMPLES - 1);
      let lin = Math.pow(x, 2.2) * exposure;
      if (shadows > 0) lin += shadows * 0.12 * Math.pow(1 - clamp01(lin), 2.4);
      if (lin > 0.85) {
        const over = lin - 0.85;
        lin = 0.85 + (0.15 * over) / (over + 0.15);
      }
      let y = Math.pow(clamp01(lin), 1 / 2.2);
      if (hdr > 0) {
        const s = y * y * (3 - 2 * y);
        y = y * (1 - hdr * 0.42) + s * (hdr * 0.42);
      }
      y = (y - 0.5) * contrast + 0.5;
      values.push(clamp01(y).toFixed(4));
    }
    return values.join(' ');
  }

  function ensureStyles() {
    if (document.getElementById('velflow-us-style')) return;
    const style = document.createElement('style');
    style.id = 'velflow-us-style';
    style.textContent = `
      .velflow-ytp-btn { display:inline-flex!important; align-items:center; justify-content:center; width:40px!important; height:100%!important; color:rgba(255,255,255,.78); transition:color .18s,filter .18s,transform .15s; vertical-align:top; }
      .velflow-ytp-btn:hover { color:#fff; transform:scale(1.06); }
      .velflow-ytp-btn.velflow-active { color:#f59e0b; filter:drop-shadow(0 0 6px rgba(20,184,166,.75)); }
      .velflow-vlc-btn:hover { color:#2dd4bf; filter:drop-shadow(0 0 6px rgba(45,212,191,.65)); }
      #velflow-toast { position:absolute; top:16px; right:16px; z-index:9999; padding:8px 14px; border-radius:999px; background:rgba(11,13,20,.88); backdrop-filter:blur(10px); border:1px solid rgba(20,184,166,.45); color:#f8fafc; font:600 13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; pointer-events:none; opacity:0; transform:translateY(-6px); transition:opacity .2s,transform .2s; box-shadow:0 8px 24px rgba(0,0,0,.4); }
      #velflow-toast.visible { opacity:1; transform:translateY(0); }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureSvgFilter() {
    let svg = document.getElementById(SVG_ID);
    if (svg) return svg;
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = SVG_ID;
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;opacity:0;z-index:-1;';
    const defs = document.createElementNS(SVG_NS, 'defs');
    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = FILTER_ID;
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const transfer = document.createElementNS(SVG_NS, 'feComponentTransfer');
    transfer.setAttribute('result', 'toned');
    for (const tag of ['feFuncR', 'feFuncG', 'feFuncB']) {
      const fn = document.createElementNS(SVG_NS, tag);
      fn.setAttribute('type', 'table');
      fn.setAttribute('tableValues', '0 1');
      transfer.appendChild(fn);
    }
    const sat = document.createElementNS(SVG_NS, 'feColorMatrix');
    sat.setAttribute('type', 'saturate');
    sat.setAttribute('values', '1');
    sat.setAttribute('in', 'toned');
    sat.setAttribute('result', 'colored');
    const sharp = document.createElementNS(SVG_NS, 'feConvolveMatrix');
    sharp.setAttribute('order', '3');
    sharp.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
    sharp.setAttribute('preserveAlpha', 'true');
    sharp.setAttribute('in', 'colored');
    filter.appendChild(transfer);
    filter.appendChild(sat);
    filter.appendChild(sharp);
    defs.appendChild(filter);
    svg.appendChild(defs);
    (document.body || document.documentElement).appendChild(svg);
    return svg;
  }

  function applyFilter() {
    const videos = document.querySelectorAll('video');
    if (!cfg.enabled) {
      videos.forEach((v) => {
        if (v.dataset.velflowApplied) {
          v.style.filter = '';
          delete v.dataset.velflowApplied;
        }
      });
      syncBtn();
      return;
    }
    const svg = ensureSvgFilter();
    const filter = svg.querySelector('#' + FILTER_ID);
    const table = buildToneTable(cfg);
    for (const tag of ['feFuncR', 'feFuncG', 'feFuncB']) {
      const fn = filter.querySelector(tag);
      if (fn) fn.setAttribute('tableValues', table);
    }
    const sat = filter.querySelector('feColorMatrix');
    if (sat) sat.setAttribute('values', Math.max(0, Math.min(2.5, Number(cfg.saturation) || 1)).toFixed(3));
    const sharp = filter.querySelector('feConvolveMatrix');
    if (sharp) {
      const k = Math.max(0, Math.min(1, Number(cfg.sharpness) || 0)) * 0.45;
      if (k <= 0.001) {
        sharp.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
      } else {
        const c = (1 + 4 * k).toFixed(4), n = (-k).toFixed(4);
        sharp.setAttribute('kernelMatrix', `0 ${n} 0 ${n} ${c} ${n} 0 ${n} 0`);
      }
    }
    videos.forEach((v) => {
      v.style.filter = `url(#${FILTER_ID})`;
      v.dataset.velflowApplied = '1';
    });
    syncBtn();
  }

  function showToast(text) {
    const player = document.querySelector('#movie_player') || document.body;
    if (!player) return;
    let el = document.getElementById('velflow-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'velflow-toast';
      player.appendChild(el);
    } else if (el.parentElement !== player) {
      player.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), 2000);
  }

  function getActiveVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  function syncBtn() {
    const btn = document.getElementById('velflow-toggle-btn');
    if (!btn) return;
    btn.classList.toggle('velflow-active', Boolean(cfg.enabled));
    const label = (PRESETS[cfg.preset] && PRESETS[cfg.preset].label) || 'HDR Glow';
    btn.title = cfg.enabled
      ? `VelFlow ON (${label}) — Click: toggle | Right-click: cycle preset | Alt+V: compare`
      : 'VelFlow OFF — Click or Alt+V to enable';
  }

  function injectControls() {
    ensureStyles();
    const controls = document.querySelector('.ytp-right-controls');
    if (!controls) return;

    if (!document.getElementById('velflow-toggle-btn')) {
      const btn = document.createElement('button');
      btn.id = 'velflow-toggle-btn';
      btn.type = 'button';
      btn.className = 'ytp-button velflow-ytp-btn';
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M12 2L15.2 9.2L12 13.5L8.8 9.2L12 2Z" fill="currentColor"/><path d="M12 13V22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        cfg.enabled = !cfg.enabled;
        saveCfg(cfg);
        applyFilter();
        const label = (PRESETS[cfg.preset] && PRESETS[cfg.preset].label) || 'HDR Glow';
        showToast(cfg.enabled ? `VelFlow: ${label} ON` : 'VelFlow: OFF');
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextIdx = (PRESET_ORDER.indexOf(cfg.preset) + 1) % PRESET_ORDER.length;
        const nextKey = PRESET_ORDER[nextIdx];
        cfg = { ...cfg, enabled: true, preset: nextKey, ...PRESETS[nextKey] };
        saveCfg(cfg);
        applyFilter();
        showToast(`VelFlow Preset: ${PRESETS[nextKey].label}`);
      });
      controls.insertBefore(btn, controls.firstChild);
    }

    if (!document.getElementById('velflow-vlc-btn')) {
      const vlcBtn = document.createElement('button');
      vlcBtn.id = 'velflow-vlc-btn';
      vlcBtn.type = 'button';
      vlcBtn.className = 'ytp-button velflow-ytp-btn velflow-vlc-btn';
      vlcBtn.title = 'Open in VLC with VelFlow Smooth Motion (60-120 fps)';
      vlcBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none"><path d="M12 3L17.5 18.5H6.5L12 3Z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.4 10.5H14.6M8.1 14.5H15.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M4.5 20.5H19.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
      vlcBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const video = getActiveVideo();
        const t = video && Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : 0;
        if (video && !video.paused) video.pause();
        const mode = cfg.vlcMode === 'anime' ? 'anime' : 'motion';
        const url = `velflow://play?url=${encodeURIComponent(window.location.href)}&mode=${mode}&t=${t}`;
        showToast(`VelFlow: Launching in VLC (${mode === 'anime' ? 'Anime' : 'Smooth'} 60-120 fps)...`);
        const a = document.createElement('a');
        a.href = url;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 500);
      });
      const toggleBtn = document.getElementById('velflow-toggle-btn');
      controls.insertBefore(vlcBtn, toggleBtn ? toggleBtn.nextSibling : controls.firstChild);
    }

    syncBtn();
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'v') {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
      e.preventDefault();
      cfg.enabled = !cfg.enabled;
      saveCfg(cfg);
      applyFilter();
      const label = (PRESETS[cfg.preset] && PRESETS[cfg.preset].label) || 'HDR Glow';
      showToast(cfg.enabled ? `VelFlow: ${label} ON` : 'VelFlow: Original (OFF)');
    }
  });

  window.addEventListener('yt-navigate-finish', () => setTimeout(() => { injectControls(); applyFilter(); }, 250));
  new MutationObserver(() => {
    if (!document.getElementById('velflow-toggle-btn') && document.querySelector('.ytp-right-controls')) injectControls();
    if (cfg.enabled) {
      const v = getActiveVideo();
      if (v && !v.dataset.velflowApplied) applyFilter();
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  injectControls();
  applyFilter();
})();
