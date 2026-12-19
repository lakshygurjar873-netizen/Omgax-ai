export interface LiveClientContext {
  isoTimestamp: string;
  timezone: string;
  locale: string;
  localDate: string;
  localTime: string;
  weekday: string;
  online?: boolean;
  connectionType?: string;
  batteryPercent?: number;
  batteryCharging?: boolean;
  geo?: {
    latitude: number;
    longitude: number;
    accuracyM?: number;
  };
  geoPermissionState?: 'granted' | 'prompt' | 'denied' | 'unsupported';
}

export function sanitizeLiveClientContext(raw: unknown, nowMs: number = Date.now()): LiveClientContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const parsedMs = typeof obj.isoTimestamp === 'string' ? Date.parse(obj.isoTimestamp) : NaN;
  const maxClockDriftMs = 24 * 60 * 60 * 1000;
  const isoTimestamp =
    typeof obj.isoTimestamp === 'string' &&
    !Number.isNaN(parsedMs) &&
    Math.abs(nowMs - parsedMs) <= maxClockDriftMs
      ? obj.isoTimestamp
      : undefined;
  const timezone = typeof obj.timezone === 'string' && obj.timezone.trim().length > 0 && obj.timezone.length <= 80
    ? obj.timezone.trim()
    : undefined;
  if (!isoTimestamp || !timezone) return undefined;

  // Validate IANA timezone cleanly
  try {
    Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(isoTimestamp));
  } catch {
    return undefined;
  }

  const locale = typeof obj.locale === 'string' && obj.locale.trim().length <= 32
    ? obj.locale.trim()
    : 'en-IN';
  const localDate = typeof obj.localDate === 'string' ? obj.localDate.slice(0, 80) : '';
  const localTime = typeof obj.localTime === 'string' ? obj.localTime.slice(0, 40) : '';
  const weekday = typeof obj.weekday === 'string' ? obj.weekday.slice(0, 32) : '';

  const result: LiveClientContext = {
    isoTimestamp,
    timezone,
    locale,
    localDate,
    localTime,
    weekday,
  };

  if (typeof obj.online === 'boolean') result.online = obj.online;
  if (typeof obj.connectionType === 'string' && obj.connectionType.length <= 24) {
    result.connectionType = obj.connectionType;
  }
  if (typeof obj.batteryPercent === 'number' && Number.isFinite(obj.batteryPercent) && obj.batteryPercent >= 0 && obj.batteryPercent <= 100) {
    result.batteryPercent = Math.round(obj.batteryPercent);
  }
  if (typeof obj.batteryCharging === 'boolean') result.batteryCharging = obj.batteryCharging;

  if (
    obj.geoPermissionState === 'granted' ||
    obj.geoPermissionState === 'prompt' ||
    obj.geoPermissionState === 'denied' ||
    obj.geoPermissionState === 'unsupported'
  ) {
    result.geoPermissionState = obj.geoPermissionState;
  }

  if (obj.geo && typeof obj.geo === 'object') {
    const g = obj.geo as Record<string, unknown>;
    if (
      typeof g.latitude === 'number' && Number.isFinite(g.latitude) && g.latitude >= -90 && g.latitude <= 90 &&
      typeof g.longitude === 'number' && Number.isFinite(g.longitude) && g.longitude >= -180 && g.longitude <= 180
    ) {
      result.geo = {
        latitude: Number(g.latitude.toFixed(4)),
        longitude: Number(g.longitude.toFixed(4)),
        ...(typeof g.accuracyM === 'number' && Number.isFinite(g.accuracyM) && g.accuracyM >= 0
          ? { accuracyM: Math.round(g.accuracyM) }
          : {}),
      };
    }
  }

  return result;
}

export function isLiveClockTimeQuery(query: string): boolean {
  return /\b(?:what(?:'s|\s+is)\s+the\s+(?:current\s+)?time|what\s+time\s+is\s+it(?:\s+right\s+now)?|tell\s+me\s+the\s+(?:current\s+)?time|current\s+time(?:\s+right\s+now)?|time\s+right\s+now|time\s+kya\s+(?:hua|hai|ho\s+raha)|abhi\s+(?:kitne\s+baje|kya\s+time|samay\s+kya)|kitne\s+baje\s+hain?|samay\s+kya\s+(?:hai|hua)|aaj\s+(?:ki\s+tarikh|kaun\s+sa\s+din|kya\s+din|date\s+kya)|what\s+day\s+is\s+it|what(?:'s|\s+is)\s+today'?s?\s+date|current\s+date)\b|(?:अभी\s*(?:कितने\s*बजे|क्या\s*समय|क्या\s*टाइम)|कितने\s*बजे\s*हैं|समय\s*क्या\s*(?:है|हुआ)|टाइम\s*क्या\s*(?:है|हुआ)|आज\s*(?:की\s*तारीख|कौन\s*सा\s*दिन|क्या\s*दिन|तारीख\s*क्या))/iu.test(
    query
  );
}

export function formatLiveClockForTimezone(
  date: Date,
  timeZone: string,
  locale = 'en-IN'
): { localDate: string; localTime: string; weekday: string } {
  const localDate = new Intl.DateTimeFormat(locale, {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  const localTime = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
  const weekday = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'long',
  }).format(date);
  return { localDate, localTime, weekday };
}

export function formatLiveContextBlock(
  clientCtx?: LiveClientContext,
  nowDate: Date = new Date()
): string {
  const ist = formatLiveClockForTimezone(nowDate, 'Asia/Kolkata', 'en-IN');
  const utc = formatLiveClockForTimezone(nowDate, 'UTC', 'en-US');

  const lines: string[] = [
    'Live Real-Time Clock & Device Context (VERIFIED live values — use directly without guessing):',
  ];

  if (clientCtx) {
    const devDate = new Date(clientCtx.isoTimestamp);
    const formatted = formatLiveClockForTimezone(devDate, clientCtx.timezone, clientCtx.locale || 'en-IN');
    lines.push(
      `- User Device Live Clock (${clientCtx.timezone}): ${formatted.localTime} on ${formatted.weekday}, ${formatted.localDate} (ISO: ${clientCtx.isoTimestamp})`
    );
    lines.push(`- Live Server Reference: IST (Asia/Kolkata) ${ist.localTime}, ${ist.weekday}, ${ist.localDate} | UTC ${utc.localTime}`);
    if (typeof clientCtx.online === 'boolean') {
      lines.push(
        `- Device Network Status: ${clientCtx.online ? 'Online' : 'Offline'}${clientCtx.connectionType ? ` (${clientCtx.connectionType})` : ''}`
      );
    }
    if (typeof clientCtx.batteryPercent === 'number') {
      lines.push(
        `- Device Battery: ${clientCtx.batteryPercent}%${typeof clientCtx.batteryCharging === 'boolean' ? (clientCtx.batteryCharging ? ' (charging)' : ' (on battery)') : ''}`
      );
    }
    if (clientCtx.geo) {
      lines.push(
        `- Permitted Live GPS Coordinates: lat ${clientCtx.geo.latitude}, lon ${clientCtx.geo.longitude}${clientCtx.geo.accuracyM !== undefined ? ` (±${clientCtx.geo.accuracyM}m)` : ''}`
      );
    } else if (clientCtx.geoPermissionState) {
      lines.push(
        `- Live GPS Location Status: Not available (${clientCtx.geoPermissionState === 'denied' ? 'permission denied by user' : clientCtx.geoPermissionState === 'prompt' ? 'browser permission not yet granted' : 'unsupported'}). Do NOT invent user coordinates or city.`
      );
    }
  } else {
    lines.push(`- Live Server Clock (IST / Asia/Kolkata): ${ist.localTime} on ${ist.weekday}, ${ist.localDate}`);
    lines.push(`- Live Server Clock (UTC): ${utc.localTime} on ${utc.weekday}, ${utc.localDate} (ISO: ${nowDate.toISOString()})`);
    lines.push('- Note: User browser timezone/battery/GPS payload was not attached to this direct request, so when giving time specify IST (Asia/Kolkata) and UTC clearly.');
  }

  lines.push(
    '- Unavailable Native Hardware (Web App Boundary): Direct calls, SMS, alarms, Wi-Fi/Bluetooth/flashlight toggles, and physical room-temperature sensors are not accessible inside a web browser.'
  );
  lines.push(
    '- Minute-Level Time Rule: Use ONLY the verified live timestamps printed above. If a real-time clock timestamp were ever absent, never guess — reply "मुझे सटीक समय नहीं पता, कृपया अपनी डिवाइस देखें।"'
  );

  return lines.join('\n');
}

export async function collectLiveClientContext(): Promise<LiveClientContext | undefined> {
  if (typeof window === 'undefined') return undefined;
  const now = new Date();
  let timezone = 'Asia/Kolkata';
  let locale = 'en-IN';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || timezone;
    locale = navigator.language || locale;
  } catch {
    // keep defaults
  }
  const { localDate, localTime, weekday } = formatLiveClockForTimezone(now, timezone, locale);
  const ctx: LiveClientContext = {
    isoTimestamp: now.toISOString(),
    timezone,
    locale,
    localDate,
    localTime,
    weekday,
  };

  try {
    if (typeof navigator !== 'undefined') {
      ctx.online = navigator.onLine;
      const conn = (navigator as unknown as { connection?: { effectiveType?: string } }).connection;
      if (conn?.effectiveType) ctx.connectionType = conn.effectiveType;
    }
  } catch {
    // ignore
  }

  // Optional battery status (Chromium / Android WebView) with strict timeout
  const navAny = navigator as unknown as {
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };
  if (typeof navAny.getBattery === 'function') {
    try {
      const battery = await Promise.race([
        navAny.getBattery(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
      ]);
      if (battery && typeof battery.level === 'number') {
        ctx.batteryPercent = Math.round(battery.level * 100);
        ctx.batteryCharging = Boolean(battery.charging);
      }
    } catch {
      // ignore unsupported
    }
  }

  // Passive geolocation read ONLY if permission is already granted (zero intrusive popup!)
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try {
      if (navigator.permissions?.query) {
        const perm = await Promise.race([
          navigator.permissions.query({ name: 'geolocation' as PermissionName }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
        ]);
        if (perm) {
          ctx.geoPermissionState = perm.state;
          if (perm.state === 'granted') {
            const pos = await Promise.race([
              new Promise<GeolocationPosition | null>((resolve) => {
                navigator.geolocation.getCurrentPosition(
                  (p) => resolve(p),
                  () => resolve(null),
                  { maximumAge: 60_000, timeout: 250, enableHighAccuracy: false }
                );
              }),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
            ]);
            if (pos) {
              ctx.geo = {
                latitude: Number(pos.coords.latitude.toFixed(4)),
                longitude: Number(pos.coords.longitude.toFixed(4)),
                accuracyM: Math.round(pos.coords.accuracy),
              };
            }
          }
        }
      } else {
        ctx.geoPermissionState = 'prompt';
      }
    } catch {
      ctx.geoPermissionState = 'unsupported';
    }
  } else {
    ctx.geoPermissionState = 'unsupported';
  }

  return ctx;
}
