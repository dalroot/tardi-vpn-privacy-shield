(() => {
  if (window.__vpnShieldPatched) return;
  window.__vpnShieldPatched = true;

  let cfg = { settings: {}, profile: null };

  function loadFromDataset() {
    try {
      const raw = document.documentElement && document.documentElement.dataset.vpnShieldCfg;
      if (raw) cfg = JSON.parse(raw);
    } catch (_) {}
  }

  loadFromDataset();
  window.addEventListener("__vpn_shield_cfg", (e) => {
    try {
      if (e && e.detail) cfg = JSON.parse(e.detail);
    } catch (_) {}
  });

  function activeTimezone() {
    loadFromDataset();
    if (cfg.settings?.enabled && cfg.settings?.spoofTimezone && cfg.profile?.timezone) {
      return cfg.profile.timezone;
    }
    return null;
  }

  function activeLang() {
    loadFromDataset();
    if (cfg.settings?.enabled && cfg.settings?.spoofLanguage && cfg.profile?.lang) {
      return cfg.profile.lang;
    }
    return null;
  }

  // Mask patched functions so Function.prototype.toString returns [native code]
  const nativeToStringMap = new WeakMap();
  const origFnToString = Function.prototype.toString;
  function maskNative(fn, name) {
    nativeToStringMap.set(fn, `function ${name}() { [native code] }`);
    return fn;
  }
  Function.prototype.toString = maskNative(function () {
    if (nativeToStringMap.has(this)) {
      return nativeToStringMap.get(this);
    }
    return origFnToString.call(this);
  }, "toString");

  const OrigDateTimeFormat = Intl.DateTimeFormat;
  const origResolvedOptions = OrigDateTimeFormat.prototype.resolvedOptions;
  const origGetTimezoneOffset = Date.prototype.getTimezoneOffset;
  const origDateToString = Date.prototype.toString;
  const origDateToTimeString = Date.prototype.toTimeString;
  const origDateToDateString = Date.prototype.toDateString;
  const origToLocaleString = Date.prototype.toLocaleString;
  const origToLocaleDateString = Date.prototype.toLocaleDateString;
  const origToLocaleTimeString = Date.prototype.toLocaleTimeString;

  function getTzParts(date, timeZone) {
    const fmt = new OrigDateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "shortOffset"
    });
    const parts = {};
    for (const p of fmt.formatToParts(date)) {
      parts[p.type] = p.value;
    }
    let longName = "";
    try {
      const longFmt = new OrigDateTimeFormat("en-US", { timeZone, timeZoneName: "long" });
      longName = longFmt.formatToParts(date).find((p) => p.type === "timeZoneName")?.value || "";
    } catch (_) {}
    return { parts, longName };
  }

  function formatGmtOffset(shortOffset) {
    if (!shortOffset || shortOffset === "GMT" || shortOffset === "UTC") return "GMT+0000";
    const m = shortOffset.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?(?::?(\d{2}))?$/);
    if (!m) return "GMT+0000";
    const hh = m[2].padStart(2, "0");
    const mm = (m[3] || "00").padStart(2, "0");
    return `GMT${m[1]}${hh}${mm}`;
  }

  function computeOffsetMinutes(date, timeZone) {
    try {
      const fmt = new OrigDateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "shortOffset"
      });
      const tzPart = fmt.formatToParts(date).find((p) => p.type === "timeZoneName");
      if (!tzPart) return origGetTimezoneOffset.call(date);
      const val = tzPart.value;
      if (val === "GMT" || val === "UTC") return 0;
      const m = val.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?(?::?(\d{2}))?$/);
      if (!m) return origGetTimezoneOffset.call(date);
      const sign = m[1] === "+" ? -1 : 1;
      const hours = parseInt(m[2], 10);
      const mins = parseInt(m[3] || "0", 10);
      const secs = parseInt(m[4] || "0", 10);
      return sign * (hours * 60 + mins + secs / 60);
    } catch (_) {
      return origGetTimezoneOffset.call(date);
    }
  }

  const explicitTzInstances = new WeakSet();
  const explicitLocaleInstances = new WeakSet();

  function PatchedDateTimeFormat(locales, options) {
    const tz = activeTimezone();
    const lang = activeLang();
    const hasExplicitLocale = locales !== undefined;
    const hasExplicitTz = Boolean(options && options.timeZone);
    const nextLocales = hasExplicitLocale ? locales : (lang ? lang.primary : undefined);
    const nextOptions = options ? { ...options } : {};
    if (tz && !hasExplicitTz) {
      nextOptions.timeZone = tz;
    }
    const inst = new OrigDateTimeFormat(nextLocales, nextOptions);
    if (hasExplicitTz) explicitTzInstances.add(inst);
    if (hasExplicitLocale) explicitLocaleInstances.add(inst);
    return inst;
  }
  PatchedDateTimeFormat.prototype = OrigDateTimeFormat.prototype;
  PatchedDateTimeFormat.supportedLocalesOf = OrigDateTimeFormat.supportedLocalesOf.bind(OrigDateTimeFormat);
  Intl.DateTimeFormat = maskNative(PatchedDateTimeFormat, "DateTimeFormat");

  Intl.DateTimeFormat.prototype.resolvedOptions = maskNative(function () {
    const res = origResolvedOptions.call(this);
    const tz = activeTimezone();
    const lang = activeLang();
    if (tz && !explicitTzInstances.has(this)) res.timeZone = tz;
    if (lang && !explicitLocaleInstances.has(this)) res.locale = lang.primary;
    return res;
  }, "resolvedOptions");

  // Patch other Intl constructors so default locale matches VPN country
  for (const ctorName of ["NumberFormat", "RelativeTimeFormat", "PluralRules", "Collator", "ListFormat"]) {
    const OrigCtor = Intl[ctorName];
    if (!OrigCtor) continue;
    const Wrapped = maskNative(function (locales, options) {
      const lang = activeLang();
      const nextLocales = locales !== undefined ? locales : (lang ? lang.primary : undefined);
      return new OrigCtor(nextLocales, options);
    }, ctorName);
    Wrapped.prototype = OrigCtor.prototype;
    if (OrigCtor.supportedLocalesOf) {
      Wrapped.supportedLocalesOf = OrigCtor.supportedLocalesOf.bind(OrigCtor);
    }
    Intl[ctorName] = Wrapped;
  }

  Date.prototype.getTimezoneOffset = maskNative(function () {
    const tz = activeTimezone();
    if (!tz || isNaN(this.getTime())) return origGetTimezoneOffset.call(this);
    return computeOffsetMinutes(this, tz);
  }, "getTimezoneOffset");

  Date.prototype.toDateString = maskNative(function () {
    const tz = activeTimezone();
    if (!tz || isNaN(this.getTime())) return origDateToDateString.call(this);
    const { parts } = getTzParts(this, tz);
    return `${parts.weekday} ${parts.month} ${parts.day} ${parts.year}`;
  }, "toDateString");

  Date.prototype.toTimeString = maskNative(function () {
    const tz = activeTimezone();
    if (!tz || isNaN(this.getTime())) return origDateToTimeString.call(this);
    const { parts, longName } = getTzParts(this, tz);
    const hour = parts.hour === "24" ? "00" : parts.hour;
    const gmt = formatGmtOffset(parts.timeZoneName);
    return `${hour}:${parts.minute}:${parts.second} ${gmt}${longName ? ` (${longName})` : ""}`;
  }, "toTimeString");

  Date.prototype.toString = maskNative(function () {
    const tz = activeTimezone();
    if (!tz || isNaN(this.getTime())) return origDateToString.call(this);
    return `${this.toDateString()} ${this.toTimeString()}`;
  }, "toString");

  Date.prototype.toLocaleString = maskNative(function (locales, options) {
    const tz = activeTimezone();
    const lang = activeLang();
    const nextLocales = locales !== undefined ? locales : (lang ? lang.primary : undefined);
    const nextOptions = options ? { ...options } : {};
    if (tz && !nextOptions.timeZone) nextOptions.timeZone = tz;
    return origToLocaleString.call(this, nextLocales, nextOptions);
  }, "toLocaleString");

  Date.prototype.toLocaleDateString = maskNative(function (locales, options) {
    const tz = activeTimezone();
    const lang = activeLang();
    const nextLocales = locales !== undefined ? locales : (lang ? lang.primary : undefined);
    const nextOptions = options ? { ...options } : {};
    if (tz && !nextOptions.timeZone) nextOptions.timeZone = tz;
    return origToLocaleDateString.call(this, nextLocales, nextOptions);
  }, "toLocaleDateString");

  Date.prototype.toLocaleTimeString = maskNative(function (locales, options) {
    const tz = activeTimezone();
    const lang = activeLang();
    const nextLocales = locales !== undefined ? locales : (lang ? lang.primary : undefined);
    const nextOptions = options ? { ...options } : {};
    if (tz && !nextOptions.timeZone) nextOptions.timeZone = tz;
    return origToLocaleTimeString.call(this, nextLocales, nextOptions);
  }, "toLocaleTimeString");

  const origLanguageGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "language")?.get;
  const origLanguagesGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "languages")?.get;
  const origConnectionGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "connection")?.get;

  Object.defineProperty(Navigator.prototype, "language", {
    configurable: true,
    get: maskNative(function () {
      const lang = activeLang();
      return lang ? lang.primary : (origLanguageGetter ? origLanguageGetter.call(this) : "en-US");
    }, "get language")
  });

  Object.defineProperty(Navigator.prototype, "languages", {
    configurable: true,
    get: maskNative(function () {
      const lang = activeLang();
      if (lang) return Object.freeze([...lang.list]);
      return origLanguagesGetter ? origLanguagesGetter.call(this) : Object.freeze(["en-US", "en"]);
    }, "get languages")
  });

  Object.defineProperty(Navigator.prototype, "connection", {
    configurable: true,
    get: maskNative(function () {
      loadFromDataset();
      if (cfg.settings?.enabled && cfg.settings?.hideConnection) return undefined;
      return origConnectionGetter ? origConnectionGetter.call(this) : undefined;
    }, "get connection")
  });

  if (Navigator.prototype.getBattery) {
    const origGetBattery = Navigator.prototype.getBattery;
    Navigator.prototype.getBattery = maskNative(function () {
      loadFromDataset();
      if (cfg.settings?.enabled && cfg.settings?.hideConnection) {
        return Promise.reject(new DOMException("Battery Status API is disabled", "NotAllowedError"));
      }
      return origGetBattery.call(this);
    }, "getBattery");
  }

  if (navigator.geolocation) {
    const origGetCurrentPosition = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    const origWatchPosition = navigator.geolocation.watchPosition.bind(navigator.geolocation);
    const origClearWatch = navigator.geolocation.clearWatch.bind(navigator.geolocation);
    let syntheticWatchId = 900000;
    const syntheticWatches = new Set();

    function makeGeoPos() {
      return {
        coords: {
          latitude: cfg.profile.latitude,
          longitude: cfg.profile.longitude,
          accuracy: 150,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null
        },
        timestamp: Date.now()
      };
    }

    navigator.geolocation.getCurrentPosition = maskNative(function (success, error, options) {
      loadFromDataset();
      if (cfg.settings?.enabled && cfg.settings?.spoofGeolocation && cfg.profile?.latitude != null) {
        if (typeof success === "function") setTimeout(() => success(makeGeoPos()), 10);
        return;
      }
      return origGetCurrentPosition(success, error, options);
    }, "getCurrentPosition");

    navigator.geolocation.watchPosition = maskNative(function (success, error, options) {
      loadFromDataset();
      if (cfg.settings?.enabled && cfg.settings?.spoofGeolocation && cfg.profile?.latitude != null) {
        const id = ++syntheticWatchId;
        syntheticWatches.add(id);
        if (typeof success === "function") setTimeout(() => {
          if (syntheticWatches.has(id)) success(makeGeoPos());
        }, 10);
        return id;
      }
      return origWatchPosition(success, error, options);
    }, "watchPosition");

    navigator.geolocation.clearWatch = maskNative(function (id) {
      if (syntheticWatches.has(id)) {
        syntheticWatches.delete(id);
        return;
      }
      return origClearWatch(id);
    }, "clearWatch");
  }

  // Patch Blob-based Web Workers so Worker threads also inherit timezone & language spoofing
  const OrigBlob = window.Blob;
  const OrigCreateObjectURL = URL.createObjectURL.bind(URL);
  const OrigWorker = window.Worker;
  const blobPartsMap = new WeakMap();
  const urlToBlobMap = new Map();

  window.Blob = maskNative(function (parts, options) {
    const b = new OrigBlob(parts, options);
    if (Array.isArray(parts) && parts.every((p) => typeof p === "string")) {
      blobPartsMap.set(b, { parts, options });
    }
    return b;
  }, "Blob");
  window.Blob.prototype = OrigBlob.prototype;

  URL.createObjectURL = maskNative(function (obj) {
    const url = OrigCreateObjectURL(obj);
    if (blobPartsMap.has(obj)) {
      urlToBlobMap.set(url, blobPartsMap.get(obj));
    }
    return url;
  }, "createObjectURL");

  function buildWorkerPrelude() {
    const tz = activeTimezone();
    const lang = activeLang();
    if (!tz && !lang) return "";
    return `;(() => {
      const __tz = ${JSON.stringify(tz)};
      const __lang = ${JSON.stringify(lang)};
      const _OrigDTF = Intl.DateTimeFormat;
      const _origRes = _OrigDTF.prototype.resolvedOptions;
      const _origOff = Date.prototype.getTimezoneOffset;
      const _origStr = Date.prototype.toString;
      if (__tz || __lang) {
        const _Wrapped = function(l, o) {
          const nl = l !== undefined ? l : (__lang ? __lang.primary : undefined);
          const no = o ? { ...o } : {};
          if (__tz && !no.timeZone) no.timeZone = __tz;
          return new _OrigDTF(nl, no);
        };
        _Wrapped.prototype = _OrigDTF.prototype;
        _Wrapped.supportedLocalesOf = _OrigDTF.supportedLocalesOf.bind(_OrigDTF);
        Intl.DateTimeFormat = _Wrapped;
        Intl.DateTimeFormat.prototype.resolvedOptions = function() {
          const r = _origRes.call(this);
          if (__tz) r.timeZone = __tz;
          if (__lang) r.locale = __lang.primary;
          return r;
        };
      }
      if (__tz) {
        Date.prototype.getTimezoneOffset = function() {
          try {
            const p = new _OrigDTF("en-US", { timeZone: __tz, timeZoneName: "shortOffset" })
              .formatToParts(this).find(x => x.type === "timeZoneName");
            if (!p || p.value === "GMT" || p.value === "UTC") return 0;
            const m = p.value.match(/^GMT([+-])(\\d{1,2})(?::?(\\d{2}))?(?::?(\\d{2}))?$/);
            if (!m) return _origOff.call(this);
            return (m[1] === "+" ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || "0", 10) + parseInt(m[4] || "0", 10) / 60);
          } catch (_) { return _origOff.call(this); }
        };
        Date.prototype.toString = function() {
          try {
            const fmt = new _OrigDTF("en-US", {
              timeZone: __tz, weekday: "short", month: "short", day: "2-digit",
              year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
              hour12: false, timeZoneName: "shortOffset"
            });
            const mp = {};
            for (const x of fmt.formatToParts(this)) mp[x.type] = x.value;
            const ln = new _OrigDTF("en-US", { timeZone: __tz, timeZoneName: "long" })
              .formatToParts(this).find(x => x.type === "timeZoneName")?.value || "";
            const m = (mp.timeZoneName || "").match(/^GMT([+-])(\\d{1,2})(?::?(\\d{2}))?(?::?(\\d{2}))?$/);
            const gmt = m ? ("GMT" + m[1] + m[2].padStart(2, "0") + (m[3] || "00").padStart(2, "0")) : "GMT+0000";
            const hr = mp.hour === "24" ? "00" : mp.hour;
            return mp.weekday + " " + mp.month + " " + mp.day + " " + mp.year + " " + hr + ":" + mp.minute + ":" + mp.second + " " + gmt + (ln ? " (" + ln + ")" : "");
          } catch (_) { return _origStr.call(this); }
        };
      }
      if (__lang && typeof WorkerNavigator !== "undefined") {
        Object.defineProperty(WorkerNavigator.prototype, "language", { configurable: true, get: () => __lang.primary });
        Object.defineProperty(WorkerNavigator.prototype, "languages", { configurable: true, get: () => Object.freeze([...__lang.list]) });
      }
    })();\n`;
  }

  window.Worker = maskNative(function (scriptURL, options) {
    loadFromDataset();
    if (typeof scriptURL === "string" && urlToBlobMap.has(scriptURL)) {
      const prelude = buildWorkerPrelude();
      if (prelude) {
        const { parts, options: bOpts } = urlToBlobMap.get(scriptURL);
        const patchedBlob = new OrigBlob([prelude, ...parts], bOpts || { type: "application/javascript" });
        const patchedUrl = OrigCreateObjectURL(patchedBlob);
        return new OrigWorker(patchedUrl, options);
      }
    }
    return new OrigWorker(scriptURL, options);
  }, "Worker");
  window.Worker.prototype = OrigWorker.prototype;
})();
