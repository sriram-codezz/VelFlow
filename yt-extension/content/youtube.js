// VelFlow YouTube integration: WebGL2 Optical Flow engine hook, player bar controls,
// Frame Adjustment button + floating panel, 1-click "Open in VLC" button,
// SPA navigation watcher, and Alt+V / Alt+F hotkeys.

(() => {
  const api = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULTS = {
    enabled: true,
    preset: 'hdr-glow',
    hdrLook: 0.45,
    exposure: 1.03,
    contrast: 1.08,
    saturation: 1.16,
    shadows: 0.14,
    sharpness: 0.20,
    flowMode: 'film',
    targetFps: 0,
    flowStrength: 1.0,
    catmullRom: true,
    compareSplit: false,
    vlcMode: 'motion'
  };

  const FPS_CYCLE = [0, 60, 90, 120, 144];
  let currentCfg = { ...DEFAULTS };
  let toastTimer = null;
  let panelOpen = false;
  let lastStats = { active: false, failed: false, reason: '', srcFps: 0, outFps: 0 };

  // Stylized Vel (spear) SVG icon for the YouTube player bar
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
    el.classList.add('velflow-toast-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('velflow-toast-visible');
    }, 2100);
  }

  function getActiveVideo() {
    return (
      document.querySelector('video.html5-main-video') ||
      document.querySelector('ytd-reel-video-renderer[is-active] video') ||
      document.querySelector('video')
    );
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

  function savePatch(patch) {
    currentCfg = { ...currentCfg, ...patch };
    api.storage.local.set(patch);
    applyAll();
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
    if (video && !video.paused) {
      video.pause();
    }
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
    syncTelemetry();
  }

  function syncTelemetry() {
    const badge = document.getElementById('vf-telemetry');
    if (!badge) return;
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

  function syncPanel() {
    const panel = document.getElementById('velflow-frame-panel');
    if (!panel) return;
    panel.classList.toggle('velflow-panel-open', panelOpen);

    const flowMode = currentCfg.flowMode || 'film';
    panel.querySelectorAll('[data-vf-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.vfMode === flowMode);
    });

    const targetFps = Number(currentCfg.targetFps) || 0;
    panel.querySelectorAll('[data-vf-fps]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.vfFps) === targetFps);
    });

    const slider = panel.querySelector('#vf-strength');
    const valEl = panel.querySelector('#vf-strength-val');
    const pct = Math.round(Math.max(0, Math.min(1, Number(currentCfg.flowStrength ?? 1))) * 100);
    if (slider) slider.value = String(pct);
    if (valEl) valEl.textContent = `${pct}%`;

    const crispBtn = panel.querySelector('#vf-catmull');
    if (crispBtn) crispBtn.classList.toggle('active', currentCfg.catmullRom !== false);

    const splitBtn = panel.querySelector('#vf-split');
    if (splitBtn) splitBtn.classList.toggle('active', Boolean(currentCfg.compareSplit));

    syncTelemetry();
  }

  function syncButtons() {
    const toggleBtn = document.getElementById('velflow-toggle-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('velflow-active', Boolean(currentCfg.enabled));
      toggleBtn.setAttribute(
        'title',
        currentCfg.enabled
          ? `VelFlow ON (${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)}) — click or Alt+V to toggle`
          : 'VelFlow OFF — click or Alt+V to enable'
      );
    }

    const fpsBtn = document.getElementById('velflow-fps-btn');
    if (fpsBtn) {
      const flowActive = Boolean(currentCfg.enabled) && (currentCfg.flowMode || 'film') !== 'off' && !lastStats.failed;
      fpsBtn.classList.toggle('velflow-active', flowActive);
      fpsBtn.classList.toggle('velflow-open', panelOpen);
      const pill = fpsBtn.querySelector('.velflow-fps-pill');
      if (pill) {
        pill.textContent =
          !currentCfg.enabled || currentCfg.flowMode === 'off'
            ? 'OFF'
            : formatFpsShort(currentCfg.targetFps);
      }
      fpsBtn.setAttribute(
        'title',
        `VelFlow Frame Adjustment (${formatFlowMode(currentCfg.flowMode)} · ${formatFpsLabel(currentCfg.targetFps)}) — Click: adjust | Right-click: cycle FPS | Alt+F`
      );
    }

    syncPanel();
  }

  function ensureFramePanel() {
    const player = document.querySelector('#movie_player') || document.body;
    if (!player) return;
    let panel = document.getElementById('velflow-frame-panel');
    if (panel) {
      if (panel.parentElement !== player) player.appendChild(panel);
      return;
    }

    panel = document.createElement('div');
    panel.id = 'velflow-frame-panel';
    panel.innerHTML = `
      <div class="vf-panel-head">
        <span class="vf-panel-title">Optical Flow · Frame Adjust</span>
        <span class="vf-telemetry" id="vf-telemetry">Ready</span>
      </div>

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

      <div class="vf-panel-foot">
        <kbd>Alt</kbd>+<kbd>F</kbd> Frame Adjust · <kbd>Alt</kbd>+<kbd>V</kbd> Before/After
      </div>
    `;

    // Prevent clicks/drags inside the panel from toggling YouTube play/pause
    panel.addEventListener('click', (e) => e.stopPropagation());
    panel.addEventListener('mousedown', (e) => e.stopPropagation());
    panel.addEventListener('dblclick', (e) => e.stopPropagation());

    panel.querySelectorAll('[data-vf-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.vfMode;
        const patch = { flowMode: mode };
        if (mode !== 'off' && !currentCfg.enabled) patch.enabled = true;
        savePatch(patch);
        showToast(mode === 'off' ? 'Optical Flow: OFF' : `Optical Flow: ${formatFlowMode(mode)}`);
      });
    });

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

    const slider = panel.querySelector('#vf-strength');
    if (slider) {
      slider.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        savePatch({ flowStrength: Math.max(0, Math.min(1, pct / 100)) });
      });
    }

    const crispBtn = panel.querySelector('#vf-catmull');
    if (crispBtn) {
      crispBtn.addEventListener('click', () => {
        const next = currentCfg.catmullRom === false;
        savePatch({ catmullRom: next });
        showToast(next ? 'Crisp Motion (Catmull-Rom): ON' : 'Crisp Motion: Bilinear');
      });
    }

    const splitBtn = panel.querySelector('#vf-split');
    if (splitBtn) {
      splitBtn.addEventListener('click', () => {
        const next = !currentCfg.compareSplit;
        savePatch({ compareSplit: next });
        showToast(next ? 'Split Compare: Left=Original | Right=VelFlow' : 'Split Compare: OFF');
      });
    }

    player.appendChild(panel);
    syncPanel();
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

  function injectControls() {
    const controls = document.querySelector('.ytp-right-controls');
    if (!controls) return;

    if (!document.getElementById('velflow-toggle-btn')) {
      const btn = document.createElement('button');
      btn.id = 'velflow-toggle-btn';
      btn.type = 'button';
      btn.className = 'ytp-button velflow-ytp-btn';
      btn.innerHTML = VEL_SVG;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !currentCfg.enabled;
        savePatch({ enabled: next });
        showToast(
          next
            ? `VelFlow: ${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)} ON`
            : 'VelFlow: Original (OFF)'
        );
      });
      controls.insertBefore(btn, controls.firstChild);
    }

    if (!document.getElementById('velflow-fps-btn')) {
      const fpsBtn = document.createElement('button');
      fpsBtn.id = 'velflow-fps-btn';
      fpsBtn.type = 'button';
      fpsBtn.className = 'ytp-button velflow-ytp-btn velflow-fps-btn';
      fpsBtn.innerHTML = '<span class="velflow-fps-pill">AUTO</span>';
      fpsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFramePanel();
      });
      fpsBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        cycleTargetFps();
      });
      const toggleBtn = document.getElementById('velflow-toggle-btn');
      controls.insertBefore(fpsBtn, toggleBtn ? toggleBtn.nextSibling : controls.firstChild);
    }

    if (!document.getElementById('velflow-vlc-btn')) {
      const vlcBtn = document.createElement('button');
      vlcBtn.id = 'velflow-vlc-btn';
      vlcBtn.type = 'button';
      vlcBtn.className = 'ytp-button velflow-ytp-btn velflow-vlc-btn';
      vlcBtn.setAttribute('title', 'Open in VLC with VelFlow Smooth Motion (60–120 fps)');
      vlcBtn.innerHTML = VLC_SVG;
      vlcBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        launchInVlc();
      });
      const fpsBtn = document.getElementById('velflow-fps-btn');
      const toggleBtn = document.getElementById('velflow-toggle-btn');
      const anchor = fpsBtn || toggleBtn;
      controls.insertBefore(vlcBtn, anchor ? anchor.nextSibling : controls.firstChild);
    }

    ensureFramePanel();
    syncButtons();
  }

  function applyAll() {
    const video = getActiveVideo();
    let handledByWebGL = false;

    if (window.__velflowOptical) {
      const engine = window.__velflowOptical.getInstance(onOpticalStats);
      handledByWebGL = engine.updateConfig(currentCfg, video);
      lastStats = engine.getStatus();
    }

    if (window.__velflowShader) {
      window.__velflowShader.apply(currentCfg, { handledByWebGL });
    }

    syncButtons();
  }

  // Close floating panel when clicking outside or pressing Escape
  document.addEventListener('click', (e) => {
    if (!panelOpen) return;
    const panel = document.getElementById('velflow-frame-panel');
    const fpsBtn = document.getElementById('velflow-fps-btn');
    if (panel && panel.contains(e.target)) return;
    if (fpsBtn && fpsBtn.contains(e.target)) return;
    panelOpen = false;
    syncButtons();
  });

  // Load initial settings
  api.storage.local.get(Object.keys(DEFAULTS), (stored) => {
    currentCfg = { ...DEFAULTS, ...stored };
    injectControls();
    applyAll();
  });

  // Live updates from popup or other tabs
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [k, { newValue }] of Object.entries(changes)) {
      currentCfg[k] = newValue;
    }
    applyAll();
  });

  // Messages from popup (Open in VLC, live telemetry stats)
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

  // Hotkeys: Alt+V (Before/After), Alt+F (Frame Adjustment panel), Escape (close panel)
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

  // Keep controls, optical flow canvas, and filter alive across YouTube SPA navigation & DOM updates
  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(() => {
      injectControls();
      applyAll();
    }, 250);
  });

  const observer = new MutationObserver(() => {
    if (
      (!document.getElementById('velflow-toggle-btn') || !document.getElementById('velflow-fps-btn')) &&
      document.querySelector('.ytp-right-controls')
    ) {
      injectControls();
    }
    const v = getActiveVideo();
    if (!v) return;
    if (window.__velflowOptical) {
      const engine = window.__velflowOptical.getInstance(onOpticalStats);
      if (engine.shouldRun(currentCfg) && !engine.failed && engine.video !== v) {
        applyAll();
        return;
      }
    }
    if (currentCfg.enabled && !v.dataset.velflowApplied) {
      const flowActive = window.__velflowOptical && window.__velflowOptical.getInstance().isActive();
      if (!flowActive) applyAll();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
