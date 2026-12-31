importScripts("vendor/country-data.js");

const DEFAULT_SETTINGS = {
  enabled: true,
  blockWebRTC: true,
  spoofTimezone: true,
  spoofLanguage: true,
  spoofGeolocation: true,
  hideConnection: true,
  blockTrackers: true,
  stripHeaders: true,
  deepEngine: false,
  whitelist: [],
  identity: {
    enabled: true,
    seed: "",
    osProfile: "real",
    spoofMediaDevices: true,
    spoofFingerprint: true,
    spoofHardware: false
  },
  manualOverride: {
    enabled: false,
    countryCode: "JP",
    timezone: "Asia/Tokyo"
  },
  proxy: {
    enabled: false,
    scheme: "socks5",
    host: "127.0.0.1",
    port: 10808,
    username: "",
    password: ""
  }
};

const TRACKER_DOMAINS = [
  "google-analytics.com",
  "click.googleanalytics.com",
  "googletagmanager.com",
  "googletagservices.com",
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "amazon-adsystem.com",
  "adtago.s3.amazonaws.com",
  "analyticsengine.s3.amazonaws.com",
  "analytics.s3.amazonaws.com",
  "advice-ads.s3.amazonaws.com",
  "advertising-api-eu.amazon.com",
  "aan.amazon.com",
  "fls-na.amazon.com",
  "media.net",
  "adcolony.com",
  "connect.facebook.net",
  "pixel.facebook.com",
  "an.facebook.com",
  "ads.linkedin.com",
  "analytics.pointdrive.linkedin.com",
  "events.reddit.com",
  "events.redditmedia.com",
  "analytics.tiktok.com",
  "ads-api.tiktok.com",
  "ads-sg.tiktok.com",
  "analytics-sg.tiktok.com",
  "business-api.tiktok.com",
  "ads.tiktok.com",
  "log.byteoversea.com",
  "ads-twitter.com",
  "static.ads-twitter.com",
  "ads-api.twitter.com",
  "ads.pinterest.com",
  "log.pinterest.com",
  "trk.pinterest.com",
  "ads.youtube.com",
  "hotjar.com",
  "clarity.ms",
  "mouseflow.com",
  "luckyorange.com",
  "luckyorange.net",
  "freshmarketer.com",
  "stats.wp.com",
  "mixpanel.com",
  "segment.io",
  "segment.com",
  "amplitude.com",
  "fullstory.com",
  "criteo.com",
  "criteo.net",
  "taboola.com",
  "outbrain.com",
  "scorecardresearch.com",
  "quantserve.com",
  "mc.yandex.ru",
  "sentry.io",
  "sentry-cdn.com",
  "getsentry.com",
  "bugsnag.com",
  "newrelic.com",
  "nr-data.net",
  "omtrdc.net",
  "pubmatic.com",
  "rubiconproject.com",
  "openx.net",
  "adnxs.com",
  "teads.tv",
  "moatads.com",
  "imasdk.googleapis.com",
  "innovid.com",
  "spotxchange.com",
  "springserve.com",
  "an.yandex.ru",
  "ads.yandex.ru"
];

const AD_URL_PATTERNS = [
  "*/ads.js*",
  "*/pagead.js*",
  "*/adserver/*",
  "*/banners/*",
  "*/banner/*",
  "*/bugsnag.min.js*",
  "*/ads/gif/*",
  "*/ads/static/*"
];

const TRACKING_QUERY_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "dclid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "_ga"
];

const attachedTabs = new Set();

function generateIdentitySeed() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0].toString(16).toUpperCase().padStart(8, "0");
}

function getUaPersona(osProfile) {
  if (!osProfile || osProfile === "real") return null;
  const uaMatch = (navigator.userAgent || "").match(/Chrome\/(\d+)/);
  const major = uaMatch ? uaMatch[1] : "131";
  const brands = [
    { brand: "Chromium", version: major },
    { brand: "Google Chrome", version: major },
    { brand: "Not_A Brand", version: "24" }
  ];
  const fullVersionList = [
    { brand: "Chromium", version: `${major}.0.0.0` },
    { brand: "Google Chrome", version: `${major}.0.0.0` },
    { brand: "Not_A Brand", version: "24.0.0.0" }
  ];

  if (osProfile === "windows") {
    return {
      userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
      platform: "Win32",
      secChUaPlatform: '"Windows"',
      userAgentMetadata: {
        brands,
        fullVersionList,
        platform: "Windows",
        platformVersion: "15.0.0",
        architecture: "x86",
        model: "",
        mobile: false,
        bitness: "64",
        wow64: false
      }
    };
  }

  if (osProfile === "macos") {
    return {
      userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
      platform: "MacIntel",
      secChUaPlatform: '"macOS"',
      userAgentMetadata: {
        brands,
        fullVersionList,
        platform: "macOS",
        platformVersion: "14.5.0",
        architecture: "arm",
        model: "",
        mobile: false,
        bitness: "64",
        wow64: false
      }
    };
  }

  return null;
}

function getLangForCountry(code) {
  const iso = (code || "").toUpperCase();
  const entry = self.COUNTRY_DATA && self.COUNTRY_DATA[iso];
  if (entry) {
    return {
      primary: entry.primary,
      list: entry.list,
      header: entry.header
    };
  }
  return {
    primary: "en-US",
    list: ["en-US", "en"],
    header: "en-US,en;q=0.9"
  };
}

function validateTimezone(tz, countryCode) {
  const candidates = [
    tz,
    self.COUNTRY_DATA && self.COUNTRY_DATA[(countryCode || "").toUpperCase()]?.tz,
    "UTC"
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: candidate });
      return candidate;
    } catch (_) {}
  }
  return "UTC";
}

function getUtcOffsetLabel(timeZone) {
  try {
    const part = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset"
    })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    if (!part || part.value === "GMT" || part.value === "UTC") return "UTC+00:00";
    const m = part.value.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (!m) return part.value;
    return `UTC${m[1]}${m[2].padStart(2, "0")}:${(m[3] || "00").padStart(2, "0")}`;
  } catch (_) {
    return "";
  }
}

async function fetchWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchIpProfile() {
  // Provider 1: ipwho.is
  try {
    const data = await fetchWithTimeout("https://ipwho.is/");
    if (data && data.success && data.ip && data.country_code) {
      const cc = data.country_code.toUpperCase();
      const tz = validateTimezone(data.timezone && data.timezone.id, cc);
      return {
        ip: data.ip,
        country: data.country || self.COUNTRY_DATA[cc]?.name || cc,
        countryCode: cc,
        city: data.city || "",
        isp: (data.connection && (data.connection.isp || data.connection.org)) || "",
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        timezone: tz,
        utcOffset: getUtcOffsetLabel(tz),
        lang: getLangForCountry(cc),
        provider: "ipwho.is",
        updatedAt: Date.now()
      };
    }
  } catch (_) {}

  // Provider 2: ipapi.co
  try {
    const data2 = await fetchWithTimeout("https://ipapi.co/json/");
    if (data2 && data2.ip && data2.country_code) {
      const cc = data2.country_code.toUpperCase();
      const tz = validateTimezone(data2.timezone, cc);
      return {
        ip: data2.ip,
        country: data2.country_name || self.COUNTRY_DATA[cc]?.name || cc,
        countryCode: cc,
        city: data2.city || "",
        isp: data2.org || "",
        latitude: data2.latitude ?? null,
        longitude: data2.longitude ?? null,
        timezone: tz,
        utcOffset: getUtcOffsetLabel(tz),
        lang: getLangForCountry(cc),
        provider: "ipapi.co",
        updatedAt: Date.now()
      };
    }
  } catch (_) {}

  // Provider 3: ipinfo.io
  const data3 = await fetchWithTimeout("https://ipinfo.io/json");
  if (data3 && data3.ip && data3.country) {
    const cc = data3.country.toUpperCase();
    const tz = validateTimezone(data3.timezone, cc);
    const [lat, lon] = typeof data3.loc === "string" ? data3.loc.split(",").map(Number) : [null, null];
    return {
      ip: data3.ip,
      country: self.COUNTRY_DATA[cc]?.name || cc,
      countryCode: cc,
      city: data3.city || "",
      isp: data3.org || "",
      latitude: Number.isFinite(lat) ? lat : null,
      longitude: Number.isFinite(lon) ? lon : null,
      timezone: tz,
      utcOffset: getUtcOffsetLabel(tz),
      lang: getLangForCountry(cc),
      provider: "ipinfo.io",
      updatedAt: Date.now()
    };
  }

  throw new Error("Could not detect exit IP profile");
}

async function applyWebRTCPolicy(settings) {
  const policy = settings.enabled && settings.blockWebRTC
    ? "disable_non_proxied_udp"
    : "default";
  await chrome.privacy.network.webRTCIPHandlingPolicy.set({ value: policy });

  const harden = Boolean(settings.enabled && settings.blockTrackers);
  try {
    await chrome.privacy.network.networkPredictionEnabled.set({ value: !harden });
    await chrome.privacy.websites.hyperlinkAuditingEnabled.set({ value: !harden });
    if (chrome.privacy.websites.topicsEnabled) {
      await chrome.privacy.websites.topicsEnabled.set({ value: !harden });
    }
    if (chrome.privacy.websites.fledgeEnabled) {
      await chrome.privacy.websites.fledgeEnabled.set({ value: !harden });
    }
    if (chrome.privacy.websites.adMeasurementEnabled) {
      await chrome.privacy.websites.adMeasurementEnabled.set({ value: !harden });
    }
  } catch (_) {}
}

async function applyDynamicNetworkRules(settings, profile) {
  const LANG_RULE_ID = 1001;
  const QUERY_RULE_ID = 1002;
  const STRIP_CLIENT_DATA_ID = 1003;
  const UA_RULE_ID = 1004;
  const TRACKER_BASE_ID = 2000;
  const URL_PATTERN_BASE_ID = 3000;

  const removeRuleIds = [
    LANG_RULE_ID,
    QUERY_RULE_ID,
    STRIP_CLIENT_DATA_ID,
    UA_RULE_ID,
    ...TRACKER_DOMAINS.map((_, idx) => TRACKER_BASE_ID + idx),
    ...AD_URL_PATTERNS.map((_, idx) => URL_PATTERN_BASE_ID + idx)
  ];
  const addRules = [];
  const excludedInitiators = Array.isArray(settings.whitelist) && settings.whitelist.length > 0
    ? settings.whitelist
    : undefined;

  if (settings.enabled && settings.spoofLanguage && profile && profile.lang) {
    addRules.push({
      id: LANG_RULE_ID,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          {
            header: "Accept-Language",
            operation: "set",
            value: profile.lang.header
          }
        ]
      },
      condition: {
        urlFilter: "*",
        resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "script", "ping", "other"],
        ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
      }
    });
  }

  if (settings.enabled && settings.stripHeaders) {
    addRules.push({
      id: STRIP_CLIENT_DATA_ID,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "X-Client-Data", operation: "remove" }
        ]
      },
      condition: {
        urlFilter: "*",
        resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "script", "ping", "other"],
        ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
      }
    });
  }

  const uaPersona = settings.enabled && settings.identity?.enabled
    ? getUaPersona(settings.identity.osProfile)
    : null;
  if (uaPersona) {
    addRules.push({
      id: UA_RULE_ID,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "User-Agent", operation: "set", value: uaPersona.userAgent },
          { header: "Sec-CH-UA-Platform", operation: "set", value: uaPersona.secChUaPlatform }
        ]
      },
      condition: {
        urlFilter: "*",
        resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "script", "ping", "other"],
        ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
      }
    });
  }

  if (settings.enabled && settings.blockTrackers) {
    addRules.push({
      id: QUERY_RULE_ID,
      priority: 1,
      action: {
        type: "redirect",
        redirect: {
          transform: {
            queryTransform: {
              removeParams: TRACKING_QUERY_PARAMS
            }
          }
        }
      },
      condition: {
        urlFilter: "*",
        resourceTypes: ["main_frame", "sub_frame"],
        ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
      }
    });

    TRACKER_DOMAINS.forEach((domain, idx) => {
      addRules.push({
        id: TRACKER_BASE_ID + idx,
        priority: 2,
        action: { type: "block" },
        condition: {
          requestDomains: [domain],
          resourceTypes: [
            "script",
            "xmlhttprequest",
            "image",
            "sub_frame",
            "media",
            "ping",
            "other"
          ],
          ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
        }
      });
    });

    AD_URL_PATTERNS.forEach((pattern, idx) => {
      addRules.push({
        id: URL_PATTERN_BASE_ID + idx,
        priority: 2,
        action: { type: "block" },
        condition: {
          urlFilter: pattern,
          resourceTypes: ["script", "image", "sub_frame", "xmlhttprequest", "other"],
          ...(excludedInitiators ? { excludedInitiatorDomains: excludedInitiators } : {})
        }
      });
    });
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules
  });
}

async function applyDebuggerToTab(tabId, settings, profile) {
  const shouldAttach = settings.enabled && settings.deepEngine && profile;
  if (!shouldAttach) {
    if (attachedTabs.has(tabId)) {
      attachedTabs.delete(tabId);
      chrome.debugger.detach({ tabId }).catch(() => {});
    }
    return;
  }

  try {
    if (!attachedTabs.has(tabId)) {
      await chrome.debugger.attach({ tabId }, "1.3");
      attachedTabs.add(tabId);
    }
    if (settings.spoofTimezone && profile.timezone) {
      await chrome.debugger.sendCommand({ tabId }, "Emulation.setTimezoneOverride", {
        timezoneId: profile.timezone
      });
    }
    if (settings.spoofLanguage && profile.lang?.primary) {
      await chrome.debugger.sendCommand({ tabId }, "Emulation.setLocaleOverride", {
        locale: profile.lang.primary.replace("-", "_")
      });
    }
    if (settings.spoofGeolocation && profile.latitude != null) {
      await chrome.debugger.sendCommand({ tabId }, "Emulation.setGeolocationOverride", {
        latitude: profile.latitude,
        longitude: profile.longitude,
        accuracy: 150
      });
    }
    const uaPersona = settings.identity?.enabled ? getUaPersona(settings.identity.osProfile) : null;
    if (uaPersona) {
      await chrome.debugger.sendCommand({ tabId }, "Emulation.setUserAgentOverride", {
        userAgent: uaPersona.userAgent,
        platform: uaPersona.platform,
        acceptLanguage: settings.spoofLanguage && profile.lang?.header ? profile.lang.header : undefined,
        userAgentMetadata: uaPersona.userAgentMetadata
      });
    }
  } catch (_) {
    // Ignore chrome:// tabs or tabs already attached by another debugger
  }
}

async function syncDebuggerTabs(settings, profile) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url || !/^https?:/i.test(tab.url)) continue;
    await applyDebuggerToTab(tab.id, settings, profile);
  }
}

async function applyProxySettings(settings) {
  if (!chrome.proxy || !chrome.proxy.settings) return;
  const p = settings.proxy || {};
  const port = Number(p.port);
  const host = (p.host || "").trim();
  const scheme = ["socks5", "https", "http"].includes(p.scheme) ? p.scheme : "socks5";

  if (settings.enabled && p.enabled && host && port > 0 && port <= 65535) {
    await chrome.proxy.settings.set({
      value: {
        mode: "fixed_servers",
        rules: {
          singleProxy: { scheme, host, port },
          bypassList: ["localhost", "127.0.0.1", "::1"]
        }
      },
      scope: "regular"
    });
  } else {
    await chrome.proxy.settings.set({
      value: { mode: "system" },
      scope: "regular"
    });
  }
}

let cachedProxyAuth = { enabled: false, scheme: "socks5", username: "", password: "" };

if (chrome.webRequest && chrome.webRequest.onAuthRequired) {
  chrome.webRequest.onAuthRequired.addListener(
    (details) => {
      if (
        details.isProxy &&
        cachedProxyAuth.enabled &&
        cachedProxyAuth.scheme !== "socks5" &&
        cachedProxyAuth.username
      ) {
        return {
          authCredentials: {
            username: cachedProxyAuth.username,
            password: cachedProxyAuth.password || ""
          }
        };
      }
      return {};
    },
    { urls: ["<all_urls>"] },
    ["blocking"]
  );
}

const MANUAL_LOCATION_PRESETS = {
  JP: { city: "Tokyo", tz: "Asia/Tokyo", lat: 35.6762, lon: 139.6503 },
  NL: { city: "Amsterdam", tz: "Europe/Amsterdam", lat: 52.3676, lon: 4.9041 },
  US: { city: "New York", tz: "America/New_York", lat: 40.7128, lon: -74.006 },
  GB: { city: "London", tz: "Europe/London", lat: 51.5074, lon: -0.1278 },
  DE: { city: "Frankfurt", tz: "Europe/Berlin", lat: 50.1109, lon: 8.6821 },
  FR: { city: "Paris", tz: "Europe/Paris", lat: 48.8566, lon: 2.3522 },
  SG: { city: "Singapore", tz: "Asia/Singapore", lat: 1.3521, lon: 103.8198 },
  CA: { city: "Toronto", tz: "America/Toronto", lat: 43.6532, lon: -79.3832 },
  AU: { city: "Sydney", tz: "Australia/Sydney", lat: -33.8688, lon: 151.2093 },
  KR: { city: "Seoul", tz: "Asia/Seoul", lat: 37.5665, lon: 126.978 },
  HK: { city: "Hong Kong", tz: "Asia/Hong_Kong", lat: 22.3193, lon: 114.1694 },
  CH: { city: "Zurich", tz: "Europe/Zurich", lat: 47.3769, lon: 8.5417 },
  SE: { city: "Stockholm", tz: "Europe/Stockholm", lat: 59.3293, lon: 18.0686 },
  FI: { city: "Helsinki", tz: "Europe/Helsinki", lat: 60.1699, lon: 24.9384 },
  TR: { city: "Istanbul", tz: "Europe/Istanbul", lat: 41.0082, lon: 28.9784 },
  AE: { city: "Dubai", tz: "Asia/Dubai", lat: 25.2048, lon: 55.2708 }
};

function applyManualOverride(detectedProfile, settings) {
  const ov = settings.manualOverride;
  if (!ov || !ov.enabled) {
    return detectedProfile;
  }
  const cc = (ov.countryCode || "JP").toUpperCase();
  const preset = MANUAL_LOCATION_PRESETS[cc] || null;
  const tz = validateTimezone((ov.timezone || "").trim() || preset?.tz, cc);
  return {
    ip: detectedProfile?.ip || "",
    isp: detectedProfile?.isp || "",
    country: self.COUNTRY_DATA?.[cc]?.name || cc,
    countryCode: cc,
    city: preset?.city || "",
    latitude: preset ? preset.lat : (detectedProfile?.latitude ?? null),
    longitude: preset ? preset.lon : (detectedProfile?.longitude ?? null),
    timezone: tz,
    utcOffset: getUtcOffsetLabel(tz),
    lang: getLangForCountry(cc),
    provider: "manual",
    isManual: true,
    updatedAt: Date.now()
  };
}

async function syncAll(forceIpRefresh = false) {
  const stored = await chrome.storage.local.get(["settings", "profile", "detectedProfile"]);
  const settings = {
    ...DEFAULT_SETTINGS,
    ...(stored.settings || {}),
    identity: { ...DEFAULT_SETTINGS.identity, ...(stored.settings?.identity || {}) },
    manualOverride: { ...DEFAULT_SETTINGS.manualOverride, ...(stored.settings?.manualOverride || {}) },
    proxy: { ...DEFAULT_SETTINGS.proxy, ...(stored.settings?.proxy || {}) }
  };
  if (!settings.identity.seed) {
    settings.identity.seed = generateIdentitySeed();
  }
  cachedProxyAuth = {
    enabled: Boolean(settings.enabled && settings.proxy?.enabled),
    scheme: settings.proxy?.scheme || "socks5",
    username: settings.proxy?.username || "",
    password: settings.proxy?.password || ""
  };
  await applyProxySettings(settings);

  let detectedProfile = stored.detectedProfile || (stored.profile && !stored.profile.isManual ? stored.profile : null);

  if (forceIpRefresh || !detectedProfile || Date.now() - (detectedProfile.updatedAt || 0) > 45000) {
    try {
      detectedProfile = await fetchIpProfile();
    } catch (e) {
      // Keep previous profile if offline
    }
  }

  const profile = applyManualOverride(detectedProfile, settings);

  await chrome.storage.local.set({ settings, profile, detectedProfile });
  await applyWebRTCPolicy(settings);
  await applyDynamicNetworkRules(settings, profile);
  await syncDebuggerTabs(settings, profile);
  return { settings, profile };
}

chrome.debugger.onDetach.addListener((source) => {
  if (source && source.tabId) {
    attachedTabs.delete(source.tabId);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "loading" && tab.url && /^https?:/i.test(tab.url)) {
    chrome.storage.local.get(["settings", "profile"]).then(({ settings, profile }) => {
      const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
      if (merged.enabled && merged.deepEngine) {
        applyDebuggerToTab(tabId, merged, profile);
      }
    });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh-vpn-profile", { periodInMinutes: 1 });
  syncAll(true);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("refresh-vpn-profile", { periodInMinutes: 1 });
  syncAll(true);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "refresh-vpn-profile") {
    syncAll(true);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "GET_STATE") {
    syncAll(false).then(sendResponse);
    return true;
  }
  if (msg && msg.type === "REFRESH_IP") {
    syncAll(true).then(sendResponse);
    return true;
  }
  if (msg && msg.type === "RESET_IDENTITY") {
    chrome.storage.local.get(["settings"]).then(async ({ settings }) => {
      const prev = {
        ...DEFAULT_SETTINGS,
        ...(settings || {}),
        identity: { ...DEFAULT_SETTINGS.identity, ...(settings?.identity || {}) }
      };
      prev.identity.seed = generateIdentitySeed();
      await chrome.storage.local.set({ settings: prev });
      const state = await syncAll(false);
      sendResponse(state);
    });
    return true;
  }
  if (msg && msg.type === "UPDATE_SETTINGS") {
    chrome.storage.local.get(["settings"]).then(async ({ settings }) => {
      const prev = { ...DEFAULT_SETTINGS, ...(settings || {}) };
      const next = { ...prev, ...msg.settings };
      const proxyChanged = Boolean(msg.settings && "proxy" in msg.settings) ||
        (prev.enabled !== next.enabled && Boolean(next.proxy?.enabled));
      await chrome.storage.local.set({ settings: next });
      const state = await syncAll(proxyChanged);
      sendResponse(state);
    });
    return true;
  }
});
