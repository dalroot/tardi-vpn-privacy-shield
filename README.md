<p align="center">
  <img src="icons/tardi-logo-512.png" alt="TARDI — VPN Privacy Shield Mascot" width="120" />
</p>

<h1 align="center">TARDI — VPN Privacy Shield</h1>

<p align="center">
  <strong>Resilient Privacy Adaptation Engine for Chrome &amp; Chromium (Manifest V3)</strong><br />
  <em>Inspired by the Tardigrade — tiny, resilient, and built to survive almost anything.</em><br />
  Auto-detects your VPN exit IP and blends your browser's Timezone, live DST, Locale, <code>Accept-Language</code>, Geolocation, and WebRTC policy with your exit node across <strong>248 countries</strong>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-10b981?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Countries-248%20ISO--3166-10b981?style=flat-square" alt="248 Countries" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
  <img src="https://img.shields.io/badge/Zero%20Telemetry-Local%20Only-11151f?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://dalroot.github.io/tardi-vpn-privacy-shield/"><strong>Website</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/dalroot/tardi-vpn-privacy-shield/releases/latest"><strong>Download Latest (.zip)</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#installation"><strong>Installation</strong></a>
</p>

---

## Preview

<p align="center">
  <img src="docs/assets/tardi-browser-preview.png" alt="TARDI Active in Chrome with Leak Diagnostic" width="720" />
</p>

---

## Why TARDI?

Using a VPN alone only changes your IP address. Websites still fingerprint mismatches between your **IP country** and your browser's **Timezone**, **DST offset**, **Locale (`navigator.languages`)**, **`Accept-Language` HTTP header**, **WebRTC local IPs**, **Geolocation API**, and **Network/Battery telemetry**.

**TARDI** eliminates those mismatches automatically — your browser adapts and blends into your VPN exit environment in real time.

---

## Full Feature & Protection Matrix (8/8 Modules)

| Module | What It Protects | Technical Implementation |
| :--- | :--- | :--- |
| **1. WebRTC Leak Block** | Prevents real local & public IP leaks via STUN/TURN | Enforces `disable_non_proxied_udp` via `chrome.privacy.network.webRTCIPHandlingPolicy` + main-world `RTCPeerConnection` ICE/SDP hardening |
| **2. Timezone & Live DST Sync** | Eliminates IP-vs-Timezone & DST mismatches | Maps all **248 ISO-3166 countries** to standard **IANA Time Zone** IDs & live DST offsets across `Intl.DateTimeFormat`, `Date.prototype.getTimezoneOffset`, `Date.prototype.toString`, and Workers |
| **3. Locale & HTTP Header Sync** | Aligns browser language with VPN country | Synchronizes `navigator.language`, `navigator.languages`, `Intl` defaults, and HTTP `Accept-Language` headers using **BCP-47** tags (`declarativeNetRequest`) |
| **4. Geolocation Spoof** | Prevents HTML5 GPS/Wi-Fi location leaks | Overrides `navigator.geolocation.getCurrentPosition`, `watchPosition`, and `clearWatch` with your VPN exit coordinates |
| **5. Hardware & Net Mask** | Reduces passive connection & device fingerprinting | Masks `navigator.connection` network hints and `navigator.getBattery` telemetry |
| **6. Ad, Tracker & Prefetch Block** | Blocks trackers & background DNS leaks | Blocks common ad/tracker endpoints via `declarativeNetRequest` and disables `chrome.privacy.network.networkPredictionEnabled` |
| **7. Telemetry Header Strip** | Stops Chrome variation header tracking | Strips `X-Client-Data` headers from outgoing requests via `declarativeNetRequest` |
| **8. Deep Engine (Optional CDP)** | Native `ServiceWorkerGlobalScope` parity | Optional `chrome.debugger` emulation (`Emulation.setTimezoneOverride`, `setLocaleOverride`, `setGeolocationOverride`) for deep worker-level consistency |

### Additional Built-In Features
- **Built-in Proxy Tunnel (SOCKS5 / HTTPS / HTTP):** Isolate browser traffic directly through a local V2Ray/Xray SOCKS5 endpoint (`127.0.0.1:10808`) or authenticated HTTPS/HTTP proxy (`webRequest.onAuthRequired`).
- **Identity & Fingerprint Engine (`Reset Identity`):** Generates realistic, session-consistent **Media Devices** (`deviceId` / `groupId`), deterministic seeded **Canvas 2D / AudioContext** micro-perturbation, **Hardware (`cores` / `ram`)** tiers, and **OS Persona (`Real` / `Windows` / `macOS`)** with synchronized `User-Agent` & `Sec-CH-UA` Client Hints — rotatable in one click.
- **Multi-Provider Exit IP Failover:** Queries `ipwho.is`, `ipapi.co`, and `ipinfo.io` with 4.5s timeout fallback and 45s smart caching + 1-minute background sync alarm.
- **Per-Site Trust Whitelist:** Pause all TARDI overrides on any trusted domain in one click (`Trust <hostname>`).
- **248-Country SVG Flag & Data Bundle:** Bundled offline `vendor/country-data.js` + `vendor/flag-icons/` (zero external asset requests).
- **One-Click IP Copy & Live Status:** Click the TARDI mascot to toggle protection, copy your exit IP, or inspect your live IANA timezone, UTC offset, and BCP-47 locale.

---

## Architecture

```text
├── manifest.json           # Chrome Manifest V3 configuration
├── background.js           # Service worker: IP detection, IANA/BCP-47 sync, DNR rules, CDP Deep Engine
├── content_isolated.js     # Isolated-world bridge & per-site whitelist gate
├── content_main.js         # Main-world & Worker overrides (Intl, Date, Geolocation, WebRTC, Net/Battery)
├── popup.html / .css / .js # Enterprise dark UI with interactive TARDI mascot toggle
├── icons/                  # TARDI mascot icons (16, 32, 48, 128, 512)
├── vendor/
│   ├── country-data.js     # 248 ISO-3166 countries -> IANA Timezone & BCP-47 Locale map
│   └── flag-icons/         # Offline 4x3 SVG country flags
└── docs/                   # GitHub Pages landing page
```

---

## Installation

### Option 1: Download Ready-to-Load Release (Recommended for now)
1. Download `tardi-vpn-privacy-shield.zip` from the [**Latest Release**](https://github.com/dalroot/tardi-vpn-privacy-shield/releases/latest).
2. Extract the ZIP folder.
3. Open `chrome://extensions/` in Chrome, Brave, Edge, or any Chromium browser.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the extracted folder.

### Option 2: Clone via Git
```bash
git clone https://github.com/dalroot/tardi-vpn-privacy-shield.git
```
Then load the cloned directory via `chrome://extensions/` → **Developer mode** → **Load unpacked**.

> **Store Releases:** 1-click store installation will be available on **Chrome Web Store**, **Microsoft Edge Add-ons**, and **Opera Add-ons** soon.

---

## Privacy & Permissions

TARDI runs **100% locally** in your browser. It has no analytics, no accounts, and no backend server of its own. The only external requests are exit-IP lookups (`ipwho.is` / `ipapi.co` / `ipinfo.io`) to detect your active VPN country and timezone.

---

## License

MIT — see [LICENSE](LICENSE).
