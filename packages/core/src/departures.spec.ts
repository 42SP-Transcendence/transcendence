import { detectDepartures, type VehicleReading } from './departures.js';

const terminal = { lat: -23.52, lon: -46.7 };
const start = Date.parse('2026-12-10T08:00:00Z');

/**
 * Builds a reading of a vehicle the given meters north of the terminal, the given seconds after 05:00 in São Paulo.
 */
function seen(meters: number, seconds: number, vehiclePrefix = '11525'): VehicleReading {
  return {
    vehiclePrefix,
    observedAt: new Date(start + seconds * 1000),
    lat: terminal.lat + meters / 111_195,
    lon: terminal.lon,
  };
}

/**
 * Returns the departure times as seconds after 05:00, by vehicle.
 */
function departureSeconds(readings: VehicleReading[]): [string, number][] {
  return detectDepartures(terminal, readings).map((departure) => [
    departure.vehiclePrefix,
    (departure.departedAt.getTime() - start) / 1000,
  ]);
}

describe('detectDepartures', () => {
  it('waits while the vehicle stays parked at the terminal and times the departure by the first reading beyond 400 m', () => {
    expect(
      departureSeconds([seen(20, 0), seen(40, 30), seen(10, 60), seen(150, 90), seen(450, 120)]),
    ).toEqual([['11525', 120]]);
  });

  it('counts one departure when the GPS swings between 200 m and 400 m', () => {
    expect(
      departureSeconds([
        seen(100, 0),
        seen(300, 30),
        seen(150, 60),
        seen(350, 90),
        seen(500, 120),
        seen(300, 150),
        seen(450, 180),
      ]),
    ).toEqual([['11525', 120]]);
  });

  it('counts a new departure after the vehicle comes back to the terminal', () => {
    expect(
      departureSeconds([
        seen(50, 0),
        seen(800, 30),
        seen(5000, 1800),
        seen(60, 3600),
        seen(900, 3630),
      ]),
    ).toEqual([
      ['11525', 30],
      ['11525', 3630],
    ]);
  });

  it('counts nothing when the vehicle vanishes at the terminal and comes back already far from it', () => {
    expect(departureSeconds([seen(50, 0), seen(60, 30), seen(1500, 210)])).toEqual([]);
  });

  it('keeps the departure when the vehicle missed a couple of polls', () => {
    expect(departureSeconds([seen(50, 0), seen(600, 90)])).toEqual([['11525', 90]]);
  });

  it('counts nothing for a vehicle first seen away from the terminal until it gets back there', () => {
    expect(
      departureSeconds([seen(2000, 0), seen(1000, 300), seen(100, 600), seen(700, 630)]),
    ).toEqual([['11525', 630]]);
  });

  it('ignores an old position repeated with the same time', () => {
    expect(
      departureSeconds([seen(50, 0), seen(500, 0), seen(500, 30), seen(500, 30), seen(600, 60)]),
    ).toEqual([['11525', 30]]);
  });

  it('follows each vehicle on its own and returns the departures in time order', () => {
    expect(
      departureSeconds([
        seen(700, 90, '11527'),
        seen(50, 0, '11525'),
        seen(30, 30, '11527'),
        seen(900, 150, '11525'),
      ]),
    ).toEqual([
      ['11527', 90],
      ['11525', 150],
    ]);
  });
});
