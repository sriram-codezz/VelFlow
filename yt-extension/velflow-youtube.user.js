// ==UserScript==
// @name         VelFlow — YouTube Optical Flow & HDR Glow
// @namespace    https://github.com/sriram-codezz/VelFlow
// @version      2.3.0
// @description  Real-time WebGL2 Optical Flow (60-144+ fps), HDR Glow, Anime Pop, Cinema & Vel Sharpness on YouTube with unified responsive Flow + Filters player panel + 1-click VLC launch.
// @author       sriram-codezz
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/sriram-codezz/VelFlow/main/yt-extension/velflow-youtube.user.js
// @updateURL    https://raw.githubusercontent.com/sriram-codezz/VelFlow/main/yt-extension/velflow-youtube.user.js
// ==/UserScript==

(() => {
  'use strict';
  if (!document.getElementById('velflow-us-style')) {
    const st = document.createElement('style');
    st.id = 'velflow-us-style';
    st.textContent = "/* VelFlow YouTube Optical Flow canvas, player bar controls, unified Flow + Filters panel & toast */\n\n.velflow-flow-canvas {\n  position: absolute;\n  pointer-events: none;\n  z-index: 0;\n  display: block;\n}\n\n.velflow-ytp-btn {\n  display: inline-flex !important;\n  align-items: center;\n  justify-content: center;\n  width: 40px !important;\n  height: 100% !important;\n  color: rgba(255, 255, 255, 0.78);\n  transition: color 0.14s ease, filter 0.14s ease, transform 0.1s ease;\n  vertical-align: top;\n  cursor: pointer;\n  touch-action: manipulation;\n  user-select: none;\n  -webkit-user-select: none;\n}\n\n.velflow-ytp-btn:hover {\n  color: #ffffff;\n  transform: scale(1.06);\n}\n\n.velflow-ytp-btn:active {\n  transform: scale(0.93);\n}\n\n.velflow-ytp-btn.velflow-active {\n  color: #f59e0b;\n  filter: drop-shadow(0 0 6px rgba(20, 184, 166, 0.75));\n}\n\n.velflow-vlc-btn:hover {\n  color: #2dd4bf;\n  filter: drop-shadow(0 0 6px rgba(45, 212, 191, 0.65));\n}\n\n/* Frame Adjustment & Filter button in YouTube player bar */\n.velflow-fps-btn {\n  width: auto !important;\n  min-width: 48px !important;\n  padding: 0 7px !important;\n}\n\n.velflow-fps-pill {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  padding: 2px 8px;\n  border-radius: 999px;\n  border: 1px solid rgba(148, 163, 184, 0.45);\n  background: rgba(11, 13, 20, 0.72);\n  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif;\n  font-size: 10px;\n  font-weight: 800;\n  letter-spacing: 0.04em;\n  line-height: 1.3;\n  color: rgba(255, 255, 255, 0.88);\n  transition: border-color 0.14s ease, background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;\n}\n\n.velflow-fps-btn.velflow-active .velflow-fps-pill {\n  border-color: rgba(45, 212, 191, 0.85);\n  background: linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(20, 184, 166, 0.34));\n  color: #ffffff;\n  box-shadow: 0 0 8px rgba(20, 184, 166, 0.45);\n}\n\n.velflow-fps-btn.velflow-open .velflow-fps-pill {\n  border-color: #fbbf24;\n  box-shadow: 0 0 10px rgba(245, 158, 11, 0.55);\n}\n\n/* Floating Unified Panel (Optical Flow + HDR Filters) */\n#velflow-frame-panel {\n  position: absolute;\n  right: 14px;\n  bottom: 60px;\n  z-index: 9999;\n  width: 288px;\n  max-height: calc(100% - 76px);\n  overflow-y: auto;\n  overflow-x: hidden;\n  padding: 12px;\n  border-radius: 14px;\n  background: rgba(11, 13, 20, 0.94);\n  backdrop-filter: blur(14px);\n  -webkit-backdrop-filter: blur(14px);\n  border: 1px solid rgba(45, 212, 191, 0.38);\n  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.68);\n  color: #f8fafc;\n  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif;\n  font-size: 12px;\n  line-height: 1.35;\n  opacity: 0;\n  transform: translateY(8px) scale(0.98);\n  pointer-events: none;\n  visibility: hidden;\n  transition: opacity 0.12s ease, transform 0.12s ease, visibility 0.12s ease;\n  touch-action: manipulation;\n  user-select: none;\n  -webkit-user-select: none;\n  scrollbar-width: thin;\n  scrollbar-color: rgba(45, 212, 191, 0.4) transparent;\n}\n\n#velflow-frame-panel.velflow-panel-open {\n  opacity: 1;\n  transform: translateY(0) scale(1);\n  pointer-events: auto;\n  visibility: visible;\n}\n\n#velflow-frame-panel * {\n  box-sizing: border-box;\n}\n\n#velflow-frame-panel button {\n  cursor: pointer;\n  touch-action: manipulation;\n  user-select: none;\n  -webkit-user-select: none;\n  font-family: inherit;\n}\n\n#velflow-frame-panel button:active {\n  transform: scale(0.95);\n}\n\n#velflow-frame-panel button:focus-visible {\n  outline: 2px solid #2dd4bf;\n  outline-offset: 1px;\n}\n\n.vf-panel-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  margin-bottom: 9px;\n}\n\n.vf-panel-title {\n  font-size: 12px;\n  font-weight: 800;\n  letter-spacing: 0.02em;\n  background: linear-gradient(90deg, #fde047, #f59e0b 45%, #2dd4bf);\n  -webkit-background-clip: text;\n  -webkit-text-fill-color: transparent;\n}\n\n.vf-head-right {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n}\n\n.vf-telemetry {\n  font-size: 10px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  padding: 2px 7px;\n  border-radius: 999px;\n  background: rgba(20, 184, 166, 0.16);\n  border: 1px solid rgba(45, 212, 191, 0.38);\n  color: #5eead4;\n  white-space: nowrap;\n}\n\n.vf-telemetry.vf-fallback {\n  background: rgba(245, 158, 11, 0.16);\n  border-color: rgba(245, 158, 11, 0.42);\n  color: #fcd34d;\n}\n\n.vf-power-btn {\n  padding: 2px 8px;\n  border-radius: 999px;\n  border: 1px solid rgba(148, 163, 184, 0.3);\n  background: rgba(30, 41, 59, 0.85);\n  color: #94a3b8;\n  font-size: 10px;\n  font-weight: 800;\n  letter-spacing: 0.04em;\n  transition: background 0.1s ease, border-color 0.1s ease, color 0.1s ease;\n}\n\n.vf-power-btn.active {\n  background: linear-gradient(90deg, rgba(245, 158, 11, 0.34), rgba(20, 184, 166, 0.4));\n  border-color: #2dd4bf;\n  color: #ffffff;\n}\n\n/* Tab Switcher */\n.vf-tabs {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  gap: 4px;\n  padding: 3px;\n  border-radius: 9px;\n  background: rgba(26, 33, 51, 0.9);\n  border: 1px solid rgba(148, 163, 184, 0.18);\n  margin-bottom: 10px;\n}\n\n.vf-tab {\n  border: none;\n  border-radius: 6px;\n  padding: 6px 8px;\n  font-size: 11px;\n  font-weight: 700;\n  letter-spacing: 0.02em;\n  background: transparent;\n  color: #94a3b8;\n  transition: background 0.1s ease, color 0.1s ease;\n}\n\n.vf-tab:hover {\n  color: #e2e8f0;\n}\n\n.vf-tab.active {\n  background: linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(20, 184, 166, 0.36));\n  color: #ffffff;\n  box-shadow: inset 0 0 0 1px rgba(45, 212, 191, 0.5);\n}\n\n.vf-tab-pane {\n  display: none;\n}\n\n.vf-tab-pane.active {\n  display: block;\n}\n\n.vf-group {\n  margin-bottom: 9px;\n}\n\n.vf-group-label {\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n  font-size: 10px;\n  font-weight: 700;\n  text-transform: uppercase;\n  letter-spacing: 0.06em;\n  color: #94a3b8;\n  margin-bottom: 5px;\n}\n\n.vf-group-label span.vf-val {\n  color: #e2e8f0;\n  font-variant-numeric: tabular-nums;\n  text-transform: none;\n  letter-spacing: 0;\n  font-size: 11px;\n}\n\n.vf-seg {\n  display: grid;\n  gap: 5px;\n}\n\n.vf-seg-2 {\n  grid-template-columns: repeat(2, 1fr);\n}\n\n.vf-seg-4 {\n  grid-template-columns: repeat(4, 1fr);\n}\n\n.vf-seg-5 {\n  grid-template-columns: repeat(5, 1fr);\n}\n\n.vf-pill {\n  border: 1px solid rgba(148, 163, 184, 0.24);\n  background: rgba(26, 33, 51, 0.92);\n  color: #cbd5e1;\n  border-radius: 7px;\n  padding: 6px 4px;\n  font-size: 11px;\n  font-weight: 600;\n  line-height: 1.15;\n  transition: border-color 0.1s ease, background 0.1s ease, color 0.1s ease, transform 0.08s ease;\n}\n\n.vf-pill:hover {\n  border-color: rgba(45, 212, 191, 0.65);\n  color: #ffffff;\n}\n\n.vf-pill.active {\n  background: linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(20, 184, 166, 0.36));\n  border-color: #14b8a6;\n  color: #ffffff;\n}\n\n/* Filter sliders — larger hit area so dragging feels effortless */\n#velflow-frame-panel input[type=\"range\"] {\n  -webkit-appearance: none;\n  appearance: none;\n  width: 100%;\n  height: 18px;\n  margin: 0;\n  background: transparent;\n  cursor: pointer;\n  touch-action: none;\n}\n\n#velflow-frame-panel input[type=\"range\"]::-webkit-slider-runnable-track {\n  height: 5px;\n  border-radius: 999px;\n  background: rgba(148, 163, 184, 0.28);\n}\n\n#velflow-frame-panel input[type=\"range\"]::-webkit-slider-thumb {\n  -webkit-appearance: none;\n  appearance: none;\n  width: 14px;\n  height: 14px;\n  margin-top: -4.5px;\n  border-radius: 50%;\n  background: #2dd4bf;\n  border: 2px solid #0b0d14;\n  box-shadow: 0 0 6px rgba(45, 212, 191, 0.7);\n  transition: transform 0.1s ease, background 0.1s ease;\n}\n\n#velflow-frame-panel input[type=\"range\"]:hover::-webkit-slider-thumb,\n#velflow-frame-panel input[type=\"range\"]:active::-webkit-slider-thumb {\n  transform: scale(1.18);\n  background: #fbbf24;\n}\n\n#velflow-frame-panel input[type=\"range\"]::-moz-range-track {\n  height: 5px;\n  border-radius: 999px;\n  background: rgba(148, 163, 184, 0.28);\n}\n\n#velflow-frame-panel input[type=\"range\"]::-moz-range-thumb {\n  width: 14px;\n  height: 14px;\n  border-radius: 50%;\n  background: #2dd4bf;\n  border: 2px solid #0b0d14;\n}\n\n.vf-sliders {\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  margin-bottom: 8px;\n}\n\n.vf-slider-row {\n  display: flex;\n  flex-direction: column;\n}\n\n.vf-toggles {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  gap: 6px;\n  margin-bottom: 8px;\n}\n\n.vf-toggle {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 5px;\n  border: 1px solid rgba(148, 163, 184, 0.24);\n  background: rgba(26, 33, 51, 0.85);\n  color: #cbd5e1;\n  border-radius: 7px;\n  padding: 6px 6px;\n  font-size: 10.5px;\n  font-weight: 600;\n  transition: border-color 0.1s ease, background 0.1s ease, color 0.1s ease, transform 0.08s ease;\n}\n\n.vf-toggle:hover {\n  border-color: rgba(245, 158, 11, 0.55);\n  color: #ffffff;\n}\n\n.vf-toggle.active {\n  border-color: #f59e0b;\n  background: rgba(245, 158, 11, 0.22);\n  color: #fde68a;\n}\n\n.vf-reset-row {\n  display: flex;\n  justify-content: flex-end;\n  margin-bottom: 6px;\n}\n\n.vf-reset-btn {\n  border: 1px solid rgba(148, 163, 184, 0.22);\n  background: rgba(26, 33, 51, 0.75);\n  color: #cbd5e1;\n  border-radius: 6px;\n  padding: 4px 10px;\n  font-size: 10.5px;\n  font-weight: 600;\n  transition: border-color 0.1s ease, color 0.1s ease;\n}\n\n.vf-reset-btn:hover {\n  border-color: rgba(245, 158, 11, 0.5);\n  color: #ffffff;\n}\n\n.vf-panel-foot {\n  font-size: 10px;\n  color: #94a3b8;\n  text-align: center;\n  border-top: 1px solid rgba(148, 163, 184, 0.14);\n  padding-top: 7px;\n}\n\n.vf-panel-foot kbd {\n  background: rgba(30, 41, 59, 0.9);\n  border: 1px solid rgba(148, 163, 184, 0.25);\n  border-radius: 3px;\n  padding: 0 3px;\n  font-size: 9.5px;\n  color: #e2e8f0;\n}\n\n/* Toast notification */\n#velflow-toast {\n  position: absolute;\n  top: 16px;\n  right: 16px;\n  z-index: 10000;\n  padding: 8px 14px;\n  border-radius: 999px;\n  background: rgba(11, 13, 20, 0.9);\n  backdrop-filter: blur(10px);\n  -webkit-backdrop-filter: blur(10px);\n  border: 1px solid rgba(20, 184, 166, 0.48);\n  color: #f8fafc;\n  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif;\n  font-size: 13px;\n  font-weight: 600;\n  letter-spacing: 0.01em;\n  pointer-events: none;\n  opacity: 0;\n  transform: translateY(-6px);\n  transition: opacity 0.18s ease, transform 0.18s ease;\n  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);\n}\n\n#velflow-toast.velflow-toast-visible {\n  opacity: 1;\n  transform: translateY(0);\n}";
    (document.head || document.documentElement).appendChild(st);
  }
  if (typeof window.__velflowGmApi === 'undefined') {
    const loadAll = () => {
      try {
        const raw = typeof GM_getValue === 'function' ? GM_getValue('velflow_cfg', null) : null;
        return raw ? JSON.parse(raw) : {};
      } catch (_) { return {}; }
    };
    const saveAll = (obj) => {
      try {
        if (typeof GM_setValue === 'function') GM_setValue('velflow_cfg', JSON.stringify(obj));
      } catch (_) {}
    };
    window.__velflowGmApi = {
      storage: {
        local: {
          get(keys, cb) {
            const all = loadAll();
            const out = {};
            for (const k of keys) if (all[k] !== undefined) out[k] = all[k];
            cb(out);
          },
          set(patch) { saveAll({ ...loadAll(), ...patch }); }
        },
        onChanged: { addListener() {} }
      },
      runtime: { onMessage: { addListener() {} } }
    };
  }
})();

// VelFlow GPU-composited HDR Glow, shadow lift, contrast, saturation & sharpening engine.
// Uses an inline SVG filter graph (65-point nonlinear LUT + color matrix + convolve sharpen)
// so it runs natively on the browser's GPU compositor on every YouTube video without CORS errors.

(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_ID = 'velflow-svg-filters';
  const FILTER_ID = 'velflow-filter';
  const LUT_SAMPLES = 65;

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  // Computes a smooth nonlinear tone curve combining exposure, shadow lift,
  // HDR-look S-curve pop, and contrast (modeled after VelFlow's Vulkan LUT).
  function buildToneTable(cfg) {
    const hdr = Number(cfg.hdrLook) || 0;
    const exposure = Number(cfg.exposure) || 1;
    const contrast = Number(cfg.contrast) || 1;
    const shadows = Number(cfg.shadows) || 0;

    const values = [];
    for (let i = 0; i < LUT_SAMPLES; i++) {
      let x = i / (LUT_SAMPLES - 1);

      // Convert sRGB-like signal to approximate linear light
      let lin = Math.pow(x, 2.2);

      // Apply exposure
      lin *= exposure;

      // Shadow lift (smoothly raises dark regions without washing out highlights)
      if (shadows > 0) {
        const lift = shadows * 0.12 * Math.pow(1 - clamp01(lin), 2.4);
        lin += lift;
      }

      // Soft highlight roll-off so exposure/HDR pop never hard-clips whites
      if (lin > 0.85) {
        const over = lin - 0.85;
        lin = 0.85 + (0.15 * over) / (over + 0.15);
      }

      let y = Math.pow(clamp01(lin), 1 / 2.2);

      // HDR Look: micro-contrast S-curve around midtones
      if (hdr > 0) {
        const sCurve = y * y * (3 - 2 * y);
        y = y * (1 - hdr * 0.42) + sCurve * (hdr * 0.42);
      }

      // Linear contrast around 0.5 pivot
      y = (y - 0.5) * contrast + 0.5;

      values.push(clamp01(y).toFixed(4));
    }
    return values.join(' ');
  }

  function ensureSvgFilter() {
    let svg = document.getElementById(SVG_ID);
    if (svg) return svg;

    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = SVG_ID;
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText =
      'position:fixed;width:0;height:0;pointer-events:none;opacity:0;z-index:-1;';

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

  function updateFilter(cfg) {
    const svg = ensureSvgFilter();
    const filter = svg.querySelector('#' + FILTER_ID);
    if (!filter) return;

    const table = buildToneTable(cfg);
    for (const tag of ['feFuncR', 'feFuncG', 'feFuncB']) {
      const fn = filter.querySelector(tag);
      if (fn) fn.setAttribute('tableValues', table);
    }

    const sat = filter.querySelector('feColorMatrix');
    if (sat) {
      const satVal = Math.max(0, Math.min(2.5, Number(cfg.saturation) || 1));
      sat.setAttribute('values', satVal.toFixed(3));
    }

    const sharp = filter.querySelector('feConvolveMatrix');
    if (sharp) {
      const k = Math.max(0, Math.min(1, Number(cfg.sharpness) || 0)) * 0.45;
      if (k <= 0.001) {
        sharp.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
      } else {
        const c = (1 + 4 * k).toFixed(4);
        const n = (-k).toFixed(4);
        sharp.setAttribute('kernelMatrix', `0 ${n} 0 ${n} ${c} ${n} 0 ${n} 0`);
      }
    }
  }

  function applyToVideos(cfg, opts) {
    const videos = document.querySelectorAll('video');
    const skip = Boolean(opts && opts.handledByWebGL);
    if (!cfg.enabled || skip) {
      videos.forEach((v) => {
        if (v.dataset.velflowApplied) {
          v.style.filter = '';
          delete v.dataset.velflowApplied;
        }
      });
      return;
    }

    updateFilter(cfg);
    videos.forEach((v) => {
      if (v.style.filter !== `url("#${FILTER_ID}")` && v.style.filter !== `url(#${FILTER_ID})`) {
        v.style.filter = `url(#${FILTER_ID})`;
      }
      v.dataset.velflowApplied = '1';
    });
  }

  window.__velflowShader = {
    apply: applyToVideos
  };
})();

// VelFlow Real-Time WebGL2 Optical Flow & Frame Interpolation Engine for YouTube.
// v2.3 pipeline (optimized for locked 60–144+ fps & zero confetti/ghosting):
//   1. Anti-aliased RGBA pyramid (luma, R, G, B) — compact resolution for real-time speed
//   2. 1x1 GPU analysis pass (CUT_FRAG) run ONCE per frame pair:
//        - RGB + changed-area scene-cut detector (2,300,000x faster than per-pixel!)
//        - Duplicate/held-frame detector (smooths anime-on-2s/3s without freezing motion!)
//   3. Fast hierarchical block matching (L2 -> L1 -> L0) with per-level 3x3 vector median
//   4. Symmetric midpoint flow projection + signed occlusion mask (project.comp port)
//   5. Compact 3x3 edge-preserving joint bilateral flow polish (2.8x faster than 5x5)
//   6. Ultra-fast artifact-free single-pass warp:
//        - Zero per-pixel exp(-28*d) confetti shredding (clean spatial weights only)
//        - Static-overlay lock (protects subtitles/logos/watermarks from background panning!)
//        - RGB occlusion-aware side selection (zero double-exposure ghosting on mouth flaps/edges)
//        - Zero-cost fast path for Catmull-Rom + HDR Glow + Vel Sharpness
//   7. Dynamic VSync-locked pacing using rVFC expectedDisplayTime + PLL genlock + held-frame bridging
//
// SPDX-License-Identifier: LGPL-2.1-or-later

(() => {
  'use strict';

  const MAX_FLOW_UV = 0.11; // ~211 px/frame @ 1080p for fast anime/camera whip-pans

  const VERT_SRC = `#version 300 es
  precision highp float;
  const vec2 POS[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2( 3.0, -1.0),
    vec2(-1.0,  3.0)
  );
  out vec2 vUv;
  void main() {
    vec2 p = POS[gl_VertexID];
    vUv = p * 0.5 + 0.5;
    gl_Position = vec4(p, 0.0, 1.0);
  }`;

  // Pass 0: RGB video -> anti-aliased (luma, R, G, B) at L0 analysis resolution.
  // 5-tap cross-Gaussian filter cuts YouTube DCT noise in nearly half the taps of 9-tap.
  const LUMA_FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  in vec2 vUv;
  out vec4 outColor;
  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }
  void main() {
    vec2 o = uTexel * 1.25;
    vec3 rgb = 0.40 * texture(uTex, vUv).rgb
             + 0.15 * texture(uTex, clamp(vUv + vec2(-o.x,  0.0), 0.0, 1.0)).rgb
             + 0.15 * texture(uTex, clamp(vUv + vec2( o.x,  0.0), 0.0, 1.0)).rgb
             + 0.15 * texture(uTex, clamp(vUv + vec2( 0.0, -o.y), 0.0, 1.0)).rgb
             + 0.15 * texture(uTex, clamp(vUv + vec2( 0.0,  o.y), 0.0, 1.0)).rgb;
    outColor = vec4(luma(rgb), rgb);
  }`;

  // Pass 1: Anti-aliased pyramid downsample (4 overlapping bilinear taps)
  const DOWN_FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D uSrc;
  uniform vec2 uSrcTexel;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    vec2 o = uSrcTexel * 0.75;
    outColor = 0.25 * (
      texture(uSrc, clamp(vUv + vec2(-o.x, -o.y), 0.0, 1.0)) +
      texture(uSrc, clamp(vUv + vec2( o.x, -o.y), 0.0, 1.0)) +
      texture(uSrc, clamp(vUv + vec2(-o.x,  o.y), 0.0, 1.0)) +
      texture(uSrc, clamp(vUv + vec2( o.x,  o.y), 0.0, 1.0))
    );
  }`;

  // Pass 1b: 1x1 GPU Scene-Cut & Held-Frame Detector — runs ONCE per decoded frame pair!
  // Output: r = isSceneCut (0 or 1), g = meanRgbDiff [0,1], b = changedFrac [0,1], a = 1.0
  // Moves 64 texture lookups OUT of the 2.3M-pixel full-res warp pass (2.3M x faster!).
  const CUT_FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D uPrevL2;
  uniform sampler2D uCurL2;
  uniform int uDrawn;
  out vec4 outColor;
  void main() {
    float avgDiff = 0.0;
    float changed = 0.0;
    for (int y = 0; y < 6; y++) {
      for (int x = 0; x < 8; x++) {
        vec2 suv = vec2((float(x) + 0.5) / 8.0, (float(y) + 0.5) / 6.0);
        vec3 a = texture(uPrevL2, suv).gba;
        vec3 b = texture(uCurL2, suv).gba;
        vec3 ad = abs(a - b);
        float d = max(ad.r, max(ad.g, ad.b));
        avgDiff += d;
        if (d > 0.13) changed += 1.0;
      }
    }
    avgDiff /= 48.0;
    float frac = changed / 48.0;
    float avgThresh = (uDrawn != 0) ? 0.15 : 0.19;
    float fracThresh = (uDrawn != 0) ? 0.48 : 0.56;
    float isCut = ((avgDiff > avgThresh) || (frac > fracThresh)) ? 1.0 : 0.0;
    outColor = vec4(isCut, clamp(avgDiff, 0.0, 1.0), clamp(frac, 0.0, 1.0), 1.0);
  }`;

  function flowCodec(packedFlow) {
    if (packedFlow) {
      return `
        vec2 decFlow(vec2 xy) { return (xy * 2.0 - 1.0) * uMaxFlowUv; }
        vec2 encFlow(vec2 uvV) { return clamp(uvV / uMaxFlowUv, -1.0, 1.0) * 0.5 + 0.5; }
        float decOcc(float w) { return w * 2.0 - 1.0; }
        float encOcc(float o) { return clamp(o, -1.0, 1.0) * 0.5 + 0.5; }
      `;
    }
    return `
      vec2 decFlow(vec2 xy) { return xy; }
      vec2 encFlow(vec2 uvV) { return uvV; }
      float decOcc(float w) { return w; }
      float encOcc(float o) { return o; }
    `;
  }

  // Pass 2: Fast Hierarchical Block Matching (dense 3x3 weighted patch, early exit)
  // Coarse L2 search uses stride-2 over ±5 (+ local ±1 refine) for wide fast-pan coverage
  // at a fraction of the texture fetches of an exhaustive grid.
  function makeSearchFrag(packedFlow) {
    return `#version 300 es
    precision highp float;
    uniform sampler2D uTexA;
    uniform sampler2D uTexB;
    uniform sampler2D uParent;
    uniform vec2 uTexel;
    uniform vec2 uParentTexel;
    uniform int uCoarsest;
    uniform int uRadius;
    uniform float uLambda;
    uniform float uFineStep;
    uniform float uMaxFlowUv;
    in vec2 vUv;
    out vec4 outColor;

    ${flowCodec(packedFlow)}

    // 5-tap dense cross + 4 corners weighted patch (reads luma from .r)
    const vec2 TAPS[9] = vec2[9](
      vec2(-1.0, -1.0), vec2(0.0, -1.0), vec2(1.0, -1.0),
      vec2(-1.0,  0.0), vec2(0.0,  0.0), vec2(1.0,  0.0),
      vec2(-1.0,  1.0), vec2(0.0,  1.0), vec2(1.0,  1.0)
    );
    const float WEIGHTS[9] = float[9](
      0.0625, 0.125, 0.0625,
      0.1250, 0.250, 0.1250,
      0.0625, 0.125, 0.0625
    );

    float refA[9];
    vec2 gPred;

    float patchError(vec2 vPx) {
      vec2 vUvDelta = vPx * uTexel;
      float s = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 uvB = clamp(vUv + TAPS[i] * uTexel + vUvDelta, vec2(0.0), vec2(1.0));
        s += WEIGHTS[i] * abs(refA[i] - texture(uTexB, uvB).r);
      }
      return s;
    }

    float patchCost(vec2 vPx) {
      return patchError(vPx) + uLambda * min(length(vPx - gPred), 8.0);
    }

    void main() {
      for (int i = 0; i < 9; i++) {
        refA[i] = texture(uTexA, clamp(vUv + TAPS[i] * uTexel, vec2(0.0), vec2(1.0))).r;
      }

      vec2 best = vec2(0.0);
      float low = 1e9;

      if (uCoarsest != 0) {
        gPred = vec2(0.0);
        low = patchCost(best);

        // If patch is nearly static/flat, skip wide search completely!
        if (low > 0.008) {
          for (int y = -4; y <= 4; y += 2) {
            if (abs(y) > uRadius) continue;
            for (int x = -4; x <= 4; x += 2) {
              if (abs(x) > uRadius) continue;
              if (x == 0 && y == 0) continue;
              float c = patchCost(vec2(float(x), float(y)));
              if (c < low) { low = c; best = vec2(float(x), float(y)); }
            }
          }
          // Extended axial probes catch whip-pans (±6 L2 px)
          float rE = float(uRadius) + 2.0;
          vec2 ext[4] = vec2[4](vec2(-rE, 0.0), vec2(rE, 0.0), vec2(0.0, -rE), vec2(0.0, rE));
          for (int i = 0; i < 4; i++) {
            float c = patchCost(ext[i]);
            if (c < low) { low = c; best = ext[i]; }
          }
          // Local integer ±1 refinement around winner
          vec2 seed = best;
          for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
              if (dx == 0 && dy == 0) continue;
              vec2 v = seed + vec2(float(dx), float(dy));
              float c = patchCost(v);
              if (c < low) { low = c; best = v; }
            }
          }
        }
      } else {
        vec2 uvToPx = 1.0 / uTexel;
        gPred = decFlow(texture(uParent, clamp(vUv, 0.0, 1.0)).xy) * uvToPx;
        best = gPred;
        low = patchCost(best);

        if (low > 0.006) {
          float c0 = patchCost(vec2(0.0));
          if (c0 < low) { low = c0; best = vec2(0.0); }

          vec2 offs[4] = vec2[4](
            vec2(-uParentTexel.x, 0.0),
            vec2( uParentTexel.x, 0.0),
            vec2(0.0, -uParentTexel.y),
            vec2(0.0,  uParentTexel.y)
          );
          for (int i = 0; i < 4; i++) {
            if (low <= 0.005) break;
            vec2 cand = decFlow(texture(uParent, clamp(vUv + offs[i], 0.0, 1.0)).xy) * uvToPx;
            float c = patchCost(cand);
            if (c < low) { low = c; best = cand; }
          }
        }
      }

      // Sub-pixel diamond refinement
      float stepSz = (uCoarsest != 0) ? 0.5 : 1.0;
      for (int iter = 0; iter < 4; iter++) {
        if (stepSz < uFineStep - 0.001 || low <= 0.004) break;
        vec2 origin = best;
        vec2 dirs[4] = vec2[4](
          vec2(-stepSz, 0.0), vec2(stepSz, 0.0),
          vec2(0.0, -stepSz), vec2(0.0, stepSz)
        );
        for (int i = 0; i < 4; i++) {
          float c = patchCost(origin + dirs[i]);
          if (c < low) { low = c; best = origin + dirs[i]; }
        }
        stepSz *= 0.5;
      }

      vec2 bestUv = best * uTexel;
      float rawErr = patchError(best);

      float maxLen = uMaxFlowUv * 1.4142;
      if (length(bestUv) > maxLen) {
        bestUv = normalize(bestUv) * maxLen;
      }

      outColor = vec4(encFlow(bestUv), clamp(rawErr, 0.0, 1.0), 1.0);
    }`;
  }

  // Pass 3: 3x3 Vector Median Filter (applied after EVERY pyramid level L2 -> L1 -> L0)
  function makeMedianFrag(packedFlow) {
    return `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    uniform vec2 uTexel;
    uniform float uMaxFlowUv;
    in vec2 vUv;
    out vec4 outColor;
    ${flowCodec(packedFlow)}
    void main() {
      vec2 f[9];
      float err[9];
      int idx = 0;
      for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
          vec4 s = texture(uSrc, clamp(vUv + vec2(float(dx), float(dy)) * uTexel, vec2(0.0), vec2(1.0)));
          f[idx] = decFlow(s.xy);
          err[idx] = s.z;
          idx++;
        }
      }
      int best = 4;
      float low = 1e9;
      for (int i = 0; i < 9; i++) {
        float dSum = (i == 4) ? -0.001 : 0.0;
        for (int j = 0; j < 9; j++) {
          dSum += distance(f[i], f[j]);
        }
        if (dSum < low) { low = dSum; best = i; }
      }
      outColor = vec4(encFlow(f[best]), err[best], 1.0);
    }`;
  }

  // Pass 4: Symmetric Midpoint Flow Projection & RGB Occlusion Mask
  // Uses RGB max-channel error (catches red mouth vs skin/teeth!) + forward-backward consistency
  function makeProjectFrag(packedFlow) {
    return `#version 300 es
    precision highp float;
    uniform sampler2D uPrevL0;
    uniform sampler2D uCurL0;
    uniform sampler2D uFwd;
    uniform sampler2D uBwd;
    uniform vec2 uTexel;
    uniform float uMaxFlowUv;
    uniform int uDrawn;
    in vec2 vUv;
    out vec4 outColor;

    ${flowCodec(packedFlow)}

    const vec2 TAPS[5] = vec2[5](
      vec2( 0.0,  0.0),
      vec2(-1.0,  0.0), vec2( 1.0,  0.0),
      vec2( 0.0, -1.0), vec2( 0.0,  1.0)
    );
    const float W[5] = float[5](0.36, 0.16, 0.16, 0.16, 0.16);

    vec2 fwdAt(vec2 uv) { return  decFlow(texture(uFwd, clamp(uv, 0.0, 1.0)).xy); }
    vec2 bwdAt(vec2 uv) { return -decFlow(texture(uBwd, clamp(uv, 0.0, 1.0)).xy); }

    vec2 bestV = vec2(0.0);
    float bestCost = 1e9;
    float bestErr = 1.0;
    float bestOcc = 0.0;

    void consider(vec2 v, float priorBonus) {
      vec2 a = vUv - 0.5 * v;
      vec2 b = vUv + 0.5 * v;
      float sad = 0.0;
      for (int i = 0; i < 5; i++) {
        vec2 o = TAPS[i] * uTexel;
        vec3 ca = texture(uPrevL0, clamp(a + o, 0.0, 1.0)).gba;
        vec3 cb = texture(uCurL0,  clamp(b + o, 0.0, 1.0)).gba;
        vec3 d = abs(ca - cb);
        sad += W[i] * max(d.r, max(d.g, d.b));
      }

      float e1 = min(length((v - fwdAt(a)) / uTexel), 12.0);
      float e2 = min(length((v - bwdAt(b)) / uTexel), 12.0);

      float cost = sad + 0.006 * min(e1, e2) + 0.0018 * max(e1, e2) + priorBonus;
      if (cost < bestCost) {
        bestCost = cost;
        bestV = v;
        bestErr = sad;
        bestOcc = clamp((e1 - e2) / 2.8, -1.0, 1.0);
      }
    }

    void main() {
      vec2 f = fwdAt(vUv);
      vec2 b = bwdAt(vUv);
      // Strong zero-motion preference keeps flat anime fills, chin lines & static subtitles locked!
      float zeroBias = (uDrawn != 0) ? -0.012 : -0.005;
      consider(vec2(0.0), zeroBias);
      consider(f, 0.0);
      consider(b, 0.0);
      consider(fwdAt(vUv - 0.5 * f), 0.0);
      consider(bwdAt(vUv + 0.5 * b), 0.0);

      vec2 o = uTexel * 2.5;
      consider(fwdAt(vUv + vec2(-o.x, 0.0)), 0.001);
      consider(fwdAt(vUv + vec2( o.x, 0.0)), 0.001);
      consider(bwdAt(vUv + vec2(0.0, -o.y)), 0.001);
      consider(bwdAt(vUv + vec2(0.0,  o.y)), 0.001);

      outColor = vec4(encFlow(bestV), clamp(bestErr, 0.0, 1.0), encOcc(bestOcc));
    }`;
  }

  // Pass 5: Compact 3x3 Edge-Preserving Joint Bilateral Flow Polish (2.8x faster than 5x5!)
  // Preserves sharp boundaries around static subtitles & moving characters while keeping
  // interior regions silky-smooth.
  function makeBilateralFrag(packedFlow) {
    return `#version 300 es
    precision highp float;
    uniform sampler2D uFlow;
    uniform sampler2D uGuidePrev;
    uniform sampler2D uGuideCur;
    uniform vec2 uTexel;
    uniform float uMaxFlowUv;
    in vec2 vUv;
    out vec4 outColor;

    ${flowCodec(packedFlow)}

    void main() {
      vec4 cRaw = texture(uFlow, vUv);
      vec2 cV = decFlow(cRaw.xy);
      float cErr = cRaw.z;
      float cOcc = decOcc(cRaw.w);
      vec3 cRgb = 0.5 * (
        texture(uGuidePrev, clamp(vUv - 0.5 * cV, 0.0, 1.0)).gba +
        texture(uGuideCur,  clamp(vUv + 0.5 * cV, 0.0, 1.0)).gba
      );

      vec2 sumV = vec2(0.0);
      float sumOcc = 0.0;
      float sumW = 0.0;
      // Preserve worst nearby error slightly so small mouth/blink flips don't average away!
      float peakErr = cErr;

      for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
          vec2 uvN = clamp(vUv + vec2(float(dx), float(dy)) * uTexel, 0.0, 1.0);
          vec4 nRaw = texture(uFlow, uvN);
          vec2 nV = decFlow(nRaw.xy);
          float nErr = nRaw.z;
          float nOcc = decOcc(nRaw.w);
          vec3 nRgb = 0.5 * (
            texture(uGuidePrev, clamp(uvN - 0.5 * nV, 0.0, 1.0)).gba +
            texture(uGuideCur,  clamp(uvN + 0.5 * nV, 0.0, 1.0)).gba
          );

          float dist2 = float(dx * dx + dy * dy);
          float wSpace = exp(-dist2 * 0.5);
          vec3 dRgb = abs(nRgb - cRgb);
          float wColor = exp(-max(dRgb.r, max(dRgb.g, dRgb.b)) * 16.0);
          float vDiffPx = length((nV - cV) / uTexel);
          float wVec = exp(-vDiffPx * 0.7);
          float wConf = exp(-nErr * 16.0) + 0.04;

          float w = wSpace * wColor * wVec * wConf;
          sumV += nV * w;
          sumOcc += nOcc * w;
          sumW += w;
          // Dilate error over 3x3 L0 so entire mouth-flap/blink regions switch uniformly!
          peakErr = max(peakErr, nErr);
        }
      }

      if (sumW > 1e-6) {
        cV = sumV / sumW;
        cOcc = sumOcc / sumW;
      }
      float outErr = max(cErr, peakErr);
      outColor = vec4(encFlow(cV), clamp(outErr, 0.0, 1.0), encOcc(cOcc));
    }`;
  }

  // Pass 6: Ultra-Fast Artifact-Free Warp + Static Overlay Lock + Catmull-Rom + HDR Glow
  // Reads precomputed 1x1 `uCut` texture (ZERO scene-cut loop per pixel!).
  // Zero per-pixel exp(-28*d) confetti! Zero double-exposure ghosting on mouth flaps!
  function makeWarpFrag(packedFlow) {
    return `#version 300 es
    precision highp float;
    uniform sampler2D uPrev;
    uniform sampler2D uCur;
    uniform sampler2D uProj;
    uniform sampler2D uCut;       // 1x1 texture: r = isSceneCut, g = meanDiff
    uniform vec2 uVideoTexel;
    uniform vec2 uFlowTexel;
    uniform float uAlpha;
    uniform float uStrength;
    uniform float uMaxFlowUv;
    uniform int uFlowEnabled;
    uniform int uDrawn;
    uniform int uCatmullRom;
    uniform int uCompareSplit;
    // Picture enhancement uniforms (matching shader.js)
    uniform int uGradeEnabled;
    uniform float uHdrLook;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uShadows;
    uniform float uSharpness;

    in vec2 vUv;
    out vec4 outColor;

    ${flowCodec(packedFlow)}

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    float maxDiff(vec3 a, vec3 b) {
      vec3 d = abs(a - b);
      return max(d.r, max(d.g, d.b));
    }

    vec3 sampleCatmullRom(sampler2D tex, vec2 uv) {
      vec2 texSize = 1.0 / uVideoTexel;
      vec2 p = uv * texSize;
      vec2 c = floor(p - 0.5) + 0.5;
      vec2 f = p - c;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
      vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
      vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
      vec2 w3 = f * f * (-0.5 + 0.5 * f);
      vec2 w12 = w1 + w2;
      vec2 mid = c + w2 / w12;
      vec3 s = texture(tex, clamp(mid * uVideoTexel, 0.0, 1.0)).rgb * (w12.x * w12.y)
             + texture(tex, clamp(vec2(mid.x, c.y - 1.0) * uVideoTexel, 0.0, 1.0)).rgb * (w12.x * w0.y)
             + texture(tex, clamp(vec2(mid.x, c.y + 2.0) * uVideoTexel, 0.0, 1.0)).rgb * (w12.x * w3.y)
             + texture(tex, clamp(vec2(c.x - 1.0, mid.y) * uVideoTexel, 0.0, 1.0)).rgb * (w0.x * w12.y)
             + texture(tex, clamp(vec2(c.x + 2.0, mid.y) * uVideoTexel, 0.0, 1.0)).rgb * (w3.x * w12.y);
      float wSum = w12.x * w12.y + w12.x * (w0.y + w3.y) + w12.y * (w0.x + w3.x);
      return clamp(s / wSum, 0.0, 1.0);
    }

    vec3 sampleFast(sampler2D tex, vec2 uv, float sharpAmt) {
      vec2 cuv = clamp(uv, 0.0, 1.0);
      if (uCatmullRom == 0 && sharpAmt <= 0.005) {
        return texture(tex, cuv).rgb;
      }
      vec3 cr = sampleCatmullRom(tex, cuv);
      if (sharpAmt > 0.005) {
        vec3 lin = texture(tex, cuv).rgb;
        vec3 detail = clamp(cr - lin, vec3(-0.14), vec3(0.14));
        return clamp(cr + detail * (sharpAmt * 2.2), 0.0, 1.0);
      }
      return cr;
    }

    vec3 gradeColor(vec3 col) {
      if (uGradeEnabled == 0) return col;
      vec3 c = clamp(col, 0.0, 1.0);
      vec3 lin = pow(c, vec3(2.2)) * uExposure;
      if (uShadows > 0.0) {
        lin += uShadows * 0.12 * pow(1.0 - clamp(lin, 0.0, 1.0), vec3(2.4));
      }
      vec3 over = max(lin - 0.85, vec3(0.0));
      vec3 rolled = 0.85 + (0.15 * over) / (over + 0.15);
      lin = mix(lin, rolled, step(vec3(0.85), lin));
      vec3 y = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));
      if (uHdrLook > 0.0) {
        vec3 sCurve = y * y * (3.0 - 2.0 * y);
        y = mix(y, sCurve, uHdrLook * 0.42);
      }
      y = (y - 0.5) * uContrast + 0.5;
      float l = luma(y);
      y = mix(vec3(l), y, uSaturation);
      return clamp(y, 0.0, 1.0);
    }

    vec3 computeInterpolated(vec2 uv, float sharpAmt) {
      if (uFlowEnabled == 0 || uStrength <= 0.001) {
        return sampleFast(uCur, uv, sharpAmt);
      }

      float t = clamp(uAlpha, 0.0, 1.0);
      if (t <= 0.002) return sampleFast(uPrev, uv, sharpAmt);
      if (t >= 0.998) return sampleFast(uCur, uv, sharpAmt);

      // Single-texel precomputed scene-cut flag (instantaneous!)
      if (texelFetch(uCut, ivec2(0, 0), 0).r > 0.5) {
        return (t < 0.5) ? sampleFast(uPrev, uv, sharpAmt) : sampleFast(uCur, uv, sharpAmt);
      }

      // Sample unified bilaterally-polished motion field with smooth hardware bilinear filtering!
      vec4 proj = texture(uProj, uv);
      vec2 v = decFlow(proj.xy);
      float err = proj.z;
      float occ = decOcc(proj.w);

      // Static overlay / subtitle / watermark protection & never-worse-than-static invariant:
      vec3 staticA = texture(uPrev, uv).rgb;
      vec3 staticB = texture(uCur, uv).rgb;
      float staticD = maxDiff(staticA, staticB);
      float crispS = (uDrawn != 0) ? step(0.5, t) : smoothstep(0.42, 0.58, t);
      vec3 crispStatic = (crispS <= 0.001) ? staticA
                       : (crispS >= 0.999) ? staticB
                       : mix(staticA, staticB, crispS);

      // In Anime mode, if the dilated spatial error says this region changed drawings
      // (like a mouth flapping closed<->open or blinking eyes), switch the WHOLE region
      // cleanly to the native frame — 0% confetti, 0% double teeth!
      float errLo = (uDrawn != 0) ? 0.018 : 0.065;
      float errHi = (uDrawn != 0) ? 0.032 : 0.130;
      float errBad = smoothstep(errLo, errHi, err);
      if (errBad >= 0.999) {
        vec3 nativeCrisp = (crispS <= 0.001) ? sampleFast(uPrev, uv, sharpAmt)
                         : (crispS >= 0.999) ? sampleFast(uCur, uv, sharpAmt)
                         : mix(sampleFast(uPrev, uv, sharpAmt), sampleFast(uCur, uv, sharpAmt), crispS);
        return nativeCrisp;
      }

      // If unwarped pixels are virtually identical (flat fill, static chin shadow, subtitle, logo),
      // keep the crisp static pixel instead of letting stray motion vectors shred it!
      if (staticD < 0.045) {
        vec3 locked = (uDrawn != 0)
          ? ((t < 0.5) ? sampleFast(uPrev, uv, sharpAmt) : sampleFast(uCur, uv, sharpAmt))
          : mix(sampleFast(uPrev, uv, sharpAmt), sampleFast(uCur, uv, sharpAmt), t);
        if (errBad > 0.001) return mix(locked, crispStatic, errBad);
        return locked;
      }

      vec2 uvA = clamp(uv - t * v, 0.0, 1.0);
      vec2 uvB = clamp(uv + (1.0 - t) * v, 0.0, 1.0);
      vec3 colA = sampleFast(uPrev, uvA, sharpAmt);
      vec3 colB = sampleFast(uCur, uvB, sharpAmt);
      float warpD = maxDiff(colA, colB);

      // Require real photometric gain from warping (Anime: strict 0.55x; Film: must beat static)
      float acceptThresh = (uDrawn != 0) ? staticD * 0.55 : staticD + 0.015;
      if (warpD > acceptThresh) {
        return (crispS <= 0.001) ? sampleFast(uPrev, uv, sharpAmt)
             : (crispS >= 0.999) ? sampleFast(uCur, uv, sharpAmt)
             : mix(sampleFast(uPrev, uv, sharpAmt), sampleFast(uCur, uv, sharpAmt), crispS);
      }

      // Disoccluded edges (occ != 0) cleanly pick the single frame that actually sees this spot.
      float side = clamp(t + occ * 1.15, 0.0, 1.0);
      float occGate = smoothstep(0.03, 0.11, warpD) * smoothstep(0.18, 0.45, abs(occ));
      float s = mix(t, side, occGate);
      vec3 warped = mix(colA, colB, s);

      // High-error fallback uses dilated spatial errBad (uniform across region) + high-threshold safety
      float pixBad = (uDrawn != 0)
        ? smoothstep(0.22, 0.34, warpD)
        : smoothstep(0.24, 0.42, warpD);
      float bad = max(errBad, pixBad);
      if (bad > 0.001) {
        warped = mix(warped, crispStatic, bad);
      }

      // Flow Smoothness slider (< 100%) fades cleanly toward the nearest native frame
      if (uStrength < 0.999) {
        vec3 nearest = (t < 0.5) ? sampleFast(uPrev, uv, sharpAmt) : sampleFast(uCur, uv, sharpAmt);
        warped = mix(nearest, warped, uStrength);
      }

      return warped;
    }

    void main() {
      if (uCompareSplit != 0 && vUv.x < 0.5) {
        outColor = vec4(texture(uCur, vUv).rgb, 1.0);
        return;
      }
      float sharpAmt = (uGradeEnabled != 0) ? max(0.0, uSharpness) : 0.0;
      vec3 center = computeInterpolated(vUv, sharpAmt);
      outColor = vec4(gradeColor(center), 1.0);
    }`;
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(sh) || 'unknown shader error';
      gl.deleteShader(sh);
      throw new Error('VelFlow shader compile error: ' + info);
    }
    return sh;
  }

  function linkProgram(gl, vertSrc, fragSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteProgram(prog);
      throw new Error('VelFlow program link error: ' + info);
    }
    return prog;
  }

  function createTarget(gl, width, height, internalFormat, format, type, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    return { tex, fbo, width, height };
  }

  function deleteTarget(gl, t) {
    if (!t) return;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.tex) gl.deleteTexture(t.tex);
  }

  function createVideoTex(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function evenDim(n, minVal) {
    return Math.max(minVal, Math.round(n / 2) * 2);
  }

  // Standard video frame intervals (ms) — includes 12fps anime-on-2s & 8fps anime-on-3s!
  const STD_DT_MS = [
    1000 / 60, 1000 / 59.94, 1000 / 50,
    1000 / 30, 1000 / 29.97, 1000 / 25,
    1000 / 24, 1000 / 23.976, 1000 / 12, 1000 / 8
  ];

  function snapToStdFrameDt(dtMs) {
    for (let i = 0; i < STD_DT_MS.length; i++) {
      const std = STD_DT_MS[i];
      if (Math.abs(dtMs - std) / std < 0.05) {
        return std;
      }
    }
    return dtMs;
  }

  class VelFlowOpticalEngine {
    constructor(onStats) {
      this.onStats = typeof onStats === 'function' ? onStats : null;
      this.video = null;
      this.canvas = null;
      this.gl = null;
      this.vao = null;
      this.dummyTex = null;
      this.packedFlow = true;
      this.programs = null;
      this.videoTex = [null, null, null];
      this.prevSlot = 0;
      this.curSlot = 0;
      this.stageSlot = 1;
      this.hasFrame = false;
      this.hasPair = false;
      this.videoW = 0;
      this.videoH = 0;
      this.pyramidW = 0;
      this.pyramidH = 0;
      this.targets = null;
      this.cfg = null;
      this.active = false;
      this.failed = false;
      this.failReason = '';
      this.renderDirty = true;

      // Robust VSync-locked PLL genlock pacing state
      this.rafId = 0;
      this.rvfcId = 0;
      this.rvfcSupported = false;
      this.lastMediaTime = -1;
      this.dtSamples = [];
      this.srcFrameDtMs = 1000 / 30;
      this.expectedArrivalMs = -1;
      this.nextTargetDrawMs = 0;
      this.srcFps = 0;
      this.outFps = 0;
      this.outFrameCounter = 0;
      this.outFpsWindowStart = 0;
      this.lastStatsEmitMs = 0;
      this.lastDrawnVideoTime = -1;
      this.manualAlpha = null;
      this.cachedFit = 'contain';
      this.cutPixel = new Uint8Array(4);

      this.resizeObs = null;
      this.boundSeek = () => this.resetPair();
      this.boundContextLost = (e) => {
        e.preventDefault();
        this.active = false;
        this.hideCanvas();
      };
      this.boundContextRestored = () => {
        if (this.video && this.cfg && this.shouldRun(this.cfg)) {
          this.initGL();
          this.syncLayout();
          this.startLoops();
        }
      };
      this.boundVisibility = () => {
        if (!document.hidden && this.active && this.video && !this.rafId) {
          this.nextTargetDrawMs = performance.now();
          this.scheduleRaf();
        }
      };
      document.addEventListener('visibilitychange', this.boundVisibility);
    }

    shouldRun(cfg) {
      if (!cfg || cfg.enabled === false) return false;
      return (cfg.flowMode || 'film') !== 'off';
    }

    isActive() {
      return this.active && !this.failed;
    }

    getStatus() {
      return {
        active: this.isActive(),
        failed: this.failed,
        reason: this.failReason,
        srcFps: this.srcFps,
        outFps: this.outFps,
        mode: (this.cfg && this.cfg.flowMode) || 'off',
        targetFps: (this.cfg && Number(this.cfg.targetFps)) || 0
      };
    }

    desiredPyramidBase() {
      return this.cfg && this.cfg.flowMode === 'ultra' ? 256 : 192;
    }

    updateConfig(cfg, video) {
      this.cfg = { ...cfg };
      if (!this.shouldRun(this.cfg)) {
        this.stop();
        return false;
      }
      if (!video) return false;

      if (this.video !== video) {
        this.detachVideo();
        this.attachVideo(video);
      }
      if (this.failed) return false;

      if (!this.gl) {
        try {
          this.initGL();
        } catch (err) {
          this.fail('WebGL2 unavailable');
          return false;
        }
      }

      if (this.targets && this.pyramidW && video.videoWidth > 0) {
        const expected = evenDim(Math.min(this.desiredPyramidBase(), video.videoWidth), 64);
        if (Math.abs(expected - this.pyramidW) > 16) {
          this.rebuildTargets(video.videoWidth, video.videoHeight);
          this.resetPair();
        }
      }

      this.active = true;
      this.renderDirty = true;
      this.nextTargetDrawMs = 0;
      this.syncLayout();
      if (this.canvas) this.canvas.style.display = 'block';
      this.startLoops();
      return true;
    }

    fail(reason) {
      this.failed = true;
      this.failReason = reason || 'Fallback';
      this.stop();
      if (this.onStats) this.onStats(this.getStatus());
    }

    stop() {
      this.active = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      if (this.rvfcId && this.video && typeof this.video.cancelVideoFrameCallback === 'function') {
        try { this.video.cancelVideoFrameCallback(this.rvfcId); } catch (_) {}
      }
      this.rvfcId = 0;
      this.hideCanvas();
      this.outFps = 0;
      if (this.onStats) this.onStats(this.getStatus());
    }

    hideCanvas() {
      if (this.canvas) this.canvas.style.display = 'none';
    }

    attachVideo(video) {
      this.video = video;
      this.failed = false;
      this.failReason = '';
      this.cachedFit = getComputedStyle(video).objectFit || 'contain';
      this.resetPair();
      this.ensureCanvas(video);
      video.addEventListener('seeking', this.boundSeek);
      video.addEventListener('seeked', this.boundSeek);
      video.addEventListener('loadedmetadata', this.boundSeek);

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObs = new ResizeObserver(() => this.syncLayout());
        this.resizeObs.observe(video);
        if (video.parentElement) this.resizeObs.observe(video.parentElement);
      }
    }

    detachVideo() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      if (this.rvfcId && this.video && typeof this.video.cancelVideoFrameCallback === 'function') {
        try { this.video.cancelVideoFrameCallback(this.rvfcId); } catch (_) {}
      }
      this.rvfcId = 0;
      if (this.video) {
        this.video.removeEventListener('seeking', this.boundSeek);
        this.video.removeEventListener('seeked', this.boundSeek);
        this.video.removeEventListener('loadedmetadata', this.boundSeek);
      }
      if (this.resizeObs) {
        this.resizeObs.disconnect();
        this.resizeObs = null;
      }
      this.video = null;
      this.resetPair();
    }

    resetPair() {
      this.hasFrame = false;
      this.hasPair = false;
      this.prevSlot = 0;
      this.curSlot = 0;
      this.stageSlot = 1;
      this.lastMediaTime = -1;
      this.lastUniqueMediaTime = -1;
      this.dtSamples = [];
      this.expectedArrivalMs = -1;
      this.lastDrawnVideoTime = -1;
      this.renderDirty = true;
    }

    ensureCanvas(video) {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'velflow-flow-canvas';
        this.canvas.className = 'velflow-flow-canvas';
        this.canvas.setAttribute('aria-hidden', 'true');
        this.canvas.addEventListener('webglcontextlost', this.boundContextLost);
        this.canvas.addEventListener('webglcontextrestored', this.boundContextRestored);
      }
      const parent = video.parentElement;
      if (parent && this.canvas.parentElement !== parent) {
        video.insertAdjacentElement('afterend', this.canvas);
      }
      this.syncLayout();
    }

    syncLayout() {
      if (!this.video || !this.canvas) return;
      const v = this.video;
      const vw = v.offsetWidth || v.clientWidth || 0;
      const vh = v.offsetHeight || v.clientHeight || 0;
      if (vw < 2 || vh < 2) return;

      const parent = v.parentElement;
      if (parent && this.canvas.parentElement !== parent) {
        v.insertAdjacentElement('afterend', this.canvas);
      }

      const natW = v.videoWidth || vw;
      const natH = v.videoHeight || vh;
      let drawW = vw;
      let drawH = vh;
      let offsetLeft = v.offsetLeft;
      let offsetTop = v.offsetTop;

      if (natW > 0 && natH > 0) {
        const vidAspect = natW / natH;
        const boxAspect = vw / vh;
        if (this.cachedFit === 'contain') {
          if (boxAspect > vidAspect) {
            drawH = vh;
            drawW = vh * vidAspect;
            offsetLeft += (vw - drawW) * 0.5;
          } else {
            drawW = vw;
            drawH = vw / vidAspect;
            offsetTop += (vh - drawH) * 0.5;
          }
        }
      }

      this.canvas.style.position = 'absolute';
      this.canvas.style.left = `${offsetLeft}px`;
      this.canvas.style.top = `${offsetTop}px`;
      this.canvas.style.width = `${drawW}px`;
      this.canvas.style.height = `${drawH}px`;
      this.canvas.style.pointerEvents = 'none';

      // Match actual rendered box cleanly (capped at 1920px wide for rock-solid 120–144 Hz!)
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const capW = this.cfg && this.cfg.flowMode === 'ultra' ? 2560 : 1920;
      const targetW = Math.max(2, Math.round(Math.min(drawW * dpr, natW || drawW * dpr, capW)));
      const targetH = Math.max(2, Math.round(targetW * (drawH / drawW)));

      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
        this.renderDirty = true;
      }
    }

    initGL() {
      if (!this.canvas) return;
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
        desynchronized: true
      });
      if (!gl) throw new Error('WebGL2 context unavailable');
      this.gl = gl;

      const hasFloatFbo = Boolean(
        gl.getExtension('EXT_color_buffer_float') ||
        gl.getExtension('EXT_color_buffer_half_float')
      );
      let usePacked = true;
      if (hasFloatFbo) {
        const probe = createTarget(gl, 4, 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
        if (probe) {
          usePacked = false;
          deleteTarget(gl, probe);
        }
      }
      this.packedFlow = usePacked;

      const lumaProg = linkProgram(gl, VERT_SRC, LUMA_FRAG);
      const downProg = linkProgram(gl, VERT_SRC, DOWN_FRAG);
      const cutProg = linkProgram(gl, VERT_SRC, CUT_FRAG);
      const searchProg = linkProgram(gl, VERT_SRC, makeSearchFrag(usePacked));
      const medianProg = linkProgram(gl, VERT_SRC, makeMedianFrag(usePacked));
      const projectProg = linkProgram(gl, VERT_SRC, makeProjectFrag(usePacked));
      const bilateralProg = linkProgram(gl, VERT_SRC, makeBilateralFrag(usePacked));
      const warpProg = linkProgram(gl, VERT_SRC, makeWarpFrag(usePacked));

      const uniforms = (prog, names) => {
        const m = {};
        for (const n of names) m[n] = gl.getUniformLocation(prog, n);
        return m;
      };

      this.programs = {
        luma: { p: lumaProg, u: uniforms(lumaProg, ['uTex', 'uTexel']) },
        down: { p: downProg, u: uniforms(downProg, ['uSrc', 'uSrcTexel']) },
        cut: { p: cutProg, u: uniforms(cutProg, ['uPrevL2', 'uCurL2', 'uDrawn']) },
        search: {
          p: searchProg,
          u: uniforms(searchProg, [
            'uTexA', 'uTexB', 'uParent', 'uTexel', 'uParentTexel',
            'uCoarsest', 'uRadius', 'uLambda', 'uFineStep', 'uMaxFlowUv'
          ])
        },
        median: {
          p: medianProg,
          u: uniforms(medianProg, ['uSrc', 'uTexel', 'uMaxFlowUv'])
        },
        project: {
          p: projectProg,
          u: uniforms(projectProg, ['uPrevL0', 'uCurL0', 'uFwd', 'uBwd', 'uTexel', 'uMaxFlowUv', 'uDrawn'])
        },
        bilateral: {
          p: bilateralProg,
          u: uniforms(bilateralProg, ['uFlow', 'uGuidePrev', 'uGuideCur', 'uTexel', 'uMaxFlowUv'])
        },
        warp: {
          p: warpProg,
          u: uniforms(warpProg, [
            'uPrev', 'uCur', 'uProj', 'uCut',
            'uVideoTexel', 'uFlowTexel', 'uAlpha', 'uStrength', 'uMaxFlowUv',
            'uFlowEnabled', 'uDrawn', 'uCatmullRom', 'uCompareSplit',
            'uGradeEnabled', 'uHdrLook', 'uExposure', 'uContrast',
            'uSaturation', 'uShadows', 'uSharpness'
          ])
        }
      };

      this.vao = gl.createVertexArray();
      this.videoTex[0] = createVideoTex(gl);
      this.videoTex[1] = createVideoTex(gl);
      this.videoTex[2] = createVideoTex(gl);
      this.dummyTex = createVideoTex(gl);

      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
    }

    destroyTargets() {
      const gl = this.gl;
      if (!gl || !this.targets) return;
      for (const slot of this.targets.pyr) slot.forEach((t) => deleteTarget(gl, t));
      this.targets.fwd.forEach((t) => deleteTarget(gl, t));
      this.targets.fwdMed.forEach((t) => deleteTarget(gl, t));
      this.targets.bwd.forEach((t) => deleteTarget(gl, t));
      this.targets.bwdMed.forEach((t) => deleteTarget(gl, t));
      deleteTarget(gl, this.targets.proj);
      deleteTarget(gl, this.targets.projSmooth);
      deleteTarget(gl, this.targets.cut);
      this.targets = null;
    }

    rebuildTargets(natW, natH) {
      const gl = this.gl;
      if (!gl) return;
      this.destroyTargets();

      const scale = Math.min(1, this.desiredPyramidBase() / Math.max(natW, natH));
      const w0 = evenDim(natW * scale, 64);
      const h0 = evenDim(natH * scale, 36);
      const w1 = evenDim(w0 / 2, 32);
      const h1 = evenDim(h0 / 2, 18);
      const w2 = evenDim(w1 / 2, 16);
      const h2 = evenDim(h1 / 2, 10);

      const flowIF = this.packedFlow ? gl.RGBA8 : gl.RGBA16F;
      const flowType = this.packedFlow ? gl.UNSIGNED_BYTE : gl.HALF_FLOAT;

      const makePyr = () => [
        createTarget(gl, w0, h0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR),
        createTarget(gl, w1, h1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR),
        createTarget(gl, w2, h2, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)
      ];
      const makeFlowSet = () => [
        createTarget(gl, w0, h0, flowIF, gl.RGBA, flowType, gl.LINEAR),
        createTarget(gl, w1, h1, flowIF, gl.RGBA, flowType, gl.LINEAR),
        createTarget(gl, w2, h2, flowIF, gl.RGBA, flowType, gl.LINEAR)
      ];

      this.targets = {
        pyr: [makePyr(), makePyr(), makePyr()],
        fwd: makeFlowSet(),
        fwdMed: makeFlowSet(),
        bwd: makeFlowSet(),
        bwdMed: makeFlowSet(),
        proj: createTarget(gl, w0, h0, flowIF, gl.RGBA, flowType, gl.LINEAR),
        projSmooth: createTarget(gl, w0, h0, flowIF, gl.RGBA, flowType, gl.LINEAR),
        cut: createTarget(gl, 1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST)
      };

      this.videoW = natW;
      this.videoH = natH;
      this.pyramidW = w0;
      this.pyramidH = h0;
    }

    drawFullscreen() {
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    buildPyramid(slot) {
      const gl = this.gl;
      const pyr = this.targets.pyr[slot];
      const srcTex = this.videoTex[slot];

      gl.bindFramebuffer(gl.FRAMEBUFFER, pyr[0].fbo);
      gl.viewport(0, 0, pyr[0].width, pyr[0].height);
      gl.useProgram(this.programs.luma.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this.programs.luma.u.uTex, 0);
      gl.uniform2f(this.programs.luma.u.uTexel, 1 / this.videoW, 1 / this.videoH);
      this.drawFullscreen();

      gl.useProgram(this.programs.down.p);
      for (let i = 1; i < 3; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pyr[i].fbo);
        gl.viewport(0, 0, pyr[i].width, pyr[i].height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, pyr[i - 1].tex);
        gl.uniform1i(this.programs.down.u.uSrc, 0);
        gl.uniform2f(this.programs.down.u.uSrcTexel, 1 / pyr[i - 1].width, 1 / pyr[i - 1].height);
        this.drawFullscreen();
      }
    }

    runCutDetect(prevSlot, curSlot) {
      const gl = this.gl;
      const cp = this.programs.cut;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.cut.fbo);
      gl.viewport(0, 0, 1, 1);
      gl.useProgram(cp.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.pyr[prevSlot][2].tex);
      gl.uniform1i(cp.u.uPrevL2, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.pyr[curSlot][2].tex);
      gl.uniform1i(cp.u.uCurL2, 1);
      gl.uniform1i(cp.u.uDrawn, this.cfg && this.cfg.flowMode === 'anime' ? 1 : 0);
      this.drawFullscreen();
    }

    runMedian(srcTarget, dstTarget) {
      const gl = this.gl;
      const mp = this.programs.median;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fbo);
      gl.viewport(0, 0, dstTarget.width, dstTarget.height);
      gl.useProgram(mp.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTarget.tex);
      gl.uniform1i(mp.u.uSrc, 0);
      gl.uniform2f(mp.u.uTexel, 1 / srcTarget.width, 1 / srcTarget.height);
      gl.uniform1f(mp.u.uMaxFlowUv, MAX_FLOW_UV);
      this.drawFullscreen();
    }

    runFlowDirection(pyrA, pyrB, flowOut, medOut) {
      const gl = this.gl;
      const sp = this.programs.search;
      const isAnime = this.cfg && this.cfg.flowMode === 'anime';
      const isUltra = this.cfg && this.cfg.flowMode === 'ultra';
      const lambdaBase = isAnime ? 0.0055 : 0.004;

      for (let lvl = 2; lvl >= 0; lvl--) {
        const dst = flowOut[lvl];
        const texA = pyrA[lvl];
        const texB = pyrB[lvl];
        const hasParent = lvl < 2;
        const parentTex = hasParent ? medOut[lvl + 1].tex : this.dummyTex;
        const parentW = hasParent ? medOut[lvl + 1].width : 1;
        const parentH = hasParent ? medOut[lvl + 1].height : 1;

        gl.useProgram(sp.p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.width, dst.height);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texA.tex);
        gl.uniform1i(sp.u.uTexA, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texB.tex);
        gl.uniform1i(sp.u.uTexB, 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, parentTex);
        gl.uniform1i(sp.u.uParent, 2);

        gl.uniform2f(sp.u.uTexel, 1 / texA.width, 1 / texA.height);
        gl.uniform2f(sp.u.uParentTexel, 1 / parentW, 1 / parentH);
        gl.uniform1i(sp.u.uCoarsest, hasParent ? 0 : 1);
        gl.uniform1i(sp.u.uRadius, isUltra ? 4 : 4);
        gl.uniform1f(sp.u.uLambda, hasParent ? lambdaBase : lambdaBase * 1.6);
        gl.uniform1f(sp.u.uFineStep, lvl === 0 ? (isUltra ? 0.125 : 0.25) : 0.5);
        gl.uniform1f(sp.u.uMaxFlowUv, MAX_FLOW_UV);

        this.drawFullscreen();
        this.runMedian(dst, medOut[lvl]);
      }
    }

    computeFlowPair(prevSlot, curSlot, skipCut) {
      const gl = this.gl;
      const pyrPrev = this.targets.pyr[prevSlot];
      const pyrCur = this.targets.pyr[curSlot];

      // 0. 1x1 GPU scene-cut pass (runs ONCE instead of 2.3M times!)
      if (!skipCut) this.runCutDetect(prevSlot, curSlot);

      // 1. Hierarchical fwd & bwd search with per-level 3x3 vector median
      this.runFlowDirection(pyrPrev, pyrCur, this.targets.fwd, this.targets.fwdMed);
      this.runFlowDirection(pyrCur, pyrPrev, this.targets.bwd, this.targets.bwdMed);

      // 2. Symmetric midpoint flow projection + RGB occlusion mask
      const pp = this.programs.project;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.proj.fbo);
      gl.viewport(0, 0, this.pyramidW, this.pyramidH);
      gl.useProgram(pp.p);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pyrPrev[0].tex);
      gl.uniform1i(pp.u.uPrevL0, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, pyrCur[0].tex);
      gl.uniform1i(pp.u.uCurL0, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.fwdMed[0].tex);
      gl.uniform1i(pp.u.uFwd, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.bwdMed[0].tex);
      gl.uniform1i(pp.u.uBwd, 3);

      gl.uniform2f(pp.u.uTexel, 1 / this.pyramidW, 1 / this.pyramidH);
      gl.uniform1f(pp.u.uMaxFlowUv, MAX_FLOW_UV);
      gl.uniform1i(pp.u.uDrawn, this.cfg && this.cfg.flowMode === 'anime' ? 1 : 0);
      this.drawFullscreen();

      // 3. Compact 3x3 edge-preserving joint bilateral polish
      const bp = this.programs.bilateral;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.projSmooth.fbo);
      gl.viewport(0, 0, this.pyramidW, this.pyramidH);
      gl.useProgram(bp.p);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.proj.tex);
      gl.uniform1i(bp.u.uFlow, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, pyrPrev[0].tex);
      gl.uniform1i(bp.u.uGuidePrev, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, pyrCur[0].tex);
      gl.uniform1i(bp.u.uGuideCur, 2);

      gl.uniform2f(bp.u.uTexel, 1 / this.pyramidW, 1 / this.pyramidH);
      gl.uniform1f(bp.u.uMaxFlowUv, MAX_FLOW_UV);
      this.drawFullscreen();
    }

    recordFrameInterval(dtMediaMs) {
      if (dtMediaMs < 6 || dtMediaMs > 160) return;
      this.dtSamples.push(dtMediaMs);
      if (this.dtSamples.length > 9) this.dtSamples.shift();

      const sorted = this.dtSamples.slice().sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const locked = snapToStdFrameDt(med);
      this.srcFrameDtMs = this.srcFrameDtMs * 0.6 + locked * 0.4;
      this.srcFps = 1000 / this.srcFrameDtMs;
    }

    pickFreeSlot() {
      for (let i = 0; i < 3; i++) {
        if (i !== this.prevSlot && i !== this.curSlot) return i;
      }
      return 2;
    }

    captureVideoFrame(nowMs, mediaTime) {
      const gl = this.gl;
      const v = this.video;
      if (!gl || !v || v.readyState < 2 || v.videoWidth < 2 || v.videoHeight < 2) {
        return false;
      }

      if (v.videoWidth !== this.videoW || v.videoHeight !== this.videoH || !this.targets) {
        this.rebuildTargets(v.videoWidth, v.videoHeight);
        this.syncLayout();
      }

      // Deduplicate repeated callbacks for the exact same decoded mediaTime
      if (this.hasFrame && this.lastMediaTime >= 0) {
        const dMedia = mediaTime - this.lastMediaTime;
        if (dMedia >= 0 && dMedia < 0.002) {
          return false;
        }
        if (dMedia < -0.01 || dMedia > 0.35) {
          this.resetPair();
        }
      }

      const stageSlot = this.hasFrame ? this.pickFreeSlot() : 0;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex[stageSlot]);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      } catch (err) {
        if (err && err.name === 'SecurityError') {
          this.fail('CORS video fallback');
        } else {
          this.fail('WebGL upload error');
        }
        return false;
      }
      gl.bindTexture(gl.TEXTURE_2D, null);

      this.buildPyramid(stageSlot);

      let isCutFrame = false;
      if (this.hasFrame && this.lastUniqueMediaTime >= 0) {
        const dUnique = mediaTime - this.lastUniqueMediaTime;
        this.runCutDetect(this.curSlot, stageSlot);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.cutPixel);
        isCutFrame = this.cutPixel[0] > 127;
        const meanDiff = this.cutPixel[1] / 255;

        // Held/duplicate anime drawing guard: keep prevSlot/curSlot untouched so motion
        // never freezes on anime-on-2s/3s!
        const isHeld = !isCutFrame && meanDiff < 0.0045 && dUnique > 0 && dUnique < 0.16;
        if (isHeld) {
          this.lastMediaTime = mediaTime;
          return false;
        }
        if (dUnique > 0 && dUnique <= 0.35) {
          this.recordFrameInterval(dUnique * 1000);
        }
      }

      // Advance 3-slot ring safely: prevSlot gets old curSlot, curSlot gets new stageSlot
      this.prevSlot = this.hasFrame ? this.curSlot : stageSlot;
      this.curSlot = stageSlot;
      this.lastMediaTime = mediaTime;
      this.lastUniqueMediaTime = mediaTime;

      // Broadcast-grade PLL genlock anchored to VSync expectedDisplayTime
      const speed = Math.max(0.25, Math.min(4, v.playbackRate || 1));
      const expectedDtMs = Math.max(6, this.srcFrameDtMs / speed);
      if (this.expectedArrivalMs < 0) {
        this.expectedArrivalMs = nowMs;
      } else {
        const predicted = this.expectedArrivalMs + expectedDtMs;
        if (Math.abs(nowMs - predicted) < expectedDtMs * 0.65) {
          this.expectedArrivalMs = predicted * 0.85 + nowMs * 0.15;
        } else {
          this.expectedArrivalMs = nowMs;
        }
      }

      if (this.hasFrame) {
        this.hasPair = true;
        // Skip all 14 heavy optical flow passes on hard scene cuts (uCut.r is already 1.0!)
        if (!isCutFrame) {
          this.computeFlowPair(this.prevSlot, this.curSlot, true);
        }
      } else {
        this.hasFrame = true;
      }
      this.renderDirty = true;
      return true;
    }

    renderFrame(nowMs) {
      const gl = this.gl;
      const v = this.video;
      if (!gl || !v || !this.targets || !this.hasFrame) return;

      const prevSlot = this.hasPair ? this.prevSlot : this.curSlot;
      const curSlot = this.curSlot;

      let alpha = 1.0;
      let flowEnabled = 0;

      if (this.manualAlpha !== null && this.hasPair) {
        alpha = Math.max(0, Math.min(1, this.manualAlpha));
        flowEnabled = 1;
      } else if (this.hasPair && !v.paused && !v.ended) {
        const speed = Math.max(0.25, Math.min(4, v.playbackRate || 1));
        const expectedDtMs = Math.max(6, this.srcFrameDtMs / speed);
        const rawAlpha = (nowMs - this.expectedArrivalMs) / expectedDtMs;
        alpha = rawAlpha < 0 ? 0 : rawAlpha > 1 ? 1 : rawAlpha;
        flowEnabled = 1;
      }

      const wp = this.programs.warp;
      const cfg = this.cfg || {};
      const gradeOn = cfg.enabled !== false ? 1 : 0;
      const strength = Math.max(0, Math.min(1, Number(cfg.flowStrength ?? 1.0)));

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(wp.p);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex[prevSlot]);
      gl.uniform1i(wp.u.uPrev, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex[curSlot]);
      gl.uniform1i(wp.u.uCur, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.projSmooth.tex);
      gl.uniform1i(wp.u.uProj, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.cut.tex);
      gl.uniform1i(wp.u.uCut, 3);

      gl.uniform2f(wp.u.uVideoTexel, 1 / this.videoW, 1 / this.videoH);
      gl.uniform2f(wp.u.uFlowTexel, 1 / this.pyramidW, 1 / this.pyramidH);
      gl.uniform1f(wp.u.uAlpha, alpha);
      gl.uniform1f(wp.u.uStrength, strength);
      gl.uniform1f(wp.u.uMaxFlowUv, MAX_FLOW_UV);
      gl.uniform1i(wp.u.uFlowEnabled, flowEnabled);
      gl.uniform1i(wp.u.uDrawn, cfg.flowMode === 'anime' ? 1 : 0);
      gl.uniform1i(wp.u.uCatmullRom, cfg.catmullRom !== false ? 1 : 0);
      gl.uniform1i(wp.u.uCompareSplit, cfg.compareSplit ? 1 : 0);

      gl.uniform1i(wp.u.uGradeEnabled, gradeOn);
      gl.uniform1f(wp.u.uHdrLook, Number(cfg.hdrLook) || 0);
      gl.uniform1f(wp.u.uExposure, Number(cfg.exposure) || 1);
      gl.uniform1f(wp.u.uContrast, Number(cfg.contrast) || 1);
      gl.uniform1f(wp.u.uSaturation, Number(cfg.saturation) || 1);
      gl.uniform1f(wp.u.uShadows, Number(cfg.shadows) || 0);
      gl.uniform1f(wp.u.uSharpness, Number(cfg.sharpness) || 0);

      this.drawFullscreen();

      this.outFrameCounter++;
      if (!this.outFpsWindowStart) this.outFpsWindowStart = nowMs;
      const win = nowMs - this.outFpsWindowStart;
      if (win >= 500) {
        this.outFps = (this.outFrameCounter * 1000) / win;
        this.outFrameCounter = 0;
        this.outFpsWindowStart = nowMs;
      }

      if (this.onStats && nowMs - this.lastStatsEmitMs >= 600) {
        this.lastStatsEmitMs = nowMs;
        this.onStats(this.getStatus());
      }
    }

    startLoops() {
      if (!this.video || !this.active) return;
      this.rvfcSupported = typeof this.video.requestVideoFrameCallback === 'function';
      if (this.rvfcSupported && !this.rvfcId) {
        this.scheduleRvfc();
      }
      if (!this.rafId) {
        this.nextTargetDrawMs = performance.now();
        this.scheduleRaf();
      }
    }

    scheduleRvfc() {
      if (!this.video || !this.active || !this.rvfcSupported) return;
      this.rvfcId = this.video.requestVideoFrameCallback((now, metadata) => {
        this.rvfcId = 0;
        if (!this.active || this.failed) return;
        const mediaTime =
          metadata && Number.isFinite(metadata.mediaTime)
            ? metadata.mediaTime
            : this.video.currentTime;
        // Prefer exact VSync presentation timestamp over callback execution time
        const displayTs =
          metadata && Number.isFinite(metadata.expectedDisplayTime) && metadata.expectedDisplayTime > 0
            ? metadata.expectedDisplayTime
            : now;
        this.captureVideoFrame(displayTs, mediaTime);
        this.scheduleRvfc();
      });
    }

    scheduleRaf() {
      if (!this.active || this.failed) return;
      this.rafId = requestAnimationFrame((nowMs) => {
        this.rafId = 0;
        if (!this.active || this.failed || !this.video) return;

        if (!this.rvfcSupported) {
          const mt = this.video.currentTime;
          if (mt !== this.lastDrawnVideoTime && this.video.readyState >= 2) {
            this.lastDrawnVideoTime = mt;
            this.captureVideoFrame(nowMs, mt);
          }
        } else if (!this.hasFrame && this.video.readyState >= 2) {
          this.captureVideoFrame(nowMs, this.video.currentTime);
        }

        const targetFps = (this.cfg && Number(this.cfg.targetFps)) || 0;
        const isPaused = this.video.paused || this.video.ended;
        let shouldDraw = !isPaused || this.renderDirty;

        // Deadline-based pacer (zero alternating pulldown jitter when targetFps > 0!)
        // When targetFps == 0 (Auto), draw 1:1 on EVERY native VSync (60/120/144/240Hz).
        if (shouldDraw && !isPaused && targetFps > 0) {
          const targetInterval = 1000 / targetFps;
          if (!this.nextTargetDrawMs || nowMs - this.nextTargetDrawMs > targetInterval * 2) {
            this.nextTargetDrawMs = nowMs;
          }
          if (nowMs + 2.0 < this.nextTargetDrawMs) {
            shouldDraw = false;
          } else {
            this.nextTargetDrawMs += targetInterval;
          }
        }

        if (shouldDraw && !document.hidden) {
          this.renderFrame(nowMs);
          this.renderDirty = false;
        }

        this.scheduleRaf();
      });
    }
  }

  let singleton = null;
  window.__velflowOptical = {
    getInstance(onStats) {
      if (!singleton) {
        singleton = new VelFlowOpticalEngine(onStats);
      } else if (onStats) {
        singleton.onStats = onStats;
      }
      return singleton;
    }
  };
})();

// VelFlow YouTube integration: WebGL2 Optical Flow engine hook, player bar controls,
// unified tabbed Flow + Filters panel inside the YouTube button itself,
// instant responsive event isolation, 1-click "Open in VLC", and Alt+V / Alt+F hotkeys.

(() => {
  const api = window.__velflowGmApi;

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
    vlcMode: 'motion'
  };

  const FILTER_SLIDERS = ['hdrLook', 'exposure', 'contrast', 'saturation', 'shadows', 'sharpness'];
  const FPS_CYCLE = [0, 60, 90, 120, 144];
  const BLOCKED_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu'];

  let currentCfg = { ...DEFAULTS };
  let toastTimer = null;
  let storageTimer = null;
  let pendingStoragePatch = {};
  let panelOpen = false;
  let activeTab = 'flow'; // 'flow' | 'filters'
  let lastStats = { active: false, failed: false, reason: '', srcFps: 0, outFps: 0 };
  let lastObsCheck = 0;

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
    }, 1800);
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

    // Master power pill
    const powerBtn = panel.querySelector('#vf-power');
    if (powerBtn) {
      const on = Boolean(currentCfg.enabled);
      powerBtn.classList.toggle('active', on);
      powerBtn.textContent = on ? 'ON' : 'OFF';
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
    const toggleBtn = document.getElementById('velflow-toggle-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('velflow-active', Boolean(currentCfg.enabled));
      toggleBtn.setAttribute(
        'title',
        currentCfg.enabled
          ? `VelFlow ON (${formatPreset(currentCfg.preset)} + ${formatFlowMode(currentCfg.flowMode)}) — Click: toggle | Right-click: Filters | Alt+V`
          : 'VelFlow OFF — Click or Alt+V to enable | Right-click: Filters'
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
        `VelFlow Flow & Filters (${formatFlowMode(currentCfg.flowMode)} · ${formatFpsLabel(currentCfg.targetFps)}) — Click: open panel | Right-click: cycle FPS | Alt+F`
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

    player.appendChild(panel);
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

  function injectControls() {
    const controls = document.querySelector('.ytp-right-controls');
    if (!controls) return;

    if (!document.getElementById('velflow-toggle-btn')) {
      const btn = document.createElement('button');
      btn.id = 'velflow-toggle-btn';
      btn.type = 'button';
      btn.className = 'ytp-button velflow-ytp-btn';
      btn.innerHTML = VEL_SVG;
      isolateEvents(btn, false);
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
      // Right-click Vel icon opens panel directly on HDR Filters tab
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPanel('filters');
      });
      controls.insertBefore(btn, controls.firstChild);
    }

    if (!document.getElementById('velflow-fps-btn')) {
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
      isolateEvents(vlcBtn, false);
      vlcBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        launchInVlc();
      });
      const anchor = document.getElementById('velflow-fps-btn') || document.getElementById('velflow-toggle-btn');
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

  // Close panel reliably when pressing outside it (pointerdown avoids fighting button click events)
  document.addEventListener('pointerdown', (e) => {
    if (!panelOpen) return;
    const panel = document.getElementById('velflow-frame-panel');
    const fpsBtn = document.getElementById('velflow-fps-btn');
    const toggleBtn = document.getElementById('velflow-toggle-btn');
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const inside = (el) => el && (el.contains(e.target) || path.includes(el));
    if (inside(panel) || inside(fpsBtn) || inside(toggleBtn)) return;
    panelOpen = false;
    syncButtons();
  }, true);

  // Load initial settings
  api.storage.local.get(Object.keys(DEFAULTS), (stored) => {
    currentCfg = { ...DEFAULTS, ...stored };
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

  // Throttled observer keeps YouTube main thread super responsive (zero click lag!)
  const observer = new MutationObserver(() => {
    const now = performance.now();
    if (now - lastObsCheck < 180) return;
    lastObsCheck = now;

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
