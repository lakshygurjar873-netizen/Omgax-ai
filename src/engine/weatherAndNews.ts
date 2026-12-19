export interface WeatherQueryIntent {
  isWeatherQuery: boolean;
  location?: string;
  requestedMultiSite: boolean;
  wantsForecastDays: number;
}

const WEATHER_RX =
  /\b(weather|temperature|temp|forecast|humidity|rain|rainy|monsoon|uv\s*index|wind\s+speed|climate\s+today|aqi|air\s+quality|mausam|barish|baarish|thand|garmi|taapman)\b|(?:मौसम|तापमान|बारिश|बरसात|ठंड|गर्मी|हवा|आर्द्रता)/iu;

const WEATHER_NEWS_DISAMBIGUATION_RX =
  /\b(news\s+about\s+(?:cyclone|hurricane|flood|earthquake)|climate\s+change\s+policy)\b/i;

export function detectWeatherIntent(rawQuery: string): WeatherQueryIntent {
  const query = rawQuery.trim();
  if (!query || !WEATHER_RX.test(query) || WEATHER_NEWS_DISAMBIGUATION_RX.test(query)) {
    return {
      isWeatherQuery: false,
      requestedMultiSite: false,
      wantsForecastDays: 1,
    };
  }

  const requestedMultiSite =
    /\b(\d+\s*(?:websites?|sites?|sources?|web)|multiple\s+(?:websites?|sources?)|check(?:ing)?\s+\d+)\b/i.test(
      query
    );
  const wantsForecastDays = /\b(week|7\s*day|5\s*day|next\s+few\s+days|kal\s+ka)\b/i.test(query)
    ? 5
    : 2;

  // Attempt to extract explicit location (check "<City> ka mausam / <City> weather" first)
  let location: string | undefined;
  const prefixCityMatch =
    /^([A-Za-z\u0900-\u097F]{2,28}(?:\s+[A-Za-z\u0900-\u097F]{2,20})?)\s+(?:ka|ki|ke)?\s*(?:weather|mausam|temperature|forecast|मौसम|तापमान)\b/i.exec(
      query
    );
  if (prefixCityMatch?.[1]) {
    const candidate = prefixCityMatch[1]
      .replace(
        /\b(today|today's|todays|aaj|current|live|check|checking|tell|me|what|is|the)\b/gi,
        ''
      )
      .replace(/\s+(?:ka|ki|ke|in|mein|me|se|par)$/gi, '')
      .trim();
    if (candidate.length >= 2 && !/^(the|my|this|that|our|today|aaj|abhi)$/i.test(candidate)) {
      location = candidate;
    }
  }

  if (!location) {
    const inMatch =
      /(?:\bin|\bat|\bfor|\bof|\bmein|\bme)\s+([A-Z\u0900-\u097F][a-zA-Z\u0900-\u097F\s.-]{1,38}?)(?:\s+(?:weather|mausam|temperature|today|tomorrow|forecast|after|checking|from|ka|ki|ke|\d+)|[?!.,।]|$)/i.exec(
        query
      );
    if (inMatch?.[1]) {
      const candidate = inMatch[1]
        .replace(
          /\b(today|tomorrow|tonight|right now|aaj|kal|after|checking|10|websites?|sources?|weather|mausam|kaisa|kaise|hai|hain|hoga|batao)\b/gi,
          ''
        )
        .trim();
      if (candidate.length >= 2 && !/^(the|my|this|that|our|today|aaj|abhi)$/i.test(candidate)) {
        location = candidate;
      }
    }
  }

  return {
    isWeatherQuery: true,
    location,
    requestedMultiSite,
    wantsForecastDays,
  };
}

export function extractRequestedWebsiteCount(query: string): number {
  const m = /\b(\d{1,2})\s*(?:different\s+)?(?:websites?|sites?|sources?|newspapers?|portals?|outlets?)\b/i.exec(
    query
  );
  if (m?.[1]) {
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n >= 2 && n <= 15) return n;
  }
  return 0;
}

export function wmoWeatherCodeToText(code?: number): string {
  if (typeof code !== 'number') return 'Conditions observed';
  if (code === 0) return 'Clear sky';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return `Weather code ${code}`;
}
