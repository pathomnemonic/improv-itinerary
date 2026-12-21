// Ride hailing deep links: given a destination with coordinates and a
// name, the universal links for Uber and Lyft. Plain links only: no
// fare estimates, no provider accounts, no API.

export interface RideDestination {
  lat: number;
  lng: number;
  name?: string;
}

export interface RideLink {
  provider: 'uber' | 'lyft';
  label: string;
  url: string;
}

/**
 * Returns ride hailing links for the given destination, or an empty
 * array when coordinates are missing or invalid.
 */
export function buildRideLinks(dest: RideDestination | null | undefined): RideLink[] {
  if (!dest) return [];
  if (
    typeof dest.lat !== 'number' ||
    typeof dest.lng !== 'number' ||
    !Number.isFinite(dest.lat) ||
    !Number.isFinite(dest.lng)
  ) {
    return [];
  }

  const name = dest.name ?? '';

  const uberParams = new URLSearchParams();
  uberParams.set('action', 'setPickup');
  uberParams.set('dropoff[latitude]', String(dest.lat));
  uberParams.set('dropoff[longitude]', String(dest.lng));
  if (name) uberParams.set('dropoff[nickname]', name);
  const uberUrl = 'https://m.uber.com/ul/?' + uberParams.toString();

  const lyftParams = new URLSearchParams();
  lyftParams.set('id', 'lyft');
  lyftParams.set('destination[latitude]', String(dest.lat));
  lyftParams.set('destination[longitude]', String(dest.lng));
  const lyftUrl = 'https://lyft.com/ride?' + lyftParams.toString();

  return [
    { provider: 'uber', label: 'Uber', url: uberUrl },
    { provider: 'lyft', label: 'Lyft', url: lyftUrl },
  ];
}
