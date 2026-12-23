# Publishing VelFlow to Official Browser Stores (True 1-Click "Add to Browser")

Publishing to official browser stores removes Developer Mode completely and gives every user a native **1-click "Add to Browser"** button.

Your GitHub Releases automatically build clean store-ready archives:
- **`velflow-yt-extension-store-chromium.zip`** — for **Microsoft Edge Add-ons (FREE)** and **Chrome Web Store (\$5 one-time)**
- **`velflow-yt-extension-store-firefox.xpi`** — for **Firefox Add-ons / AMO (FREE)**

---

## 1. Firefox Add-ons (AMO) — FREE & Instant 1-Click `.xpi`

1. Sign in at https://addons.mozilla.org/developers/
2. Click **Submit a New Add-on**.
3. Choose:
   - **On this site** (listed in Firefox Add-ons store), **OR**
   - **On your own** (Mozilla automatically signs it in ~2 minutes and gives you a signed `.xpi` file you can attach directly to GitHub Releases — clicking it in Firefox installs in 1 click!).
4. Upload **`velflow-yt-extension-store-firefox.xpi`** (from `dist/` or GitHub Releases).

## 2. Microsoft Edge Add-ons — FREE (Works 1-Click in Edge)

1. Register a free developer account at https://partner.microsoft.com/dashboard/microsoftedge
2. Click **Create new extension** → upload **`velflow-yt-extension-store-chromium.zip`**.
3. Fill in the listing using the copy-paste fields below and click **Publish**.

## 3. Chrome Web Store — \$5 One-Time (Works 1-Click in Chrome, Brave, Opera, Vivaldi & Edge)

1. Register at https://chrome.google.com/webstore/devconsole (\$5 one-time Google fee).
2. Click **New Item** → upload **`velflow-yt-extension-store-chromium.zip`**.
3. Fill in the listing using the copy-paste fields below and submit for review.

---

## Copy-Paste Store Listing & Privacy Answers

- **Name:** `VelFlow — YouTube HDR Glow & VLC Smooth Bridge`
- **Short Summary:** `Real-time GPU HDR Glow, Anime Pop, Cinema & Vel Sharpness on YouTube + 1-click Open in VLC for 60–120 fps motion.`
- **Category:** `Photos & Media` / `Entertainment`
- **Single Purpose Description:**
  > Applies user-configurable real-time visual tone-mapping (HDR Glow, exposure, contrast, saturation, shadow lift, and sharpening) to YouTube videos and optionally opens the active YouTube video URL in VLC via the local `velflow://` protocol.
- **Permission Justifications:**
  - `storage`: Saves the user's chosen preset, slider values, and toggle state locally in the browser.
  - `activeTab`: Reads the current YouTube tab URL when the user clicks "Open Current YouTube Video in VLC" in the popup.
  - Host permission (`https://www.youtube.com/*`, `https://m.youtube.com/*`): Injects the GPU SVG video filter and player-bar toggle buttons onto YouTube watch pages.
- **Data Collection / Privacy:**
  - **Collects ZERO user data.** No analytics, no tracking, no remote servers, no ads. Everything runs 100% locally in the browser.
