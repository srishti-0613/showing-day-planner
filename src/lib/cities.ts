export interface City {
  slug: string;
  name: string;
  latitude: number;
  longitude: number;
}

/**
 * GTA cities with hard-coded coordinates (city centre / city hall).
 * Hard-coding avoids a geocoding call and the risk of it resolving
 * "Milton" or "Vaughan" to the wrong place.
 */
export const CITIES: readonly City[] = [
  { slug: 'brampton', name: 'Brampton', latitude: 43.6834, longitude: -79.7663 },
  { slug: 'mississauga', name: 'Mississauga', latitude: 43.589, longitude: -79.6441 },
  { slug: 'toronto', name: 'Toronto', latitude: 43.6532, longitude: -79.3832 },
  { slug: 'vaughan', name: 'Vaughan', latitude: 43.8372, longitude: -79.5083 },
  { slug: 'oakville', name: 'Oakville', latitude: 43.4675, longitude: -79.6877 },
  { slug: 'milton', name: 'Milton', latitude: 43.5183, longitude: -79.8774 },
  { slug: 'markham', name: 'Markham', latitude: 43.8561, longitude: -79.337 },
  { slug: 'richmond-hill', name: 'Richmond Hill', latitude: 43.8828, longitude: -79.4403 },
  { slug: 'burlington', name: 'Burlington', latitude: 43.3255, longitude: -79.799 },
  { slug: 'caledon', name: 'Caledon', latitude: 43.8668, longitude: -79.8586 },
];

export const DEFAULT_CITY = 'toronto';

export function findCity(slug: string | null | undefined): City | undefined {
  return CITIES.find((c) => c.slug === slug);
}
