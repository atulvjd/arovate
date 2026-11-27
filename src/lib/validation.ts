export function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function validateTrip(city: string, start: string, end: string): string | null {
  if (city.trim().length < 2) return 'Enter a city name.';
  if (!isDateOnly(start) || !isDateOnly(end)) return 'Enter real dates in YYYY-MM-DD format.';
  if (end < start) return 'The end date must be on or after the start date.';
  return null;
}

export function uniqueId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
