// VelFlow background service worker — initializes default picture settings.
const VELFLOW_DEFAULTS = {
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
  vlcMode: 'motion',
  disabledSites: []
};

const api = typeof browser !== 'undefined' ? browser : chrome;

api.runtime.onInstalled.addListener(() => {
  api.storage.local.get(Object.keys(VELFLOW_DEFAULTS), (existing) => {
    const toSet = {};
    for (const [k, v] of Object.entries(VELFLOW_DEFAULTS)) {
      if (existing[k] === undefined) toSet[k] = v;
    }
    if (Object.keys(toSet).length > 0) {
      api.storage.local.set(toSet);
    }
  });
});
