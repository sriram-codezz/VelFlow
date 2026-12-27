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
    const targetVideo = opts && opts.video ? opts.video : null;
    if (!cfg.enabled || skip) {
      videos.forEach((v) => {
        if (v.dataset.velflowApplied) {
          v.style.filter = '';
          delete v.dataset.velflowApplied;
        }
      });
      return;
    }

    if (opts && Object.prototype.hasOwnProperty.call(opts, 'video') && !targetVideo) {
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
      if (targetVideo && v !== targetVideo) {
        if (v.dataset.velflowApplied) {
          v.style.filter = '';
          delete v.dataset.velflowApplied;
        }
        return;
      }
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
