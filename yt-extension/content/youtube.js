// VelFlow YouTube integration: player bar toggle, 1-click "Open in VLC" button,
// SPA navigation watcher, and Alt+V Before/After hotkey.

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
    vlcMode: 'motion'
  };

  let currentCfg = { ...DEFAULTS };
  let toastTimer = null;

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
    }, 2000);
  }

  function getActiveVideo() {
    return (
      document.querySelector('video.html5-main-video') ||
      document.querySelector('ytd-reel-video-renderer[is-active] video') ||
      document.querySelector('video')
    );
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

    // Trigger custom protocol via hidden anchor click
    const a = document.createElement('a');
    a.href = protocolUrl;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 500);
  }

  function syncButtons() {
    const toggleBtn = document.getElementById('velflow-toggle-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('velflow-active', Boolean(currentCfg.enabled));
      toggleBtn.setAttribute(
        'title',
        currentCfg.enabled
          ? `VelFlow ON (${currentCfg.preset}) — click or Alt+V to toggle`
          : 'VelFlow OFF — click or Alt+V to enable'
      );
    }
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
        currentCfg.enabled = next;
        api.storage.local.set({ enabled: next });
        applyAll();
        showToast(next ? `VelFlow: ${formatPreset(currentCfg.preset)} ON` : 'VelFlow: OFF');
      });
      controls.insertBefore(btn, controls.firstChild);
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
      const toggleBtn = document.getElementById('velflow-toggle-btn');
      controls.insertBefore(vlcBtn, toggleBtn ? toggleBtn.nextSibling : controls.firstChild);
    }

    syncButtons();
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

  function applyAll() {
    if (window.__velflowShader) {
      window.__velflowShader.apply(currentCfg);
    }
    syncButtons();
  }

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

  // Direct message handler for popup "Open in VLC" button
  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'VELFLOW_LAUNCH_VLC') {
      launchInVlc(msg.mode);
      sendResponse({ ok: true });
    }
  });

  // Alt+V keyboard shortcut for instant Before/After comparison
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'v') {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
      e.preventDefault();
      const next = !currentCfg.enabled;
      currentCfg.enabled = next;
      api.storage.local.set({ enabled: next });
      applyAll();
      showToast(next ? `VelFlow: ${formatPreset(currentCfg.preset)} ON` : 'VelFlow: Original (OFF)');
    }
  });

  // Keep controls and filter alive across YouTube SPA navigation & DOM updates
  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(() => {
      injectControls();
      applyAll();
    }, 250);
  });

  const observer = new MutationObserver(() => {
    if (!document.getElementById('velflow-toggle-btn') && document.querySelector('.ytp-right-controls')) {
      injectControls();
    }
    if (currentCfg.enabled) {
      const v = getActiveVideo();
      if (v && !v.dataset.velflowApplied) {
        applyAll();
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
