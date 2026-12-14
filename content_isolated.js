(() => {
  function publish(data) {
    const next = data ? { ...data } : {};
    const wl = next.settings && Array.isArray(next.settings.whitelist) ? next.settings.whitelist : [];
    const host = (location.hostname || "").toLowerCase();
    if (host && wl.some((d) => host === d || host.endsWith("." + d))) {
      next.settings = { ...(next.settings || {}), enabled: false };
    }
    const payload = JSON.stringify(next);
    if (document.documentElement) {
      document.documentElement.dataset.vpnShieldCfg = payload;
    }
    window.dispatchEvent(new CustomEvent("__vpn_shield_cfg", { detail: payload }));
  }

  chrome.storage.local.get(["settings", "profile"]).then((data) => {
    publish(data);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.settings || changes.profile)) {
      chrome.storage.local.get(["settings", "profile"]).then(publish);
    }
  });
})();
