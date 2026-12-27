// VelFlow browser integration (YouTube + all HTML5 video websites):
// WebGL2 Optical Flow engine hook, native YouTube player-bar controls OR
// auto-hiding floating corner pill on other video sites, unified tabbed Flow + Filters panel,
// per-site ON/OFF toggle, 1-click "Open in VLC", and Alt+V / Alt+F hotkeys.

(() => {
  const api = typeof browser !== 'undefined' ? browser : chrome;
  const IS_YOUTUBE = /(^|\.)youtube\.com$/i.test(window.location.hostname || '');

  const PRESETS = {
    'hdr-glow':  { hdrLook: 0.45, exposure: 1.03, contrast: 1.08, saturation: 1.16, shadows: 0.14, sharpness: 0.20 },
    'anime-pop': { hdrLook: 0.55, exposure: 1.05, contrast: 1.12, saturation: 1.28, shadows: 0.18, sharpness: 0.45 },
    cinema:      { hdrLook: 0.35, exposure: 1.00, contrast: 1.10, saturation: 1.06, shadows: 0.08, sharpness: 0.10 },
    vivid:       { hdrLook: 0.72, exposure: 1.08, contrast: 1.16, saturation: 1.38, shadows: 0.25, sharpness: 0.35 }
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

  const FILTER_SLIDERS = ['hdrLook', 'exposure', 'contrast', 'saturation', 'shadows', 'sharpness'];
  const FPS_CYCLE = [0, 60, 90, 120, 144];
  const BLOCKED_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu'];
  const MIN_GENERIC_W = 160;
  const MIN_GENERIC_H = 100;

  let currentCfg = { ...DEFAULTS };
  let toastTimer = null;
  let storageTimer = null;
  let pendingStoragePatch = {};
  let panelOpen = false;
  let activeTab = 'flow'; // 'flow' | 'filters'
  let lastStats = { active: false, failed: false, reason: '', srcFps: 0, outFps: 0 };
  let lastObsCheck = 0;
  let checkTimer = null;
  const corsFailedVideos = new WeakSet();

  // Stylized Vel (spear) SVG icon for the player bar / floating dock
  const VEL_SVG = `
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2L15.2 9.2L12 13.5L8.8 9.2L12 2Z" fill="currentColor"/>
      <path d="M12 13V22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      <path d="M7.5 11.5C6 12.8 5.2 14.5 5 16.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>
      <path d="M16.5 11.5C18 12.8 18.8 14.5 19 16.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>
    </svg>
  `;

  // Play-in-VLC cone/launch icon
  const VLC_SVG = `
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 3L17.5 18.5H6.5L12 3Z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>
      <path d="M9.4 10.5H14.6M8.1 14.5H15.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M4.5 20.5H19.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>
  `;

  function getSiteHost() {
    const h = (window.location.hostname || '').toLowerCase();
    return h || (window.location.protocol === 'file:' ? 'local-file' : '');
  }

  function isSiteDisabled() {
    const host = getSiteHost();
    return Boolean(host && Array.isArray(currentCfg.disabledSites) && currentCfg.disabledSites.includes(host));
  }

  function isEffectiveEnabled() {
    return Boolean(currentCfg.enabled) && !isSiteDisabled();
  }

  function getUiContainer() {
    if (IS_YOUTUBE) {
      return document.querySelector('#movie_player') || document.body;
    }
    const fs = document.fullscreenElement;
    if (fs && fs.tagName !== 'VIDEO') return fs;
    if (fs && fs.parentElement) return fs.parentElement;
    return document.body || document.documentElement;
  }

  function showToast(text) {
    const container = getUiContainer();
    if (!container) return;
    let el = document.getElementById('velflow-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'velflow-toast';
      container.appendChild(el);
    } else if (el.parentElement !== container) {
      container.appendChild(el);
    }
    el.classList.toggle('velflow-toast-float', !IS_YOUTUBE);
    el.textContent = text;
    el.classList.add('velflow-toast-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('velflow-toast-visible');
    }, 1800);
  }

  function getFullscreenVideo() {
    const fs = document.fullscreenElement;
    if (!fs) return null;
    if (fs.tagName === 'VIDEO') return fs;
    return fs.querySelector('video');
  }

  function getBestGenericVideo() {
    const videos = document.querySelectorAll('video');
    if (!videos.length) return null;
    const fsVideo = getFullscreenVideo();
    const viewW = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewH = window.innerHeight || document.documentElement.clientHeight || 0;

    let best = null;
    let bestScore = -1;
    for (const v of videos) {
      if (!v.isConnected) continue;
      if (v.readyState === 0 && !v.currentSrc && !v.src && !v.srcObject) continue;
      const rect = v.getBoundingClientRect();
      const isFs = v === fsVideo;
      if (!isFs && (rect.width < MIN_GENERIC_W || rect.height < MIN_GENERIC_H)) continue;

      const visW = Math.max(0, Math.min(rect.right, viewW) - Math.max(rect.left, 0));
      const visH = Math.max(0, Math.min(rect.bottom, viewH) - Math.max(rect.top, 0));
      const visArea = visW * visH;
      if (!isFs && visArea <= 0 && v.paused) continue;

      let score = visArea + Math.min(rect.width * rect.height, 1e6) * 0.05;
      if (isFs) score += 1e12;
      if (!v.paused && !v.ended) score += 1e9;
      if (!v.muted) score += 1e7;
      if (v.controls) score += 1e6;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function getActiveVideo() {
    if (IS_YOUTUBE) {
      return (
        document.querySelector('video.html5-main-video') ||
        document.querySelector('ytd-reel-video-renderer[is-active] video') ||
        document.querySelector('video')
      );
    }
    return getBestGenericVideo();
  }

  function formatFpsShort(fps) {
    const n = Number(fps) || 0;
    return n > 0 ? String(n) : 'AUTO';
  }

  function formatFpsLabel(fps) {
    const n = Number(fps) || 0;
    return n > 0 ? `${n} fps` : 'Auto (Max Hz)';
  }

  function formatFlowMode(m) {
    if (m === 'anime') return 'Anime';
    if (m === 'ultra') return 'Ultra';
    if (m === 'off') return 'Off';
    return 'Film';
  }

  function formatPreset(p) {
    const map = {
      'hdr-glow': 'HDR Glow',
      'anime-pop': 'Anime Pop',
      cinema: 'Cinema',
      vivid: 'Vivid',
      custom: 'Custom',
      off: 'Off'
    };
    return map[p] || 'HDR Glow';
  }

  function formatSliderVal(key, val) {
    const n = Number(val);
    if (key === 'hdrLook' || key === 'shadows' || key === 'sharpness') {
      return `${Math.round(n * 100)}%`;
    }
    return n.toFixed(2);
  }

  // Stop YouTube player from intercepting clicks, drags, wheel scrolls, or focus inside VelFlow UI
  function isolateEvents(el, stopContextMenu) {
    for (const evt of BLOCKED_EVENTS) {
      if (evt === 'contextmenu' && !stopContextMenu) continue;
      el.addEventListener(evt, (e) => {
        e.stopPropagation();
      }, { passive: evt === 'touchmove' || evt === 'wheel' });
    }
  }

  function flushStorage() {
    if (storageTimer) {
      clearTimeout(storageTimer);
      storageTimer = null;
    }
    if (Object.keys(pendingStoragePatch).length > 0) {
      const toWrite = pendingStoragePatch;
      pendingStoragePatch = {};
      api.storage.local.set(toWrite);
    }
  }

  // Updates UI & GPU immediately on the same frame; debounces storage writes while dragging sliders
  function savePatch(patch, opts) {
    currentCfg = { ...currentCfg, ...patch };
    applyAll();
    Object.assign(pendingStoragePatch, patch);
    if (opts && opts.debounceStorage) {
      if (storageTimer) clearTimeout(storageTimer);
      storageTimer = setTimeout(flushStorage, 120);
    } else {
      flushStorage();
    }
  }

  function buildVlcUrl(mode) {
    const video = getActiveVideo();
    const startSec = video && Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : 0;
    const cleanUrl = window.location.href;
    const m = mode === 'anime' ? 'anime' : 'motion';
    return `velflow://play?url=${encodeURIComponent(cleanUrl)}&mode=${encodeURIComponent(m)}&t=${startSec}`;
  }

  function launchInVlc(modeOverride) {
    const mode = modeOverride || currentCfg.vlcMode || 'motion';
    const video = getActiveVideo();
    if (video && !video.paused) video.pause();
    const protocolUrl = buildVlcUrl(mode);
    showToast(`VelFlow: Launching in VLC (${mode === 'anime' ? 'Anime' : 'Smooth'} 60–120 fps)...`);

    const a = document.createElement('a');
    a.href = protocolUrl;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 500);
  }

  function onOpticalStats(stats) {
    lastStats = stats || lastStats;
    if (lastStats.failed && isEffectiveEnabled()) {
      const eng = window.__velflowOptical && window.__velflowOptical.getInstance();
      const v = eng ? eng.video : null;
      if (!IS_YOUTUBE && v && /CORS/i.test(lastStats.reason || '')) {
        corsFailedVideos.add(v);
      }
      if (window.__velflowShader) {
        const shaderOpts = IS_YOUTUBE ? { handledByWebGL: false } : { handledByWebGL: false, video: v || getActiveVideo() };
        window.__velflowShader.apply(currentCfg, shaderOpts);
      }
    }
    syncTelemetry();
  }

  function syncTelemetry() {
    const badge = document.getElementById('vf-telemetry');
    if (!badge) return;
    if (isSiteDisabled()) {
      badge.textContent = 'Site Paused';
      badge.classList.add('vf-fallback');
      return;
    }
    if (!currentCfg.enabled || currentCfg.flowMode === 'off') {
      badge.textContent = 'Flow OFF';
      badge.classList.add('vf-fallback');
      return;
    }
    if (lastStats.failed) {
      badge.textContent = lastStats.reason || 'SVG Fallback';
      badge.classList.add('vf-fallback');
      return;
    }
    badge.classList.remove('vf-fallback');
    const src = Math.round(lastStats.srcFps || 0);
    const out = Math.round(lastStats.outFps || 0);
    if (src > 0 && out > 0) {
      badge.textContent = `${src} → ${out} fps`;
    } else if (out > 0) {
      badge.textContent = `${out} fps Flow`;
    } else {
      badge.textContent = `${formatFlowMode(currentCfg.flowMode)} Ready`;
    }
  }

  function toggleSiteDisabled() {
    const host = getSiteHost();
    if (!host) return;
    const list = Array.isArray(currentCfg.disabledSites) ? currentCfg.disabledSites.slice() : [];
    const idx = list.indexOf(host);
    let paused = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(host);
      paused = true;
    }
    savePatch({ disabledSites: list });
    showToast(paused ? `VelFlow paused on ${host}` : `VelFlow enabled on ${host}`);
  }

  function syncPanel() {
    const panel = document.getElementById('velflow-frame-panel');
    if (!panel) return;
    panel.classList.toggle('velflow-panel-open', panelOpen);
    panel.classList.toggle('velflow-panel-float', !IS_YOUTUBE);

    // Master power pill
    const powerBtn = panel.querySelector('#vf-power');
    if (powerBtn) {
      const on = Boolean(currentCfg.enabled);
      powerBtn.classList.toggle('active', on);
      powerBtn.textContent = on ? 'ON' : 'OFF';
    }

    // Per-site toggle row
    const siteHostEl = panel.querySelector('#vf-site-host');
    const siteBtn = panel.querySelector('#vf-site-toggle');
    const host = getSiteHost();
    if (siteHostEl) siteHostEl.textContent = host || 'this site';
    if (siteBtn) {
      const siteOff = isSiteDisabled();
      siteBtn.classList.toggle('vf-site-off', siteOff);
      siteBtn.textContent = siteOff ? 'Resume site' : 'Active on site';
    }

    // Tabs
    panel.querySelectorAll('[data-vf-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.vfTab === activeTab);
    });
    panel.querySelectorAll('[data-vf-pane]').forEach((pane) => {
      pane.classList.toggle('active', pane.dataset.vfPane === activeTab);
    });

    // Flow tab controls
    const flowMode = currentCfg.flowMode || 'film';
    panel.querySelectorAll('[data-vf-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.vfMode === flowMode);
    });

    const targetFps = Number(currentCfg.targetFps) || 0;
    panel.querySelectorAll('[data-vf-fps]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.vfFps) === targetFps);
    });

    const strengthSlider = panel.querySelector('#vf-strength');
    const strengthVal = panel.querySelector('#vf-strength-val');
    const pct = Math.round(Math.max(0, Math.min(1, Number(currentCfg.flowStrength ?? 1))) * 100);
    if (strengthSlider && document.activeElement !== strengthSlider) {
      strengthSlider.value = String(pct);
    }
    if (strengthVal) strengthVal.textContent = `${pct}%`;

    const crispBtn = panel.querySelector('#vf-catmull');
    if (crispBtn) crispBtn.classList.toggle('active', currentCfg.catmullRom !== false);

    const splitBtn = panel.querySelector('#vf-split');
    if (splitBtn) splitBtn.classList.toggle('active', Boolean(currentCfg.compareSplit));

    // Filters tab controls
    panel.querySelectorAll('[data-vf-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.vfPreset === currentCfg.preset);
    });

    for (const key of FILTER_SLIDERS) {
      const inp = panel.querySelector(`#vf-f-${key}`);
      const valEl = panel.querySelector(`#vf-f-${key}-val`);
      if (inp && document.activeElement !== inp) {
        inp.value = String(currentCfg[key]);
      }
      if (valEl) valEl.textContent = formatSliderVal(key, currentCfg[key]);
    }

    syncTelemetry();
  }

  function syncButtons() {
    const effOn = isEffectiveEnabled();
    const dock = document.getElementById('velflow-float-dock');
    if (dock) {
      dock.classList.toggle('velflow-dock-open', panelOpen);
    }

    const toggleBtn = document.getElementById('velflow-toggle-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('velflow-active', effOn);
      toggleBtn.setAttribute(
        'title',
        isSiteDisabled()
          ? `VelFlow paused on ${getSiteHost()} — Open panel to resume`
          : effOn
            ? `VelFlow ON (${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)}) — Click: toggle | Right-click: Filters | Alt+V`
            : 'VelFlow OFF — Click or Alt+V to enable | Right-click: Filters'
      );
    }

    const fpsBtn = document.getElementById('velflow-fps-btn');
    if (fpsBtn) {
      const flowActive = effOn && (currentCfg.flowMode || 'film') !== 'off' && !lastStats.failed;
      fpsBtn.classList.toggle('velflow-active', flowActive);
      fpsBtn.classList.toggle('velflow-open', panelOpen);
      const pill = fpsBtn.querySelector('.velflow-fps-pill');
      if (pill) {
        pill.textContent =
          !effOn || currentCfg.flowMode === 'off'
            ? 'OFF'
            : formatFpsShort(currentCfg.targetFps);
      }
      fpsBtn.setAttribute(
        'title',
        `VelFlow Flow & Filters (${formatFlowMode(currentCfg.flowMode)} · ${formatFpsLabel(currentCfg.targetFps)}) — Click: open panel | Right-click: cycle FPS | Alt+F`
      );
    }

    syncPanel();
  }

  function ensureFramePanel() {
    const container = getUiContainer();
    if (!container) return;
    let panel = document.getElementById('velflow-frame-panel');
    if (panel) {
      if (panel.parentElement !== container) container.appendChild(panel);
      panel.classList.toggle('velflow-panel-float', !IS_YOUTUBE);
      return;
    }

    panel = document.createElement('div');
    panel.id = 'velflow-frame-panel';
    panel.classList.toggle('velflow-panel-float', !IS_YOUTUBE);
    panel.innerHTML = `
      <div class="vf-panel-head">
        <span class="vf-panel-title">VelFlow</span>
        <div class="vf-head-right">
          <span class="vf-telemetry" id="vf-telemetry">Ready</span>
          <button type="button" class="vf-power-btn" id="vf-power" title="Toggle VelFlow ON/OFF (Alt+V)">ON</button>
        </div>
      </div>

      <div class="vf-tabs" role="tablist">
        <button type="button" class="vf-tab" data-vf-tab="flow" role="tab">Optical Flow</button>
        <button type="button" class="vf-tab" data-vf-tab="filters" role="tab">HDR Filters</button>
      </div>

      <div class="vf-tab-pane" data-vf-pane="flow">
        <div class="vf-group">
          <div class="vf-group-label"><span>Optical Flow Mode</span></div>
          <div class="vf-seg vf-seg-4">
            <button type="button" class="vf-pill" data-vf-mode="off">Off</button>
            <button type="button" class="vf-pill" data-vf-mode="film">Film</button>
            <button type="button" class="vf-pill" data-vf-mode="anime">Anime</button>
            <button type="button" class="vf-pill" data-vf-mode="ultra">Ultra</button>
          </div>
        </div>

        <div class="vf-group">
          <div class="vf-group-label"><span>Target Frame Rate</span></div>
          <div class="vf-seg vf-seg-5">
            <button type="button" class="vf-pill" data-vf-fps="0">Auto</button>
            <button type="button" class="vf-pill" data-vf-fps="60">60</button>
            <button type="button" class="vf-pill" data-vf-fps="90">90</button>
            <button type="button" class="vf-pill" data-vf-fps="120">120</button>
            <button type="button" class="vf-pill" data-vf-fps="144">144</button>
          </div>
        </div>

        <div class="vf-group">
          <div class="vf-group-label">
            <label for="vf-strength">Flow Smoothness</label>
            <span class="vf-val" id="vf-strength-val">100%</span>
          </div>
          <input type="range" id="vf-strength" min="0" max="100" step="1" value="100">
        </div>

        <div class="vf-toggles">
          <button type="button" class="vf-toggle" id="vf-catmull">Crisp Motion</button>
          <button type="button" class="vf-toggle" id="vf-split">Split Compare</button>
        </div>
      </div>

      <div class="vf-tab-pane" data-vf-pane="filters">
        <div class="vf-group">
          <div class="vf-group-label"><span>Presets</span></div>
          <div class="vf-seg vf-seg-2">
            <button type="button" class="vf-pill" data-vf-preset="hdr-glow">HDR Glow</button>
            <button type="button" class="vf-pill" data-vf-preset="anime-pop">Anime Pop</button>
            <button type="button" class="vf-pill" data-vf-preset="cinema">Cinema</button>
            <button type="button" class="vf-pill" data-vf-preset="vivid">Vivid</button>
          </div>
        </div>

        <div class="vf-sliders">
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-hdrLook">HDR Glow</label><span class="vf-val" id="vf-f-hdrLook-val">45%</span></div>
            <input type="range" id="vf-f-hdrLook" min="0" max="1" step="0.01">
          </div>
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-exposure">Exposure</label><span class="vf-val" id="vf-f-exposure-val">1.03</span></div>
            <input type="range" id="vf-f-exposure" min="0.6" max="1.5" step="0.01">
          </div>
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-contrast">Contrast</label><span class="vf-val" id="vf-f-contrast-val">1.08</span></div>
            <input type="range" id="vf-f-contrast" min="0.7" max="1.5" step="0.01">
          </div>
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-saturation">Saturation</label><span class="vf-val" id="vf-f-saturation-val">1.16</span></div>
            <input type="range" id="vf-f-saturation" min="0.5" max="1.8" step="0.01">
          </div>
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-shadows">Shadow Lift</label><span class="vf-val" id="vf-f-shadows-val">14%</span></div>
            <input type="range" id="vf-f-shadows" min="0" max="1" step="0.01">
          </div>
          <div class="vf-slider-row">
            <div class="vf-group-label"><label for="vf-f-sharpness">Vel Sharpness</label><span class="vf-val" id="vf-f-sharpness-val">20%</span></div>
            <input type="range" id="vf-f-sharpness" min="0" max="1" step="0.01">
          </div>
        </div>

        <div class="vf-reset-row">
          <button type="button" class="vf-reset-btn" id="vf-reset-filters">Reset Filters</button>
        </div>
      </div>

      <div class="vf-panel-foot">
        <kbd>Alt</kbd>+<kbd>F</kbd> Panel · <kbd>Alt</kbd>+<kbd>V</kbd> Before/After
        <div class="vf-site-row">
          <span class="vf-site-host" id="vf-site-host">—</span>
          <button type="button" class="vf-site-btn" id="vf-site-toggle">Active on site</button>
        </div>
      </div>
    `;

    // Completely isolate the panel from YouTube's player mouse/pointer/touch/wheel listeners
    isolateEvents(panel, true);

    // Master ON/OFF button
    panel.querySelector('#vf-power').addEventListener('click', () => {
      const next = !currentCfg.enabled;
      savePatch({ enabled: next });
      showToast(
        next
          ? `VelFlow: ${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)} ON`
          : 'VelFlow: Original (OFF)'
      );
    });

    // Tab switcher
    panel.querySelectorAll('[data-vf-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.vfTab;
        syncPanel();
      });
    });

    // Flow mode pills
    panel.querySelectorAll('[data-vf-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.vfMode;
        const patch = { flowMode: mode };
        if (mode !== 'off' && !currentCfg.enabled) patch.enabled = true;
        if (mode === 'anime') patch.vlcMode = 'anime';
        savePatch(patch);
        showToast(mode === 'off' ? 'Optical Flow: OFF' : `Optical Flow: ${formatFlowMode(mode)}`);
      });
    });

    // Target FPS pills
    panel.querySelectorAll('[data-vf-fps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fps = Number(btn.dataset.vfFps) || 0;
        const patch = { targetFps: fps };
        if (currentCfg.flowMode === 'off') patch.flowMode = 'film';
        if (!currentCfg.enabled) patch.enabled = true;
        savePatch(patch);
        showToast(`Frame Rate Target: ${formatFpsLabel(fps)}`);
      });
    });

    // Flow smoothness slider (instant GPU update, debounced storage write)
    const strengthSlider = panel.querySelector('#vf-strength');
    if (strengthSlider) {
      strengthSlider.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        const valEl = panel.querySelector('#vf-strength-val');
        if (valEl) valEl.textContent = `${pct}%`;
        savePatch({ flowStrength: Math.max(0, Math.min(1, pct / 100)) }, { debounceStorage: true });
      });
      strengthSlider.addEventListener('change', flushStorage);
    }

    // Crisp Motion & Split Compare toggles
    panel.querySelector('#vf-catmull').addEventListener('click', () => {
      const next = currentCfg.catmullRom === false;
      savePatch({ catmullRom: next });
      showToast(next ? 'Crisp Motion (Catmull-Rom): ON' : 'Crisp Motion: Bilinear');
    });

    panel.querySelector('#vf-split').addEventListener('click', () => {
      const next = !currentCfg.compareSplit;
      savePatch({ compareSplit: next });
      showToast(next ? 'Split Compare: Left=Original | Right=VelFlow' : 'Split Compare: OFF');
    });

    // Preset buttons (in Filters tab)
    panel.querySelectorAll('[data-vf-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.vfPreset;
        const vals = PRESETS[p];
        if (!vals) return;
        savePatch({
          enabled: true,
          preset: p,
          ...vals,
          flowMode: p === 'anime-pop' ? 'anime' : currentCfg.flowMode,
          vlcMode: p === 'anime-pop' ? 'anime' : currentCfg.vlcMode
        });
        showToast(`Preset: ${formatPreset(p)}`);
      });
    });

    // Filter sliders (instant live update, debounced storage write)
    for (const key of FILTER_SLIDERS) {
      const inp = panel.querySelector(`#vf-f-${key}`);
      if (!inp) continue;
      inp.addEventListener('input', (e) => {
        const num = parseFloat(e.target.value);
        const valEl = panel.querySelector(`#vf-f-${key}-val`);
        if (valEl) valEl.textContent = formatSliderVal(key, num);
        savePatch({ enabled: true, preset: 'custom', [key]: num }, { debounceStorage: true });
      });
      inp.addEventListener('change', flushStorage);
    }

    // Reset Filters button
    panel.querySelector('#vf-reset-filters').addEventListener('click', () => {
      savePatch({ enabled: true, preset: 'hdr-glow', ...PRESETS['hdr-glow'] });
      showToast('Filters reset to HDR Glow');
    });

    // Per-site toggle button
    const siteToggle = panel.querySelector('#vf-site-toggle');
    if (siteToggle) {
      siteToggle.addEventListener('click', toggleSiteDisabled);
    }

    container.appendChild(panel);
    syncPanel();
  }

  function openPanel(tab) {
    ensureFramePanel();
    if (tab && panelOpen && activeTab === tab) {
      panelOpen = false;
    } else {
      if (tab) activeTab = tab;
      panelOpen = true;
    }
    syncButtons();
  }

  function toggleFramePanel(force) {
    ensureFramePanel();
    panelOpen = typeof force === 'boolean' ? force : !panelOpen;
    syncButtons();
  }

  function cycleTargetFps() {
    const cur = Number(currentCfg.targetFps) || 0;
    const idx = FPS_CYCLE.indexOf(cur);
    const next = FPS_CYCLE[(idx + 1) % FPS_CYCLE.length];
    const patch = { targetFps: next };
    if (currentCfg.flowMode === 'off') patch.flowMode = 'film';
    if (!currentCfg.enabled) patch.enabled = true;
    savePatch(patch);
    showToast(`VelFlow Target: ${formatFpsLabel(next)}`);
  }

  function createActionButtons() {
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'velflow-toggle-btn';
    toggleBtn.type = 'button';
    toggleBtn.className = 'ytp-button velflow-ytp-btn';
    toggleBtn.innerHTML = VEL_SVG;
    isolateEvents(toggleBtn, false);
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isSiteDisabled()) {
        toggleSiteDisabled();
        return;
      }
      const next = !currentCfg.enabled;
      savePatch({ enabled: next });
      showToast(
        next
          ? `VelFlow: ${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)} ON`
          : 'VelFlow: Original (OFF)'
      );
    });
    toggleBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPanel('filters');
    });

    const fpsBtn = document.createElement('button');
    fpsBtn.id = 'velflow-fps-btn';
    fpsBtn.type = 'button';
    fpsBtn.className = 'ytp-button velflow-ytp-btn velflow-fps-btn';
    fpsBtn.innerHTML = '<span class="velflow-fps-pill">AUTO</span>';
    isolateEvents(fpsBtn, false);
    fpsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFramePanel();
    });
    fpsBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cycleTargetFps();
    });

    const vlcBtn = document.createElement('button');
    vlcBtn.id = 'velflow-vlc-btn';
    vlcBtn.type = 'button';
    vlcBtn.className = 'ytp-button velflow-ytp-btn velflow-vlc-btn';
    vlcBtn.setAttribute('title', 'Open in VLC with VelFlow Smooth Motion (60–240 fps)');
    vlcBtn.innerHTML = VLC_SVG;
    isolateEvents(vlcBtn, false);
    vlcBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      launchInVlc();
    });

    return { toggleBtn, fpsBtn, vlcBtn };
  }

  function injectFloatDock(hasVideo) {
    const existing = document.getElementById('velflow-float-dock');
    const tinyFrame = (window.innerWidth || 0) < 180 || (window.innerHeight || 0) < 120;
    if ((!hasVideo && !panelOpen) || tinyFrame) {
      if (existing) existing.style.display = 'none';
      if (panelOpen && !hasVideo) {
        panelOpen = false;
        syncPanel();
      }
      return;
    }

    const container = getUiContainer();
    if (!container) return;

    let dock = existing;
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'velflow-float-dock';
      isolateEvents(dock, true);
      const { toggleBtn, fpsBtn, vlcBtn } = createActionButtons();
      dock.appendChild(toggleBtn);
      dock.appendChild(fpsBtn);
      dock.appendChild(vlcBtn);
      container.appendChild(dock);
    } else if (dock.parentElement !== container) {
      container.appendChild(dock);
    }
    dock.style.display = '';
    ensureFramePanel();
    syncButtons();
  }

  function injectControls() {
    if (!IS_YOUTUBE) {
      injectFloatDock(Boolean(getBestGenericVideo()));
      return;
    }

    const controls = document.querySelector('.ytp-right-controls');
    if (!controls) return;

    if (!document.getElementById('velflow-toggle-btn')) {
      const { toggleBtn, fpsBtn, vlcBtn } = createActionButtons();
      controls.insertBefore(toggleBtn, controls.firstChild);
      controls.insertBefore(fpsBtn, toggleBtn.nextSibling);
      controls.insertBefore(vlcBtn, fpsBtn.nextSibling);
    } else {
      const missingFps = !document.getElementById('velflow-fps-btn');
      const missingVlc = !document.getElementById('velflow-vlc-btn');
      if (missingFps || missingVlc) {
        const { fpsBtn, vlcBtn } = createActionButtons();
        const toggleBtn = document.getElementById('velflow-toggle-btn');
        if (missingFps) {
          controls.insertBefore(fpsBtn, toggleBtn ? toggleBtn.nextSibling : controls.firstChild);
        }
        if (missingVlc) {
          const anchor = document.getElementById('velflow-fps-btn') || toggleBtn;
          controls.insertBefore(vlcBtn, anchor ? anchor.nextSibling : controls.firstChild);
        }
      }
    }

    ensureFramePanel();
    syncButtons();
  }

  function applyAll() {
    const video = getActiveVideo();
    const effCfg = isEffectiveEnabled() ? currentCfg : { ...currentCfg, enabled: false };
    let handledByWebGL = false;

    const skipWebGL = !IS_YOUTUBE && video && corsFailedVideos.has(video);
    if (window.__velflowOptical) {
      const engine = window.__velflowOptical.getInstance(onOpticalStats);
      if (skipWebGL) {
        engine.stop();
        lastStats = {
          ...engine.getStatus(),
          active: false,
          failed: true,
          reason: 'CORS video fallback'
        };
      } else {
        handledByWebGL = engine.updateConfig(effCfg, video);
        lastStats = engine.getStatus();
      }
    }

    if (window.__velflowShader) {
      const shaderOpts = IS_YOUTUBE ? { handledByWebGL } : { handledByWebGL, video };
      window.__velflowShader.apply(effCfg, shaderOpts);
    }

    if (!IS_YOUTUBE) {
      injectFloatDock(Boolean(video));
    } else {
      syncButtons();
    }
  }

  function scheduleCheck() {
    if (checkTimer) return;
    checkTimer = setTimeout(() => {
      checkTimer = null;
      if (!IS_YOUTUBE) {
        const v = getBestGenericVideo();
        injectFloatDock(Boolean(v));
        const engine = window.__velflowOptical && window.__velflowOptical.getInstance(onOpticalStats);
        if (!v) {
          if (engine && engine.video) applyAll();
          return;
        }
        const effCfg = isEffectiveEnabled() ? currentCfg : { ...currentCfg, enabled: false };
        if (engine && engine.shouldRun(effCfg) && !corsFailedVideos.has(v) && engine.video !== v) {
          applyAll();
          return;
        }
        if (isEffectiveEnabled() && !v.dataset.velflowApplied) {
          const flowActive = engine && engine.isActive() && engine.video === v;
          if (!flowActive) applyAll();
        }
      }
    }, 220);
  }

  // Close panel reliably when pressing outside it (pointerdown avoids fighting button click events)
  document.addEventListener('pointerdown', (e) => {
    if (!panelOpen) return;
    const panel = document.getElementById('velflow-frame-panel');
    const fpsBtn = document.getElementById('velflow-fps-btn');
    const toggleBtn = document.getElementById('velflow-toggle-btn');
    const dock = document.getElementById('velflow-float-dock');
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const inside = (el) => el && (el.contains(e.target) || path.includes(el));
    if (inside(panel) || inside(fpsBtn) || inside(toggleBtn) || inside(dock)) return;
    panelOpen = false;
    syncButtons();
  }, true);

  // Load initial settings
  api.storage.local.get(Object.keys(DEFAULTS), (stored) => {
    currentCfg = { ...DEFAULTS, ...stored };
    if (!Array.isArray(currentCfg.disabledSites)) currentCfg.disabledSites = [];
    injectControls();
    applyAll();
  });

  // Live updates from popup or other tabs (skip redundant self-echoes!)
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let changed = false;
    for (const [k, { newValue }] of Object.entries(changes)) {
      if (currentCfg[k] !== newValue) {
        currentCfg[k] = newValue;
        changed = true;
      }
    }
    if (changed) applyAll();
  });

  // Messages from popup (Open in VLC, live telemetry stats, open panel)
  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === 'VELFLOW_LAUNCH_VLC') {
      launchInVlc(msg.mode);
      sendResponse({ ok: true });
    } else if (msg.type === 'VELFLOW_GET_STATS') {
      sendResponse(lastStats);
    } else if (msg.type === 'VELFLOW_TOGGLE_PANEL') {
      toggleFramePanel();
      sendResponse({ ok: true, open: panelOpen });
    }
  });

  // Hotkeys: Alt+V (Before/After), Alt+F (Flow & Filters panel), Escape (close panel)
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;

    if (e.key === 'Escape' && panelOpen) {
      panelOpen = false;
      syncButtons();
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      if (isSiteDisabled()) {
        toggleSiteDisabled();
        return;
      }
      const next = !currentCfg.enabled;
      savePatch({ enabled: next });
      showToast(
        next
          ? `VelFlow: ${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)} ON`
          : 'VelFlow: Original (OFF)'
      );
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFramePanel();
    }
  });

  if (IS_YOUTUBE) {
    // Keep controls, optical flow canvas, and filter alive across YouTube SPA navigation & DOM updates
    window.addEventListener('yt-navigate-finish', () => {
      setTimeout(() => {
        injectControls();
        applyAll();
      }, 250);
    });
  } else {
    document.addEventListener('play', scheduleCheck, true);
    document.addEventListener('playing', scheduleCheck, true);
    document.addEventListener('pause', scheduleCheck, true);
    document.addEventListener('loadedmetadata', scheduleCheck, true);
    document.addEventListener('fullscreenchange', () => {
      injectControls();
      applyAll();
    });
    window.addEventListener('resize', scheduleCheck, { passive: true });
    window.addEventListener('scroll', scheduleCheck, { passive: true });
  }

  // Throttled observer keeps the main thread responsive across SPAs and dynamic feeds
  const observer = new MutationObserver(() => {
    const now = performance.now();
    if (now - lastObsCheck < (IS_YOUTUBE ? 180 : 250)) return;
    lastObsCheck = now;

    if (!IS_YOUTUBE) {
      if (document.querySelector('video') || document.getElementById('velflow-float-dock')) {
        scheduleCheck();
      }
      return;
    }

    if (
      (!document.getElementById('velflow-toggle-btn') || !document.getElementById('velflow-fps-btn')) &&
      document.querySelector('.ytp-right-controls')
    ) {
      injectControls();
    }
    const v = getActiveVideo();
    if (!v) return;
    const effCfg = isEffectiveEnabled() ? currentCfg : { ...currentCfg, enabled: false };
    if (window.__velflowOptical) {
      const engine = window.__velflowOptical.getInstance(onOpticalStats);
      if (engine.shouldRun(effCfg) && !engine.failed && engine.video !== v) {
        applyAll();
        return;
      }
    }
    if (isEffectiveEnabled() && !v.dataset.velflowApplied) {
      const flowActive = window.__velflowOptical && window.__velflowOptical.getInstance().isActive();
      if (!flowActive) applyAll();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
