export const DEPARTURE_METHOD = 'partida-v1';

const AT_TERMINAL_METERS = 200;
const DEPARTED_METERS = 400;
const MAX_SILENCE_SECS = 180;
const EARTH_RADIUS_METERS = 6_371_000;

export type Coordinates = { lat: number; lon: number };

export type VehicleReading = Coordinates & { vehiclePrefix: string; observedAt: Date };

export type Departure = { vehiclePrefix: string; departedAt: Date };

/**
 * Returns the great-circle distance between two points in meters.
 */
export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/**
 * Groups the readings by vehicle, each in time order and without a repeated observation time.
 */
function readingsByVehicle(readings: VehicleReading[]): VehicleReading[][] {
  const byVehicle = new Map<string, VehicleReading[]>();
  for (const reading of [...readings].sort(
    (a, b) => a.observedAt.getTime() - b.observedAt.getTime(),
  )) {
    const own = byVehicle.get(reading.vehiclePrefix) ?? [];
    const last = own.at(-1);
    if (!last || reading.observedAt.getTime() > last.observedAt.getTime()) {
      own.push(reading);
    }
    byVehicle.set(reading.vehiclePrefix, own);
  }
  return [...byVehicle.values()];
}

/**
 * Finds when one vehicle left the terminal: it was seen within 200 m and then beyond 400 m, with no silence of three minutes or more in between.
 */
function departuresOf(terminal: Coordinates, readings: VehicleReading[]): Departure[] {
  const departures: Departure[] = [];
  let atTerminal = false;
  let previous: VehicleReading | undefined;
  for (const reading of readings) {
    if (
      previous &&
      reading.observedAt.getTime() - previous.observedAt.getTime() >= MAX_SILENCE_SECS * 1000
    ) {
      atTerminal = false;
    }
    const distance = distanceMeters(terminal, reading);
    if (distance <= AT_TERMINAL_METERS) {
      atTerminal = true;
    } else if (distance > DEPARTED_METERS && atTerminal) {
      departures.push({ vehiclePrefix: reading.vehiclePrefix, departedAt: reading.observedAt });
      atTerminal = false;
    }
    previous = reading;
  }
  return departures;
}

/**
 * Turns the positions of a line direction into departures from its first stop with the partida-v1 fence: at the terminal within 200 m, departed at the first reading beyond 400 m, timed by the reading's own time.
 */
export function detectDepartures(terminal: Coordinates, readings: VehicleReading[]): Departure[] {
  return readingsByVehicle(readings)
    .flatMap((own) => departuresOf(terminal, own))
    .sort((a, b) => a.departedAt.getTime() - b.departedAt.getTime());
}
