/** WMO weather codes used by Open-Meteo -> short description + emoji for the UI. */
export function describeWeather(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear', icon: '☀️' };
  if (code === 1) return { label: 'Mostly clear', icon: '🌤️' };
  if (code === 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Cloudy', icon: '☁️' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: '🌫️' };
  if (code >= 51 && code <= 55) return { label: 'Drizzle', icon: '🌦️' };
  if (code === 56 || code === 57) return { label: 'Freezing drizzle', icon: '🧊' };
  if (code >= 61 && code <= 65) return { label: 'Rain', icon: '🌧️' };
  if (code === 66 || code === 67) return { label: 'Freezing rain', icon: '🧊' };
  if (code >= 71 && code <= 77) return { label: 'Snow', icon: '🌨️' };
  if (code >= 80 && code <= 82) return { label: 'Showers', icon: '🌦️' };
  if (code === 85 || code === 86) return { label: 'Snow showers', icon: '🌨️' };
  if (code >= 95) return { label: 'Thunderstorm', icon: '⛈️' };
  return { label: 'Mixed', icon: '🌥️' };
}
