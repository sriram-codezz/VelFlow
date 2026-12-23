// VelFlow Real-Time WebGL2 Optical Flow & Frame Interpolation Engine for YouTube.
// Ports VelFlow's hierarchical block-matching, 3x3 vector median, occlusion-aware
// bidirectional warp, Catmull-Rom crisp sampling, and HDR Glow / Vel Sharpness
// tone pipeline into a zero-dependency WebGL2 fragment shader graph.
//
// SPDX-License-Identifier: LGPL-2.1-or-later

(() => {
  'use strict';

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

  // Pass 0: RGB video -> perceptual luma at L0 analysis resolution (box-filtered)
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
    vec2 o = uTexel * 0.5;
    float y = 0.25 * (
      luma(texture(uTex, vUv + vec2(-o.x, -o.y)).rgb) +
      luma(texture(uTex, vUv + vec2( o.x, -o.y)).rgb) +
      luma(texture(uTex, vUv + vec2(-o.x,  o.y)).rgb) +
      luma(texture(uTex, vUv + vec2( o.x,  o.y)).rgb)
    );
    outColor = vec4(y, y, y, 1.0);
  }`;

  // Pass 1: Pyramid downsample (4-tap bilinear box)
  const DOWN_FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D uSrc;
  uniform vec2 uSrcTexel;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    vec2 o = uSrcTexel * 0.5;
    float y = 0.25 * (
      texture(uSrc, vUv + vec2(-o.x, -o.y)).r +
      texture(uSrc, vUv + vec2( o.x, -o.y)).r +
      texture(uSrc, vUv + vec2(-o.x,  o.y)).r +
      texture(uSrc, vUv + vec2( o.x,  o.y)).r
    );
    outColor = vec4(y, y, y, 1.0);
  }`;

  // Pass 2: Hierarchical block-matching optical flow (ported from vlc-plugin/shaders/search.comp)
  // Output: xy = flow vector in normalized UV units (A -> B), z = patch match error (SAD), w = 1.0
  function makeSearchFrag(packedFlow) {
    const encodeFlow = packedFlow
      ? `vec2 encFlow(vec2 uvV) { return clamp(uvV / uMaxFlowUv, -1.0, 1.0) * 0.5 + 0.5; }`
      : `vec2 encFlow(vec2 uvV) { return uvV; }`;
    const decodeParent = packedFlow
      ? `vec2 decParent(vec2 uv) { return (texture(uParent, clamp(uv, 0.0, 1.0)).xy * 2.0 - 1.0) * uMaxFlowUv; }`
      : `vec2 decParent(vec2 uv) { return texture(uParent, clamp(uv, 0.0, 1.0)).xy; }`;

    return `#version 300 es
    precision highp float;
    uniform sampler2D uTexA;
    uniform sampler2D uTexB;
    uniform sampler2D uParent;
    uniform vec2 uTexel;        // 1.0 / level size in pixels
    uniform vec2 uParentTexel;  // 1.0 / parent size in pixels
    uniform int uCoarsest;
    uniform int uRadius;
    uniform float uLambda;
    uniform float uFineStep;    // finest refinement step (e.g. 0.5 or 0.125)
    uniform float uMaxFlowUv;
    in vec2 vUv;
    out vec4 outColor;

    ${encodeFlow}
    ${decodeParent}

    // 9-tap (3x3) or 12-tap patch around pixel — compact and fast for real-time WebGL2
    const vec2 TAPS[9] = vec2[9](
      vec2(-2.0, -2.0), vec2(0.0, -2.0), vec2(2.0, -2.0),
      vec2(-2.0,  0.0), vec2(0.0,  0.0), vec2(2.0,  0.0),
      vec2(-2.0,  2.0), vec2(0.0,  2.0), vec2(2.0,  2.0)
    );
    const float WEIGHTS[9] = float[9](
      0.08, 0.12, 0.08,
      0.12, 0.20, 0.12,
      0.08, 0.12, 0.08
    );

    float refSamples[9];
    vec2 gPred;

    float patchCost(vec2 vPx) {
      vec2 vUvDelta = vPx * uTexel;
      float s = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 uvB = clamp(vUv + TAPS[i] * uTexel + vUvDelta, vec2(0.0), vec2(1.0));
        s += WEIGHTS[i] * abs(refSamples[i] - texture(uTexB, uvB).r);
      }
      return s + uLambda * min(length(vPx - gPred), 8.0);
    }

    void main() {
      for (int i = 0; i < 9; i++) {
        refSamples[i] = texture(uTexA, clamp(vUv + TAPS[i] * uTexel, vec2(0.0), vec2(1.0))).r;
      }

      vec2 best = vec2(0.0);
      float low = 1e9;

      if (uCoarsest != 0) {
        gPred = vec2(0.0);
        low = patchCost(best);
        for (int y = -5; y <= 5; y++) {
          if (abs(y) > uRadius) continue;
          for (int x = -5; x <= 5; x++) {
            if (abs(x) > uRadius) continue;
            vec2 v = vec2(float(x), float(y));
            if (x == 0 && y == 0) continue;
            float c = patchCost(v);
            if (c < low) { low = c; best = v; }
          }
        }
        // Extended axial probes catch fast camera whip-pans at minimal cost
        float rExt = float(uRadius) + 2.0;
        vec2 ext[4] = vec2[4](
          vec2(-rExt, 0.0), vec2(rExt, 0.0),
          vec2(0.0, -rExt), vec2(0.0, rExt)
        );
        for (int i = 0; i < 4; i++) {
          float c = patchCost(ext[i]);
          if (c < low) { low = c; best = ext[i]; }
        }
      } else {
        vec2 uvToPx = 1.0 / uTexel;
        gPred = decParent(vUv) * uvToPx;
        best = gPred;
        low = patchCost(best);

        float c0 = patchCost(vec2(0.0));
        if (c0 < low) { low = c0; best = vec2(0.0); }

        vec2 offsets[6] = vec2[6](
          vec2(-uParentTexel.x, 0.0),
          vec2( uParentTexel.x, 0.0),
          vec2(0.0, -uParentTexel.y),
          vec2(0.0,  uParentTexel.y),
          vec2(-uParentTexel.x, -uParentTexel.y),
          vec2( uParentTexel.x,  uParentTexel.y)
        );
        for (int i = 0; i < 6; i++) {
          if (low <= 0.004) break;
          vec2 cand = decParent(vUv + offsets[i]) * uvToPx;
          float c = patchCost(cand);
          if (c < low) { low = c; best = cand; }
        }
        // Also test the opposite two diagonal parents
        vec2 diag2[2] = vec2[2](
          vec2( uParentTexel.x, -uParentTexel.y),
          vec2(-uParentTexel.x,  uParentTexel.y)
        );
        for (int i = 0; i < 2; i++) {
          if (low <= 0.004) break;
          vec2 cand = decParent(vUv + diag2[i]) * uvToPx;
          float c = patchCost(cand);
          if (c < low) { low = c; best = cand; }
        }
      }

      // Sub-pixel diamond refinement down to uFineStep
      float stepSz = 1.0;
      for (int iter = 0; iter < 4; iter++) {
        if (stepSz < uFineStep - 0.001 || low <= 0.003) break;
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

      // Recompute pure photometric error (without smoothness penalty) for occlusion gating
      vec2 bestUv = best * uTexel;
      float rawErr = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 uvB = clamp(vUv + TAPS[i] * uTexel + bestUv, vec2(0.0), vec2(1.0));
        rawErr += WEIGHTS[i] * abs(refSamples[i] - texture(uTexB, uvB).r);
      }

      // Clamp maximum vector to avoid wild jumps on featureless regions
      float maxLen = uMaxFlowUv * length(vec2(1.0));
      if (length(bestUv) > maxLen) {
        bestUv = normalize(bestUv) * maxLen;
      }

      outColor = vec4(encFlow(bestUv), clamp(rawErr, 0.0, 1.0), 1.0);
    }`;
  }

  // Pass 3: 3x3 Vector Median Filter (ported from vlc-plugin/shaders/median.comp)
  // Eliminates isolated rogue vectors while keeping razor-sharp motion boundaries
  function makeMedianFrag(packedFlow) {
    const dec = packedFlow
      ? `vec2 decF(vec2 xy) { return (xy * 2.0 - 1.0) * uMaxFlowUv; }`
      : `vec2 decF(vec2 xy) { return xy; }`;
    const enc = packedFlow
      ? `vec2 encF(vec2 xy) { return clamp(xy / uMaxFlowUv, -1.0, 1.0) * 0.5 + 0.5; }`
      : `vec2 encF(vec2 xy) { return xy; }`;
    return `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    uniform vec2 uTexel;
    uniform float uMaxFlowUv;
    in vec2 vUv;
    out vec4 outColor;
    ${dec}
    ${enc}
    void main() {
      vec2 f[9];
      float err[9];
      int idx = 0;
      for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
          vec4 s = texture(uSrc, clamp(vUv + vec2(float(dx), float(dy)) * uTexel, vec2(0.0), vec2(1.0)));
          f[idx] = decF(s.xy);
          err[idx] = s.z;
          idx++;
        }
      }
      int best = 4;
      float low = 1e9;
      for (int i = 0; i < 9; i++) {
        // Prefer center pixel slightly on ties
        float dSum = (i == 4) ? -0.0015 : 0.0;
        for (int j = 0; j < 9; j++) {
          dSum += distance(f[i], f[j]);
        }
        if (dSum < low) { low = dSum; best = i; }
      }
      // Slight gentle blending between median and center keeps motion ultra-fluid
      vec2 outV = mix(f[best], f[4], 0.15);
      outColor = vec4(encF(outV), err[best], 1.0);
    }`;
  }

  // Pass 4: Bidirectional Occlusion-Aware Optical Flow Warp + Catmull-Rom Sharp
  //         + VelFlow HDR Glow Tone Curve + Saturation + Vel Sharpness
  function makeWarpFrag(packedFlow) {
    const dec = packedFlow
      ? `vec2 decF(vec2 xy) { return (xy * 2.0 - 1.0) * uMaxFlowUv; }`
      : `vec2 decF(vec2 xy) { return xy; }`;

    return `#version 300 es
    precision highp float;
    uniform sampler2D uPrev;
    uniform sampler2D uCur;
    uniform sampler2D uPrevL2;
    uniform sampler2D uCurL2;
    uniform sampler2D uFwd;
    uniform sampler2D uBwd;
    uniform vec2 uVideoTexel;
    uniform vec2 uFlowTexel;
    uniform float uAlpha;       // interpolation phase [0, 1]
    uniform float uStrength;    // motion flow strength [0, 1]
    uniform float uMaxFlowUv;
    uniform int uFlowEnabled;   // 0 = passthrough cur frame (with HDR glow/sharpen)
    uniform int uDrawn;         // 1 = anime mode (never double-outline)
    uniform int uCatmullRom;    // 1 = crisp 5-tap Catmull-Rom interpolation
    uniform int uCompareSplit;  // 0 = off, 1 = split screen preview (optional)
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

    ${dec}

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    // 5-tap Catmull-Rom bicubic filter (ported from vlc-plugin/shaders/warp.comp)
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

    vec3 sampleFrame(sampler2D tex, vec2 uv, float sharpAmt) {
      vec2 cuv = clamp(uv, 0.0, 1.0);
      vec3 lin = texture(tex, cuv).rgb;
      if (uCatmullRom == 0 && sharpAmt <= 0.005) return lin;
      vec3 cr = sampleCatmullRom(tex, cuv);
      if (sharpAmt > 0.005) {
        // Motion-aligned unsharp mask: zero ghosting on moving objects, zero extra taps
        vec3 detail = clamp(cr - lin, vec3(-0.14), vec3(0.14));
        return clamp(cr + detail * (sharpAmt * 2.4), 0.0, 1.0);
      }
      return cr;
    }

    // Zero-stall GPU scene-cut detector using coarsest pyramid level (prevL2 vs curL2)
    float detectSceneCut() {
      float diff = 0.0;
      for (int y = 0; y < 4; y++) {
        for (int x = 0; x < 4; x++) {
          vec2 suv = vec2(float(x) + 0.5, float(y) + 0.5) * 0.25;
          diff += abs(texture(uPrevL2, suv).r - texture(uCurL2, suv).r);
        }
      }
      return diff / 16.0;
    }

    vec3 gradeColor(vec3 col) {
      if (uGradeEnabled == 0) return col;

      vec3 c = clamp(col, 0.0, 1.0);
      vec3 lin = pow(c, vec3(2.2)) * uExposure;

      if (uShadows > 0.0) {
        vec3 lift = uShadows * 0.12 * pow(1.0 - clamp(lin, 0.0, 1.0), vec3(2.4));
        lin += lift;
      }

      // Soft highlight roll-off (matches shader.js)
      vec3 over = max(lin - 0.85, vec3(0.0));
      vec3 rolled = 0.85 + (0.15 * over) / (over + 0.15);
      lin = mix(lin, rolled, step(vec3(0.85), lin));

      vec3 y = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));

      if (uHdrLook > 0.0) {
        vec3 sCurve = y * y * (3.0 - 2.0 * y);
        y = mix(y, sCurve, uHdrLook * 0.42);
      }

      y = (y - 0.5) * uContrast + 0.5;

      // Saturation
      float l = luma(y);
      y = mix(vec3(l), y, uSaturation);

      return clamp(y, 0.0, 1.0);
    }

    vec3 computeInterpolated(vec2 uv, float sharpAmt) {
      if (uFlowEnabled == 0 || uStrength <= 0.001) {
        return sampleFrame(uCur, uv, sharpAmt);
      }

      float t = clamp(uAlpha, 0.0, 1.0);
      // Fast endpoints avoid redundant warping when sitting directly on a decoded frame
      if (t <= 0.004) return sampleFrame(uPrev, uv, sharpAmt);
      if (t >= 0.996) return sampleFrame(uCur, uv, sharpAmt);

      float cutDiff = detectSceneCut();
      float cutThresh = (uDrawn != 0) ? 0.20 : 0.26;
      if (cutDiff > cutThresh) {
        return (t < 0.5) ? sampleFrame(uPrev, uv, sharpAmt) : sampleFrame(uCur, uv, sharpAmt);
      }

      // Load bidirectional flow candidates at this pixel (plus motion-projected neighbors)
      vec4 f0 = texture(uFwd, uv);
      vec4 b0 = texture(uBwd, uv);
      vec2 vF0 = decF(f0.xy);
      vec2 vB0 = -decF(b0.xy);

      // Projected candidates (adapted from vlc-plugin/shaders/project.comp)
      vec4 f1 = texture(uFwd, clamp(uv - t * vF0, 0.0, 1.0));
      vec4 b1 = texture(uBwd, clamp(uv + (1.0 - t) * vB0, 0.0, 1.0));
      vec2 vF1 = decF(f1.xy);
      vec2 vB1 = -decF(b1.xy);

      // Evaluate photometric cost for 4 bidirectional flow candidates + stationary zero
      vec2 cands[5];
      cands[0] = vF0;
      cands[1] = vB0;
      cands[2] = vF1;
      cands[3] = vB1;
      cands[4] = vec2(0.0);

      vec2 bestV = vec2(0.0);
      float bestCost = 1e9;
      float bestDiff = 0.0;

      for (int i = 0; i < 5; i++) {
        vec2 v = cands[i];
        vec2 uvA = clamp(uv - t * v, 0.0, 1.0);
        vec2 uvB = clamp(uv + (1.0 - t) * v, 0.0, 1.0);
        vec3 sA = texture(uPrev, uvA).rgb;
        vec3 sB = texture(uCur, uvB).rgb;
        float d = abs(luma(sA) - luma(sB));
        float penalty = (i == 4) ? 0.002 : 0.0;
        // Favor forward-backward consistency
        float cons = (i < 2) ? length(vF0 - vB0) * 1.5 : length(vF1 - vB1) * 1.2;
        float cost = d + penalty + min(cons, 0.12) * 0.25;
        if (cost < bestCost) {
          bestCost = cost;
          bestV = v;
          bestDiff = d;
        }
      }

      // Apply user smoothness / flow strength (1.0 = full optical flow compensation)
      vec2 vScaled = bestV * uStrength;

      // Aspect-ratio-exact forward-backward agreement check for crisp motion edges
      float fbErr = length((vF0 - vB0) / max(uFlowTexel, vec2(1e-4)));
      float agree = 1.0 - smoothstep(1.2, 3.6, fbErr);

      vec2 uvA = clamp(uv - t * vScaled, 0.0, 1.0);
      vec2 uvB = clamp(uv + (1.0 - t) * vScaled, 0.0, 1.0);

      vec3 colA = sampleFrame(uPrev, uvA, agree > 0.25 ? sharpAmt : 0.0);
      vec3 colB = sampleFrame(uCur, uvB, agree > 0.25 ? sharpAmt : 0.0);

      // Occlusion hint: if one side matches the neighbor field better, favor that frame
      float occBias = clamp((f0.z - b0.z) * 4.0, -1.0, 1.0);
      float occMix = clamp(t + occBias * 0.5, 0.0, 1.0);
      float s = mix(t, occMix, smoothstep(0.03, 0.12, bestDiff));

      vec3 warped = mix(colA, colB, s);

      // Unreliable motion fallback (prevents artifacts on explosions/fast scene wipes)
      float bad = (uDrawn != 0)
        ? smoothstep(0.075, 0.12, bestDiff)
        : smoothstep(0.08, 0.18, bestDiff);
      if (bad > 0.001) {
        float plainS = (uDrawn != 0) ? step(0.5, t) : t;
        vec3 plain = mix(sampleFrame(uPrev, uv, sharpAmt), sampleFrame(uCur, uv, sharpAmt), plainS);
        warped = mix(warped, plain, bad * (1.0 - agree * 0.45));
      }

      // If strength < 1, smoothly blend toward linear frame blend
      if (uStrength < 0.999) {
        vec3 linearMix = mix(texture(uPrev, uv).rgb, texture(uCur, uv).rgb, t);
        warped = mix(linearMix, warped, smoothstep(0.0, 0.35, uStrength));
      }

      return warped;
    }

    void main() {
      // Optional split-screen compare (left = original cur frame, right = VelFlow)
      if (uCompareSplit != 0 && vUv.x < 0.5) {
        outColor = vec4(texture(uCur, vUv).rgb, 1.0);
        return;
      }

      float sharpAmt = (uGradeEnabled != 0) ? max(0.0, uSharpness) : 0.0;
      vec3 center = computeInterpolated(vUv, sharpAmt);
      vec3 graded = gradeColor(center);
      outColor = vec4(graded, 1.0);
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
    // 1x1 dummy pixel so texture is complete immediately
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function evenDim(n, minVal) {
    return Math.max(minVal, Math.round(n / 2) * 2);
  }

  class VelFlowOpticalEngine {
    constructor(onStats) {
      this.onStats = typeof onStats === 'function' ? onStats : null;
      this.video = null;
      this.canvas = null;
      this.gl = null;
      this.vao = null;
      this.packedFlow = true;
      this.programs = null;
      this.videoTex = [null, null];
      this.curSlot = 0; // index of most recent decoded frame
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

      // Timing & phase-locked frame pacer state
      this.rafId = 0;
      this.rvfcId = 0;
      this.rvfcSupported = false;
      this.lastMediaTime = -1;
      this.lastFrameArrivalMs = 0;
      this.srcFrameDtMs = 1000 / 30; // smoothed source frame interval
      this.srcFps = 0;
      this.outFps = 0;
      this.outFrameCounter = 0;
      this.outFpsWindowStart = 0;
      this.lastRenderMs = 0;
      this.renderAccumMs = 0;
      this.frameCounter = 0;
      this.lastStatsEmitMs = 0;
      this.lastDrawnVideoTime = -1;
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
          this.lastRenderMs = performance.now();
          this.scheduleRaf();
        }
      };
      document.addEventListener('visibilitychange', this.boundVisibility);
    }

    shouldRun(cfg) {
      if (!cfg || cfg.enabled === false) return false;
      const mode = cfg.flowMode || 'film';
      return mode !== 'off';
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

    updateConfig(cfg, video) {
      this.cfg = { ...cfg };

      if (!this.shouldRun(this.cfg)) {
        this.stop();
        return false;
      }

      if (!video) {
        return false;
      }

      if (this.video !== video) {
        this.detachVideo();
        this.attachVideo(video);
      }

      if (this.failed) {
        return false;
      }

      if (!this.gl) {
        try {
          this.initGL();
        } catch (err) {
          this.fail('WebGL2 unavailable');
          return false;
        }
      }

      const desiredBase = this.cfg.flowMode === 'ultra' ? 384 : 256;
      if (this.targets && this.pyramidW && video.videoWidth > 0) {
        const expected = evenDim(Math.min(desiredBase, video.videoWidth), 64);
        if (Math.abs(expected - this.pyramidW) > 16) {
          this.rebuildTargets(video.videoWidth, video.videoHeight);
          this.resetPair();
        }
      }

      this.active = true;
      this.renderDirty = true;
      this.syncLayout();
      if (this.canvas) this.canvas.style.display = 'block';
      this.startLoops();
      return true;
    }

    fail(reason) {
      this.failed = true;
      this.failReason = reason || 'Fallback';
      this.stop();
      if (this.onStats) {
        this.onStats(this.getStatus());
      }
    }

    stop() {
      this.active = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      if (this.rvfcId && this.video && typeof this.video.cancelVideoFrameCallback === 'function') {
        try {
          this.video.cancelVideoFrameCallback(this.rvfcId);
        } catch (_) {}
      }
      this.rvfcId = 0;
      this.hideCanvas();
      this.outFps = 0;
      if (this.onStats) {
        this.onStats(this.getStatus());
      }
    }

    hideCanvas() {
      if (this.canvas) {
        this.canvas.style.display = 'none';
      }
    }

    attachVideo(video) {
      this.video = video;
      this.failed = false;
      this.failReason = '';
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
        try {
          this.video.cancelVideoFrameCallback(this.rvfcId);
        } catch (_) {}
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
      this.lastMediaTime = -1;
      this.lastFrameArrivalMs = 0;
      this.lastDrawnVideoTime = -1;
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
        // Insert immediately after <video> so YouTube captions & controls stay on top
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

      // Compute exact displayed video box (accounting for YouTube letterboxing / aspect ratio)
      const natW = v.videoWidth || vw;
      const natH = v.videoHeight || vh;
      let drawW = vw;
      let drawH = vh;
      let offsetLeft = v.offsetLeft;
      let offsetTop = v.offsetTop;

      if (natW > 0 && natH > 0) {
        const vidAspect = natW / natH;
        const boxAspect = vw / vh;
        const fit = getComputedStyle(v).objectFit || 'contain';
        if (fit === 'contain') {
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

      // Cap backing store sensibly to match crispness without wasting fillrate on HiDPI 4K
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const maxW = Math.min(Math.max(natW, Math.round(drawW * dpr)), 2560);
      const targetW = Math.max(2, Math.round(Math.min(drawW * dpr, maxW)));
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
      if (!gl) {
        throw new Error('WebGL2 context unavailable');
      }
      this.gl = gl;

      // Test float/half-float FBO support for maximum precision; fall back cleanly to RGBA8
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
      const searchProg = linkProgram(gl, VERT_SRC, makeSearchFrag(usePacked));
      const medianProg = linkProgram(gl, VERT_SRC, makeMedianFrag(usePacked));
      const warpProg = linkProgram(gl, VERT_SRC, makeWarpFrag(usePacked));

      const getUniforms = (prog, names) => {
        const map = {};
        for (const n of names) map[n] = gl.getUniformLocation(prog, n);
        return map;
      };

      this.programs = {
        luma: { p: lumaProg, u: getUniforms(lumaProg, ['uTex', 'uTexel']) },
        down: { p: downProg, u: getUniforms(downProg, ['uSrc', 'uSrcTexel']) },
        search: {
          p: searchProg,
          u: getUniforms(searchProg, [
            'uTexA', 'uTexB', 'uParent', 'uTexel', 'uParentTexel',
            'uCoarsest', 'uRadius', 'uLambda', 'uFineStep', 'uMaxFlowUv'
          ])
        },
        median: {
          p: medianProg,
          u: getUniforms(medianProg, ['uSrc', 'uTexel', 'uMaxFlowUv'])
        },
        warp: {
          p: warpProg,
          u: getUniforms(warpProg, [
            'uPrev', 'uCur', 'uPrevL2', 'uCurL2', 'uFwd', 'uBwd',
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
      this.dummyTex = createVideoTex(gl);

      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
    }

    destroyTargets() {
      const gl = this.gl;
      if (!gl || !this.targets) return;
      for (const slot of this.targets.pyr) {
        slot.forEach((t) => deleteTarget(gl, t));
      }
      this.targets.fwd.forEach((t) => deleteTarget(gl, t));
      this.targets.bwd.forEach((t) => deleteTarget(gl, t));
      deleteTarget(gl, this.targets.fwdSmooth);
      deleteTarget(gl, this.targets.bwdSmooth);
      this.targets = null;
    }

    rebuildTargets(natW, natH) {
      const gl = this.gl;
      if (!gl) return;
      this.destroyTargets();

      const maxDim = this.cfg && this.cfg.flowMode === 'ultra' ? 384 : 256;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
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
        pyr: [makePyr(), makePyr()],
        fwd: makeFlowSet(),
        bwd: makeFlowSet(),
        fwdSmooth: createTarget(gl, w0, h0, flowIF, gl.RGBA, flowType, gl.LINEAR),
        bwdSmooth: createTarget(gl, w0, h0, flowIF, gl.RGBA, flowType, gl.LINEAR)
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

      // Video -> L0 luma
      gl.bindFramebuffer(gl.FRAMEBUFFER, pyr[0].fbo);
      gl.viewport(0, 0, pyr[0].width, pyr[0].height);
      gl.useProgram(this.programs.luma.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this.programs.luma.u.uTex, 0);
      gl.uniform2f(this.programs.luma.u.uTexel, 1 / this.videoW, 1 / this.videoH);
      this.drawFullscreen();

      // L0 -> L1 -> L2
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

    runFlowDirection(pyrA, pyrB, flowOut, smoothOut) {
      const gl = this.gl;
      const sp = this.programs.search;
      const maxFlowUv = 0.085; // ~160px on 1080p between consecutive frames

      gl.useProgram(sp.p);
      gl.uniform1f(sp.u.uMaxFlowUv, maxFlowUv);

      const isAnime = this.cfg && this.cfg.flowMode === 'anime';
      const isUltra = this.cfg && this.cfg.flowMode === 'ultra';
      const lambdaBase = isAnime ? 0.004 : 0.0028;

      // Coarse (2) -> Middle (1) -> Fine (0)
      for (let lvl = 2; lvl >= 0; lvl--) {
        const dst = flowOut[lvl];
        const texA = pyrA[lvl];
        const texB = pyrB[lvl];
        const hasParent = lvl < 2;
        const parentTex = hasParent ? flowOut[lvl + 1].tex : this.dummyTex;
        const parentW = hasParent ? flowOut[lvl + 1].width : 1;
        const parentH = hasParent ? flowOut[lvl + 1].height : 1;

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
        gl.uniform1i(sp.u.uRadius, isUltra ? 5 : 4);
        gl.uniform1f(sp.u.uLambda, hasParent ? lambdaBase : lambdaBase * 1.4);
        gl.uniform1f(sp.u.uFineStep, lvl === 0 ? (isUltra ? 0.125 : 0.25) : 0.5);

        this.drawFullscreen();
      }

      // 3x3 Vector Median Smoothing
      const mp = this.programs.median;
      gl.bindFramebuffer(gl.FRAMEBUFFER, smoothOut.fbo);
      gl.viewport(0, 0, smoothOut.width, smoothOut.height);
      gl.useProgram(mp.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, flowOut[0].tex);
      gl.uniform1i(mp.u.uSrc, 0);
      gl.uniform2f(mp.u.uTexel, 1 / flowOut[0].width, 1 / flowOut[0].height);
      gl.uniform1f(mp.u.uMaxFlowUv, maxFlowUv);
      this.drawFullscreen();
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

      // Detect seek/jump so we never warp across unrelated scenes
      const isJump =
        this.lastMediaTime >= 0 &&
        (mediaTime < this.lastMediaTime - 0.01 || mediaTime - this.lastMediaTime > 0.35);
      if (isJump) {
        this.resetPair();
      }

      // Smoothly measure true source frame interval for phase-locked 60/90/120/144fps pacing
      if (this.lastMediaTime >= 0 && mediaTime > this.lastMediaTime) {
        const dtMediaMs = (mediaTime - this.lastMediaTime) * 1000;
        if (dtMediaMs >= 4 && dtMediaMs <= 120) {
          // Exponential moving average gives rock-solid frame pacing without jitter
          this.srcFrameDtMs = this.srcFrameDtMs * 0.72 + dtMediaMs * 0.28;
          this.srcFps = 1000 / this.srcFrameDtMs;
        }
      }

      const nextSlot = this.hasFrame ? 1 - this.curSlot : 0;
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex[nextSlot]);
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

      this.curSlot = nextSlot;
      this.lastMediaTime = mediaTime;
      this.lastFrameArrivalMs = nowMs;

      this.buildPyramid(this.curSlot);

      if (this.hasFrame) {
        this.hasPair = true;
        const prevSlot = 1 - this.curSlot;
        this.runFlowDirection(
          this.targets.pyr[prevSlot],
          this.targets.pyr[this.curSlot],
          this.targets.fwd,
          this.targets.fwdSmooth
        );
        this.runFlowDirection(
          this.targets.pyr[this.curSlot],
          this.targets.pyr[prevSlot],
          this.targets.bwd,
          this.targets.bwdSmooth
        );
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

      const prevSlot = this.hasPair ? 1 - this.curSlot : this.curSlot;
      const curSlot = this.curSlot;

      // Compute continuous phase alpha [0, 1] between prevTex and curTex
      // When paused or waiting without pair, lock sharply onto current frame
      let alpha = 1.0;
      let flowEnabled = 0;

      if (this.hasPair && !v.paused && !v.ended) {
        const elapsedMs = Math.max(0, nowMs - this.lastFrameArrivalMs);
        const speed = Math.max(0.25, Math.min(4, v.playbackRate || 1));
        const expectedDtMs = Math.max(6, this.srcFrameDtMs / speed);
        // Smooth continuous ramp from 0 -> 1 across the measured inter-frame interval
        alpha = elapsedMs / expectedDtMs;
        if (alpha > 1.0) {
          // Gentle extrapolation margin up to 1.04 prevents stalls when decoder runs slightly late
          alpha = Math.min(alpha, 1.0);
        }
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
      gl.bindTexture(gl.TEXTURE_2D, this.targets.pyr[prevSlot][2].tex);
      gl.uniform1i(wp.u.uPrevL2, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.pyr[curSlot][2].tex);
      gl.uniform1i(wp.u.uCurL2, 3);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.fwdSmooth.tex);
      gl.uniform1i(wp.u.uFwd, 4);

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.bwdSmooth.tex);
      gl.uniform1i(wp.u.uBwd, 5);

      gl.uniform2f(wp.u.uVideoTexel, 1 / this.videoW, 1 / this.videoH);
      gl.uniform2f(wp.u.uFlowTexel, 1 / this.pyramidW, 1 / this.pyramidH);
      gl.uniform1f(wp.u.uAlpha, alpha);
      gl.uniform1f(wp.u.uStrength, strength);
      gl.uniform1f(wp.u.uMaxFlowUv, 0.085);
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

      // Measure actual output FPS for live badge telemetry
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
        this.lastRenderMs = performance.now();
        this.renderAccumMs = 0;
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
        this.captureVideoFrame(now, mediaTime);
        this.scheduleRvfc();
      });
    }

    scheduleRaf() {
      if (!this.active || this.failed) return;
      this.rafId = requestAnimationFrame((nowMs) => {
        this.rafId = 0;
        if (!this.active || this.failed || !this.video) return;

        // If browser doesn't support rVFC, poll currentTime for new decoded frames
        if (!this.rvfcSupported) {
          const mt = this.video.currentTime;
          if (mt !== this.lastDrawnVideoTime && this.video.readyState >= 2) {
            this.lastDrawnVideoTime = mt;
            if (this.captureVideoFrame(nowMs, mt)) {
              this.renderDirty = true;
            }
          }
        } else if (!this.hasFrame && this.video.readyState >= 2) {
          // Capture initial frame immediately even if paused
          if (this.captureVideoFrame(nowMs, this.video.currentTime)) {
            this.renderDirty = true;
          }
        }

        // Respect target FPS cap if user selected a specific cap below monitor Hz
        // targetFps == 0 means Auto (always lock to native monitor refresh rate!)
        const targetFps = (this.cfg && Number(this.cfg.targetFps)) || 0;
        const dt = Math.min(100, Math.max(0, nowMs - this.lastRenderMs));
        this.lastRenderMs = nowMs;

        const isPaused = this.video.paused || this.video.ended;
        let shouldDraw = !isPaused || this.renderDirty;

        if (shouldDraw && !isPaused && targetFps > 0) {
          const targetInterval = 1000 / targetFps;
          this.renderAccumMs += dt;
          // Small 1.5ms tolerance avoids skipping frames due to VSync rounding (e.g. 60fps on 60Hz)
          if (this.renderAccumMs + 1.5 < targetInterval) {
            shouldDraw = false;
          } else {
            this.renderAccumMs = Math.min(this.renderAccumMs - targetInterval, targetInterval);
            if (this.renderAccumMs < 0) this.renderAccumMs = 0;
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
