(() => {
  let cfg = { settings: {}, profile: null };

  function loadFromDataset() {
    try {
      const ds = document.documentElement && document.documentElement.dataset;
      if (ds && ds.vpnShieldCfg) {
        cfg = JSON.parse(ds.vpnShieldCfg);
        delete ds.vpnShieldCfg;
      }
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

  function activeIdentity() {
    loadFromDataset();
    const id = cfg.settings?.identity;
    if (cfg.settings?.enabled && id?.enabled && id?.seed) {
      return id;
    }
    return null;
  }

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function hex64(seed, salt) {
    let out = "";
    for (let i = 0; i < 8; i++) {
      out += hash32(`${seed}:${salt}:${i}`).toString(16).padStart(8, "0");
    }
    return out;
  }

  // Mask patched functions so Function.prototype.toString returns [native code]
  // without exposing .prototype / arguments / caller leaks
  const nativeToStringMap = new WeakMap();
  const origFnToString = Function.prototype.toString;
  function maskNative(fn, name, isCtor = false) {
    const wrapped = isCtor
      ? fn
      : ({ [name](...args) { return fn.apply(this, args); } })[name];
    nativeToStringMap.set(wrapped, `function ${name}() { [native code] }`);
    return wrapped;
  }
  function makeNativeGetter(prop, origGetter, computeFn) {
    const getter = Object.getOwnPropertyDescriptor({
      get [prop]() {
        if (origGetter) {
          const realVal = origGetter.call(this);
          return computeFn.call(this, realVal);
        }
        if (!(this instanceof Navigator)) throw new TypeError("Illegal invocation");
        return computeFn.call(this);
      }
    }, prop).get;
    return maskNative(getter, `get ${prop}`, true);
  }
  const patchedToString = {
    toString() {
      if (nativeToStringMap.has(this)) {
        return nativeToStringMap.get(this);
      }
      return origFnToString.call(this);
    }
  }.toString;
  Function.prototype.toString = maskNative(patchedToString, "toString");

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

  const PatchedDateTimeFormat = new Proxy(OrigDateTimeFormat, {
    apply(target, thisArg, args) {
      return createDateTimeFormat(args[0], args[1]);
    },
    construct(target, args) {
      return createDateTimeFormat(args[0], args[1]);
    }
  });
  function createDateTimeFormat(locales, options) {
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
  Intl.DateTimeFormat = maskNative(PatchedDateTimeFormat, "DateTimeFormat", true);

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
    const Wrapped = new Proxy(OrigCtor, {
      apply(target, thisArg, args) {
        const lang = activeLang();
        const nextLocales = args[0] !== undefined ? args[0] : (lang ? lang.primary : undefined);
        return new target(nextLocales, args[1]);
      },
      construct(target, args) {
        const lang = activeLang();
        const nextLocales = args[0] !== undefined ? args[0] : (lang ? lang.primary : undefined);
        return new target(nextLocales, args[1]);
      }
    });
    Intl[ctorName] = maskNative(Wrapped, ctorName, true);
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
    get: makeNativeGetter("language", origLanguageGetter, (realVal) => {
      const lang = activeLang();
      return lang ? lang.primary : (realVal ?? "en-US");
    })
  });

  Object.defineProperty(Navigator.prototype, "languages", {
    configurable: true,
    get: makeNativeGetter("languages", origLanguagesGetter, (realVal) => {
      const lang = activeLang();
      if (lang) return Object.freeze([...lang.list]);
      return realVal ?? Object.freeze(["en-US", "en"]);
    })
  });

  Object.defineProperty(Navigator.prototype, "connection", {
    configurable: true,
    get: makeNativeGetter("connection", origConnectionGetter, (realVal) => {
      loadFromDataset();
      if (cfg.settings?.enabled && cfg.settings?.hideConnection) return undefined;
      return realVal;
    })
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

  // --- Identity & Fingerprint: Hardware, User-Agent, MediaDevices, Canvas & Audio ---
  const origHardwareConcurrency = Object.getOwnPropertyDescriptor(Navigator.prototype, "hardwareConcurrency")?.get;
  const origDeviceMemory = Object.getOwnPropertyDescriptor(Navigator.prototype, "deviceMemory")?.get;
  const origUserAgentGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent")?.get;
  const origAppVersionGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "appVersion")?.get;
  const origPlatformGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "platform")?.get;
  const origUserAgentDataGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgentData")?.get;

  const HW_TIERS = [
    [4, 8],
    [8, 8],
    [8, 16],
    [12, 16],
    [16, 16]
  ];

  function getHardwareTier(seed) {
    return HW_TIERS[hash32(`${seed}:hw`) % HW_TIERS.length];
  }

  function getUaProfile(osProfile) {
    if (!osProfile || osProfile === "real") return null;
    const rawUa = origUserAgentGetter ? origUserAgentGetter.call(navigator) : "";
    const major = (rawUa.match(/Chrome\/(\d+)/) || [])[1] || "131";
    const fullVer = `${major}.0.0.0`;
    const brands = [
      { brand: "Chromium", version: major },
      { brand: "Google Chrome", version: major },
      { brand: "Not_A Brand", version: "24" }
    ];
    const fullVersionList = [
      { brand: "Chromium", version: fullVer },
      { brand: "Google Chrome", version: fullVer },
      { brand: "Not_A Brand", version: "24.0.0.0" }
    ];
    if (osProfile === "windows") {
      return {
        userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
        platform: "Win32",
        chPlatform: "Windows",
        chPlatformVersion: "15.0.0",
        architecture: "x86",
        brands,
        fullVersionList,
        uaFullVersion: fullVer
      };
    }
    if (osProfile === "macos") {
      return {
        userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
        platform: "MacIntel",
        chPlatform: "macOS",
        chPlatformVersion: "14.5.0",
        architecture: "arm",
        brands,
        fullVersionList,
        uaFullVersion: fullVer
      };
    }
    return null;
  }

  Object.defineProperty(Navigator.prototype, "hardwareConcurrency", {
    configurable: true,
    get: makeNativeGetter("hardwareConcurrency", origHardwareConcurrency, (realVal) => {
      const id = activeIdentity();
      if (id?.spoofHardware) return getHardwareTier(id.seed)[0];
      return realVal ?? 8;
    })
  });

  if (origDeviceMemory) {
    Object.defineProperty(Navigator.prototype, "deviceMemory", {
      configurable: true,
      get: makeNativeGetter("deviceMemory", origDeviceMemory, (realVal) => {
        const id = activeIdentity();
        if (id?.spoofHardware) return getHardwareTier(id.seed)[1];
        return realVal;
      })
    });
  }

  if (origUserAgentGetter) {
    Object.defineProperty(Navigator.prototype, "userAgent", {
      configurable: true,
      get: makeNativeGetter("userAgent", origUserAgentGetter, (realVal) => {
        const id = activeIdentity();
        const ua = id ? getUaProfile(id.osProfile) : null;
        return ua ? ua.userAgent : realVal;
      })
    });
  }

  if (origAppVersionGetter) {
    Object.defineProperty(Navigator.prototype, "appVersion", {
      configurable: true,
      get: makeNativeGetter("appVersion", origAppVersionGetter, (realVal) => {
        const id = activeIdentity();
        const ua = id ? getUaProfile(id.osProfile) : null;
        return ua ? ua.userAgent.replace(/^Mozilla\//, "") : realVal;
      })
    });
  }

  if (origPlatformGetter) {
    Object.defineProperty(Navigator.prototype, "platform", {
      configurable: true,
      get: makeNativeGetter("platform", origPlatformGetter, (realVal) => {
        const id = activeIdentity();
        const ua = id ? getUaProfile(id.osProfile) : null;
        return ua ? ua.platform : realVal;
      })
    });
  }

  if (origUserAgentDataGetter) {
    Object.defineProperty(Navigator.prototype, "userAgentData", {
      configurable: true,
      get: makeNativeGetter("userAgentData", origUserAgentDataGetter, (realVal) => {
        const id = activeIdentity();
        const ua = id ? getUaProfile(id.osProfile) : null;
        if (!ua) return realVal;
        const obj = {
          brands: ua.brands,
          mobile: false,
          platform: ua.chPlatform,
          toJSON: maskNative(() => ({
            brands: ua.brands,
            mobile: false,
            platform: ua.chPlatform
          }), "toJSON"),
          getHighEntropyValues: maskNative(async (hints) => {
            const res = {
              brands: ua.brands,
              mobile: false,
              platform: ua.chPlatform
            };
            if (Array.isArray(hints)) {
              if (hints.includes("architecture")) res.architecture = ua.architecture;
              if (hints.includes("bitness")) res.bitness = "64";
              if (hints.includes("model")) res.model = "";
              if (hints.includes("platformVersion")) res.platformVersion = ua.chPlatformVersion;
              if (hints.includes("uaFullVersion")) res.uaFullVersion = ua.uaFullVersion;
              if (hints.includes("fullVersionList")) res.fullVersionList = ua.fullVersionList;
              if (hints.includes("wow64")) res.wow64 = false;
            }
            return res;
          }, "getHighEntropyValues")
        };
        return obj;
      })
    });
  }

  // Realistic, seeded MediaDevices (not empty/blocked)
  if (typeof MediaDevices !== "undefined" && MediaDevices.prototype.enumerateDevices) {
    const origEnumerate = MediaDevices.prototype.enumerateDevices;
    function makeDeviceInfo(kind, deviceId, groupId, label) {
      const proto = typeof MediaDeviceInfo !== "undefined" ? MediaDeviceInfo.prototype : Object.prototype;
      const info = Object.create(proto);
      Object.defineProperties(info, {
        deviceId: { value: deviceId, enumerable: true },
        kind: { value: kind, enumerable: true },
        label: { value: label, enumerable: true },
        groupId: { value: groupId, enumerable: true },
        toJSON: {
          value: maskNative(() => ({ deviceId, kind, label, groupId }), "toJSON")
        }
      });
      return info;
    }

    MediaDevices.prototype.enumerateDevices = maskNative(async function () {
      const realList = await origEnumerate.call(this);
      const id = activeIdentity();
      if (!id?.spoofMediaDevices) return realList;

      const hasLabels = Array.isArray(realList) && realList.some((d) => d && d.label);
      const micGroup = hex64(id.seed, "micGrp");
      const spkGroup = hex64(id.seed, "spkGrp");
      const camGroup = hex64(id.seed, "camGrp");
      const isMac = id.osProfile === "macos";

      return [
        makeDeviceInfo("audioinput", "default", micGroup, hasLabels ? (isMac ? "Default - MacBook Pro Microphone" : "Default - Microphone Array (Realtek Audio)") : ""),
        makeDeviceInfo("audioinput", hex64(id.seed, "mic1"), micGroup, hasLabels ? (isMac ? "MacBook Pro Microphone (Built-in)" : "Microphone Array (Realtek High Definition Audio)") : ""),
        makeDeviceInfo("videoinput", hex64(id.seed, "cam1"), camGroup, hasLabels ? (isMac ? "FaceTime HD Camera" : "Integrated Webcam (0c45:672e)") : ""),
        makeDeviceInfo("audiooutput", "default", spkGroup, hasLabels ? (isMac ? "Default - MacBook Pro Speakers" : "Default - Speakers (Realtek Audio)") : ""),
        makeDeviceInfo("audiooutput", hex64(id.seed, "spk1"), spkGroup, hasLabels ? (isMac ? "MacBook Pro Speakers (Built-in)" : "Speakers (Realtek High Definition Audio)") : "")
      ];
    }, "enumerateDevices");
  }

  // Deterministic seeded Canvas 2D micro-perturbation (consistent per session Seed)
  function applySeedNoiseToPixels(data, w, h, seed) {
    if (!data || data.length < 16) return;
    const step = Math.max(4, Math.floor((data.length / 4) / 8) * 4);
    for (let i = 0; i < 8; i++) {
      const idx = ((hash32(`${seed}:px:${w}x${h}:${i}`) % Math.floor(data.length / 4)) * 4);
      const ch = hash32(`${seed}:ch:${i}`) % 3;
      const delta = (hash32(`${seed}:d:${i}`) & 1) ? 1 : -1;
      const v = data[idx + ch];
      if (v > 1 && v < 254) {
        data[idx + ch] = v + delta;
      }
      if (idx + step < data.length) {
        // no-op anchor to keep loop predictable
      }
    }
  }

  function makeSeededCanvasCopy(srcCanvas, seed) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    if (!w || !h) return null;
    const copy = document.createElement("canvas");
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(srcCanvas, 0, 0);
    const imgData = OrigGetImageData.call(ctx, 0, 0, w, h);
    applySeedNoiseToPixels(imgData.data, w, h, seed);
    ctx.putImageData(imgData, 0, 0);
    return copy;
  }

  const OrigToDataURL = HTMLCanvasElement.prototype.toDataURL;
  const OrigToBlob = HTMLCanvasElement.prototype.toBlob;
  const OrigGetImageData = CanvasRenderingContext2D.prototype.getImageData;

  HTMLCanvasElement.prototype.toDataURL = maskNative(function (...args) {
    const id = activeIdentity();
    if (id?.spoofFingerprint) {
      try {
        const copy = makeSeededCanvasCopy(this, id.seed);
        if (copy) return OrigToDataURL.apply(copy, args);
      } catch (_) {}
    }
    return OrigToDataURL.apply(this, args);
  }, "toDataURL");

  if (OrigToBlob) {
    HTMLCanvasElement.prototype.toBlob = maskNative(function (cb, ...args) {
      const id = activeIdentity();
      if (id?.spoofFingerprint) {
        try {
          const copy = makeSeededCanvasCopy(this, id.seed);
          if (copy) return OrigToBlob.call(copy, cb, ...args);
        } catch (_) {}
      }
      return OrigToBlob.call(this, cb, ...args);
    }, "toBlob");
  }

  CanvasRenderingContext2D.prototype.getImageData = maskNative(function (sx, sy, sw, sh, settings) {
    const imgData = settings !== undefined
      ? OrigGetImageData.call(this, sx, sy, sw, sh, settings)
      : OrigGetImageData.call(this, sx, sy, sw, sh);
    const id = activeIdentity();
    if (id?.spoofFingerprint && imgData?.data) {
      applySeedNoiseToPixels(imgData.data, sw || 0, sh || 0, id.seed);
    }
    return imgData;
  }, "getImageData");

  // Deterministic seeded AudioBuffer perturbation
  if (typeof AudioBuffer !== "undefined" && AudioBuffer.prototype.getChannelData) {
    const origGetChannelData = AudioBuffer.prototype.getChannelData;
    const taintedAudioBuffers = new WeakSet();
    AudioBuffer.prototype.getChannelData = maskNative(function (channel) {
      const data = origGetChannelData.call(this, channel);
      const id = activeIdentity();
      if (id?.spoofFingerprint && data && data.length > 16 && !taintedAudioBuffers.has(this)) {
        taintedAudioBuffers.add(this);
        for (let i = 0; i < 6; i++) {
          const idx = hash32(`${id.seed}:aud:${data.length}:${i}`) % data.length;
          const sign = (hash32(`${id.seed}:as:${i}`) & 1) ? 1 : -1;
          data[idx] = data[idx] + sign * 1e-7;
        }
      }
      return data;
    }, "getChannelData");
  }

  // Patch Blob-based Web Workers so Worker threads also inherit timezone & language spoofing
  const OrigBlob = window.Blob;
  const OrigCreateObjectURL = URL.createObjectURL.bind(URL);
  const OrigWorker = window.Worker;
  const blobPartsMap = new WeakMap();
  const urlToBlobMap = new Map();

  window.Blob = maskNative(new Proxy(OrigBlob, {
    construct(target, args, newTarget) {
      const b = Reflect.construct(target, args, newTarget);
      const parts = args[0];
      if (Array.isArray(parts) && parts.every((p) => typeof p === "string")) {
        blobPartsMap.set(b, { parts, options: args[1] });
      }
      return b;
    }
  }), "Blob", true);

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

  window.Worker = maskNative(new Proxy(OrigWorker, {
    construct(target, args, newTarget) {
      loadFromDataset();
      const [scriptURL, options] = args;
      if (typeof scriptURL === "string" && urlToBlobMap.has(scriptURL)) {
        const prelude = buildWorkerPrelude();
        if (prelude) {
          const { parts, options: bOpts } = urlToBlobMap.get(scriptURL);
          const patchedBlob = new OrigBlob([prelude, ...parts], bOpts || { type: "application/javascript" });
          const patchedUrl = OrigCreateObjectURL(patchedBlob);
          return Reflect.construct(target, [patchedUrl, options], newTarget);
        }
      }
      return Reflect.construct(target, args, newTarget);
    }
  }), "Worker", true);
})();
