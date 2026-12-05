export type Weather = {
  temperature: number;
  feelsLike: number;
  windSpeed: number;
  condition: string;
  icon: 'sunny-outline' | 'moon-outline' | 'partly-sunny-outline' | 'cloudy-outline' | 'rainy-outline' | 'snow-outline' | 'thunderstorm-outline';
  observedAt: number;
};

function describeWeather(code: number, day: boolean): Pick<Weather, 'condition' | 'icon'> {
  if (code === 0) return { condition: 'Clear sky', icon: day ? 'sunny-outline' : 'moon-outline' };
  if (code === 1 || code === 2) return { condition: 'Partly cloudy', icon: 'partly-sunny-outline' };
  if (code === 3) return { condition: 'Overcast', icon: 'cloudy-outline' };
  if (code === 45 || code === 48) return { condition: 'Fog', icon: 'cloudy-outline' };
  if ([51, 53, 55, 56, 57].includes(code)) return { condition: 'Drizzle', icon: 'rainy-outline' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { condition: 'Rain', icon: 'rainy-outline' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: 'Snow', icon: 'snow-outline' };
  if ([95, 96, 99].includes(code)) return { condition: 'Thunderstorms', icon: 'thunderstorm-outline' };
  return { condition: 'Conditions unavailable', icon: 'cloudy-outline' };
}

/** Fetch modelled current conditions. This endpoint does not provide official weather alerts. */
export async function fetchWeatherForCoords(lat: number, lon: number): Promise<Weather> {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
    throw new Error('A valid location is needed to load weather.');
  }
  // Approximate coordinates are enough for weather; do not send precise GPS coordinates.
  const query = new URLSearchParams({
    latitude: lat.toFixed(2), longitude: lon.toFixed(2),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', timeformat: 'unixtime',
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal: controller.signal });
    if (!response.ok) throw new Error('Weather service unavailable. Please try again later.');
    const data = await response.json();
    const current = data?.current;
    if (!current || !['temperature_2m', 'apparent_temperature', 'wind_speed_10m', 'weather_code', 'time', 'is_day'].every(key => typeof current[key] === 'number' && Number.isFinite(current[key])) || current.time <= 0) {
      throw new Error('The weather service returned incomplete conditions. Please try again.');
    }
    return {
      temperature: current.temperature_2m, feelsLike: current.apparent_temperature,
      windSpeed: current.wind_speed_10m, observedAt: current.time * 1000,
      ...describeWeather(current.weather_code, current.is_day === 1),
    };
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Weather took too long to load. Please try again.');
    if (error instanceof TypeError) throw new Error('Weather needs an internet connection. Please try again when connected.');
    throw error;
  } finally { clearTimeout(timeout); }
}
