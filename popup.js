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

let currentEnabled = true;
let currentSettings = {};
let currentWhitelist = [];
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
