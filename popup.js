const TOGGLE_KEYS = [
  "blockWebRTC",
  "spoofTimezone",
  "spoofLanguage",
  "spoofGeolocation",
  "hideConnection",
  "blockTrackers",
  "stripHeaders",
  "deepEngine"
];

const OVERRIDE_DEFAULT_TZ = {
  JP: "Asia/Tokyo",
  NL: "Europe/Amsterdam",
  US: "America/New_York",
  GB: "Europe/London",
  DE: "Europe/Berlin",
  FR: "Europe/Paris",
  SG: "Asia/Singapore",
  CA: "America/Toronto",
  AU: "Australia/Sydney",
  KR: "Asia/Seoul",
  HK: "Asia/Hong_Kong",
  CH: "Europe/Zurich",
  SE: "Europe/Stockholm",
  FI: "Europe/Helsinki",
  TR: "Europe/Istanbul",
  AE: "Asia/Dubai"
};

let currentEnabled = true;
let currentSettings = {};
let currentWhitelist = [];
let selectedScheme = "socks5";
let activeHost = "";
let lastIp = "";

function formatRelativeTime(ts) {
  if (!ts) return "Checking...";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 10) return "Synced just now";
  if (sec < 60) return `Synced ${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `Synced ${min}m ago`;
  return `Synced ${Math.floor(min / 60)}h ago`;
}

function renderBypassButton() {
  const btn = document.getElementById("siteBypassBtn");
  const label = document.getElementById("siteBypassLabel");
  if (!activeHost) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  const isBypassed = currentWhitelist.includes(activeHost);
  btn.classList.toggle("active", isBypassed);
  label.textContent = isBypassed ? `Trusted: ${activeHost}` : `Trust ${activeHost}`;
}

function renderState(state) {
  if (!state) return;
  const { settings, profile } = state;
  currentSettings = settings || {};
  currentEnabled = Boolean(currentSettings.enabled);
  currentWhitelist = Array.isArray(currentSettings.whitelist) ? currentSettings.whitelist : [];

  const powerBtn = document.getElementById("powerBtn");
  const statusBadge = document.getElementById("statusBadge");
  const statusText = document.getElementById("statusText");
  const footerDot = document.getElementById("footerDot");

  const cc = (profile?.countryCode || "").toLowerCase();
  const ccUpper = cc.toUpperCase();

  if (currentEnabled) {
    powerBtn.className = "tardi-toggle on";
    statusBadge.className = "status-pill on";
    statusText.textContent = ccUpper ? `Protected • Blended with ${ccUpper}` : "Protected • Blended";
    footerDot.className = "footer-dot";
  } else {
    powerBtn.className = "tardi-toggle off";
    statusBadge.className = "status-pill off";
    statusText.textContent = "Paused • Click TARDI";
    footerDot.className = "footer-dot off";
  }

  let activeCount = 0;
  document.querySelectorAll(".tile[data-key]").forEach((tile) => {
    const key = tile.dataset.key;
    const on = Boolean(currentSettings[key]);
    if (currentEnabled && on) activeCount++;
    tile.classList.toggle("active", on);
    tile.classList.toggle("disabled", !currentEnabled);
    tile.setAttribute("aria-pressed", String(on));
  });
  document.getElementById("shieldCount").textContent = `${activeCount}/${TOGGLE_KEYS.length}`;

  const flagBadgeImg = document.getElementById("flagBadgeImg");
  if (cc) {
    flagBadgeImg.src = chrome.runtime.getURL(`vendor/flag-icons/flags/4x3/${cc}.svg`);
    flagBadgeImg.hidden = false;
  } else {
    flagBadgeImg.hidden = true;
  }

  document.getElementById("ccBadge").textContent = cc ? cc.toUpperCase() : "--";
  document.getElementById("locVal").textContent = profile
    ? `${profile.city ? profile.city + ", " : ""}${profile.country || profile.countryCode || "Unknown"}`
    : "Unavailable";

  lastIp = profile?.ip || "";
  document.getElementById("ipVal").textContent = lastIp || "Unavailable";
  document.getElementById("ispVal").textContent = profile?.isp || "";

  document.getElementById("tzVal").textContent = profile?.timezone || "Unavailable";
  document.getElementById("tzVal").title = profile?.timezone || "";
  document.getElementById("utcVal").textContent = profile?.utcOffset || "";
  document.getElementById("langVal").textContent = profile?.lang?.primary || "en-US";
  document.getElementById("updatedVal").textContent = formatRelativeTime(profile?.updatedAt);

  renderBypassButton();
  renderOverrideState();
  renderProxyState();
  renderIdentityState();
}

function renderOverrideState() {
  const ov = currentSettings.manualOverride || {};
  const pill = document.getElementById("overrideStatusPill");
  const resetBtn = document.getElementById("overrideResetBtn");
  const active = Boolean(currentEnabled && ov.enabled);

  if (active) {
    pill.textContent = `Manual • ${(ov.countryCode || "JP").toUpperCase()}`;
    pill.className = "proxy-pill on";
    resetBtn.disabled = false;
  } else {
    pill.textContent = ov.enabled && !currentEnabled ? "Paused" : "Auto (IP)";
    pill.className = "proxy-pill";
    resetBtn.disabled = !ov.enabled;
  }

  const countryEl = document.getElementById("overrideCountry");
  const tzEl = document.getElementById("overrideTz");
  const cc = (ov.countryCode || "JP").toUpperCase();
  if (!countryEl.matches(":focus") && OVERRIDE_DEFAULT_TZ[cc]) {
    countryEl.value = cc;
  }
  if (!tzEl.matches(":focus")) {
    tzEl.value = ov.timezone || OVERRIDE_DEFAULT_TZ[cc] || "Asia/Tokyo";
  }
}

function renderIdentityState() {
  const id = currentSettings.identity || {};
  const pill = document.getElementById("identityStatusPill");
  const seedEl = document.getElementById("identitySeedVal");
  const seed = id.seed || "--------";
  const os = id.osProfile || "real";
  const active = Boolean(currentEnabled && id.enabled);

  pill.textContent = active ? `${os === "real" ? "Real" : os === "windows" ? "Win" : "Mac"} • #${seed.slice(0, 6)}` : "Paused";
  pill.className = active ? "proxy-pill on" : "proxy-pill";
  seedEl.textContent = `#${seed}`;

  document.querySelectorAll(".os-btn[data-os]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.os === os);
  });

  document.querySelectorAll(".id-chip[data-idkey]").forEach((chip) => {
    const key = chip.dataset.idkey;
    chip.classList.toggle("active", Boolean(id[key]));
  });
}

function updateSchemeUI(scheme) {
  selectedScheme = ["socks5", "https", "http"].includes(scheme) ? scheme : "socks5";
  document.querySelectorAll(".scheme-btn[data-scheme]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.scheme === selectedScheme);
  });
  const isSocks = selectedScheme === "socks5";
  document.getElementById("proxyAuthRow").hidden = isSocks;
  document.getElementById("proxyHint").textContent = isSocks
    ? "For local V2Ray/Xray (127.0.0.1:10808). Chrome SOCKS5 has no auth."
    : "Encrypted/Auth proxy supported via Chrome WebRequest.";
}

function renderProxyState() {
  const p = currentSettings.proxy || {};
  const pill = document.getElementById("proxyStatusPill");
  const disconnectBtn = document.getElementById("proxyDisconnectBtn");
  const active = Boolean(currentEnabled && p.enabled && p.host && p.port);

  if (active) {
    pill.textContent = `${(p.scheme || "socks5").toUpperCase()} • ${p.host}:${p.port}`;
    pill.className = "proxy-pill on";
    disconnectBtn.disabled = false;
  } else {
    pill.textContent = p.enabled && !currentEnabled ? "Paused" : "Off";
    pill.className = "proxy-pill";
    disconnectBtn.disabled = !p.enabled;
  }

  updateSchemeUI(p.scheme || "socks5");
  const hostEl = document.getElementById("proxyHost");
  const portEl = document.getElementById("proxyPort");
  const userEl = document.getElementById("proxyUser");
  const passEl = document.getElementById("proxyPass");
  if (!hostEl.matches(":focus")) hostEl.value = p.host || "127.0.0.1";
  if (!portEl.matches(":focus")) portEl.value = p.port || 10808;
  if (!userEl.matches(":focus")) userEl.value = p.username || "";
  if (!passEl.matches(":focus")) passEl.value = p.password || "";
}

document.addEventListener("DOMContentLoaded", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs?.[0]?.url || "";
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        activeHost = parsed.hostname.toLowerCase();
      }
    } catch (_) {}
    renderBypassButton();
  });

  chrome.runtime.sendMessage({ type: "GET_STATE" }, renderState);

  document.getElementById("powerBtn").addEventListener("click", () => {
    chrome.runtime.sendMessage(
      { type: "UPDATE_SETTINGS", settings: { enabled: !currentEnabled } },
      renderState
    );
  });

  document.querySelectorAll(".tile[data-key]").forEach((tile) => {
    tile.addEventListener("click", () => {
      if (!currentEnabled) return;
      const key = tile.dataset.key;
      const nextVal = !Boolean(currentSettings[key]);
      chrome.runtime.sendMessage(
        { type: "UPDATE_SETTINGS", settings: { [key]: nextVal } },
        renderState
      );
    });
  });

  document.getElementById("modulesTrigger").addEventListener("click", () => {
    const card = document.getElementById("modulesCard");
    const trigger = document.getElementById("modulesTrigger");
    const isOpen = card.classList.toggle("open");
    trigger.setAttribute("aria-expanded", String(isOpen));
  });

  document.getElementById("overrideTrigger").addEventListener("click", () => {
    const card = document.getElementById("overrideCard");
    const trigger = document.getElementById("overrideTrigger");
    const isOpen = card.classList.toggle("open");
    trigger.setAttribute("aria-expanded", String(isOpen));
  });

  document.getElementById("overrideCountry").addEventListener("change", (e) => {
    const cc = e.target.value;
    const tzEl = document.getElementById("overrideTz");
    if (OVERRIDE_DEFAULT_TZ[cc]) {
      tzEl.value = OVERRIDE_DEFAULT_TZ[cc];
    }
  });

  document.getElementById("overrideApplyBtn").addEventListener("click", () => {
    const countryCode = document.getElementById("overrideCountry").value || "JP";
    const timezone = document.getElementById("overrideTz").value.trim() || OVERRIDE_DEFAULT_TZ[countryCode] || "Asia/Tokyo";
    chrome.runtime.sendMessage(
      {
        type: "UPDATE_SETTINGS",
        settings: {
          enabled: true,
          manualOverride: {
            enabled: true,
            countryCode,
            timezone
          }
        }
      },
      renderState
    );
  });

  document.getElementById("overrideResetBtn").addEventListener("click", () => {
    const prev = currentSettings.manualOverride || {};
    chrome.runtime.sendMessage(
      {
        type: "UPDATE_SETTINGS",
        settings: {
          manualOverride: { ...prev, enabled: false }
        }
      },
      renderState
    );
  });

  document.getElementById("proxyTrigger").addEventListener("click", () => {
    const card = document.getElementById("proxyCard");
    const trigger = document.getElementById("proxyTrigger");
    const isOpen = card.classList.toggle("open");
    trigger.setAttribute("aria-expanded", String(isOpen));
  });

  document.getElementById("identityTrigger").addEventListener("click", () => {
    const card = document.getElementById("identityCard");
    const trigger = document.getElementById("identityTrigger");
    const isOpen = card.classList.toggle("open");
    trigger.setAttribute("aria-expanded", String(isOpen));
  });

  document.querySelectorAll(".os-btn[data-os]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prev = currentSettings.identity || {};
      chrome.runtime.sendMessage(
        {
          type: "UPDATE_SETTINGS",
          settings: {
            identity: { ...prev, enabled: true, osProfile: btn.dataset.os }
          }
        },
        renderState
      );
    });
  });

  document.querySelectorAll(".id-chip[data-idkey]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.idkey;
      const prev = currentSettings.identity || {};
      chrome.runtime.sendMessage(
        {
          type: "UPDATE_SETTINGS",
          settings: {
            identity: { ...prev, enabled: true, [key]: !Boolean(prev[key]) }
          }
        },
        renderState
      );
    });
  });

  document.getElementById("resetIdentityBtn").addEventListener("click", () => {
    const btn = document.getElementById("resetIdentityBtn");
    btn.disabled = true;
    btn.textContent = "Resetting...";
    chrome.runtime.sendMessage({ type: "RESET_IDENTITY" }, (state) => {
      renderState(state);
      btn.disabled = false;
      btn.textContent = "Reset Identity";
    });
  });

  document.querySelectorAll(".scheme-btn[data-scheme]").forEach((btn) => {
    btn.addEventListener("click", () => updateSchemeUI(btn.dataset.scheme));
  });

  document.getElementById("proxyConnectBtn").addEventListener("click", () => {
    const host = document.getElementById("proxyHost").value.trim();
    const port = Number(document.getElementById("proxyPort").value);
    const username = document.getElementById("proxyUser").value.trim();
    const password = document.getElementById("proxyPass").value;
    if (!host || !port || port < 1 || port > 65535) return;

    const btn = document.getElementById("proxyConnectBtn");
    btn.disabled = true;
    btn.textContent = "Connecting...";
    chrome.runtime.sendMessage(
      {
        type: "UPDATE_SETTINGS",
        settings: {
          enabled: true,
          proxy: {
            enabled: true,
            scheme: selectedScheme,
            host,
            port,
            username,
            password
          }
        }
      },
      (state) => {
        renderState(state);
        btn.disabled = false;
        btn.textContent = "Connect & Sync IP";
      }
    );
  });

  document.getElementById("proxyDisconnectBtn").addEventListener("click", () => {
    const prev = currentSettings.proxy || {};
    chrome.runtime.sendMessage(
      {
        type: "UPDATE_SETTINGS",
        settings: {
          proxy: { ...prev, enabled: false }
        }
      },
      renderState
    );
  });

  document.getElementById("copyIpBtn").addEventListener("click", () => {
    if (!lastIp) return;
    navigator.clipboard.writeText(lastIp).then(() => {
      const el = document.getElementById("ipVal");
      el.textContent = "Copied!";
      setTimeout(() => {
        el.textContent = lastIp;
      }, 900);
    });
  });

  document.getElementById("siteBypassBtn").addEventListener("click", () => {
    if (!activeHost) return;
    const exists = currentWhitelist.includes(activeHost);
    const nextList = exists
      ? currentWhitelist.filter((h) => h !== activeHost)
      : [...currentWhitelist, activeHost];
    chrome.runtime.sendMessage(
      { type: "UPDATE_SETTINGS", settings: { whitelist: nextList } },
      renderState
    );
  });

  const refreshBtn = document.getElementById("refreshBtn");
  refreshBtn.addEventListener("click", () => {
    refreshBtn.disabled = true;
    refreshBtn.classList.add("spinning");
    chrome.runtime.sendMessage({ type: "REFRESH_IP" }, (state) => {
      renderState(state);
      refreshBtn.disabled = false;
      refreshBtn.classList.remove("spinning");
    });
  });
});
