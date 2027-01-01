import { InvalidValueError } from './invalid-value.error.js';

export type DirectionValue = 1 | 2;

export class Direction {
  static readonly TO_MAIN_TERMINAL = new Direction(1);
  static readonly TO_SECONDARY_TERMINAL = new Direction(2);

  /**
   * Keeps the Olho Vivo direction number.
   */
  private constructor(readonly value: DirectionValue) {
    Object.freeze(this);
  }

  /**
   * Returns the direction for the Olho Vivo field sl: 1 heads to the main terminal tp and 2 to the secondary terminal ts, as the B/C and C/B stops of each sl show on 8000-10 and 6450-10.
   */
  static of(value: number): Direction {
    if (value === 1) {
      return Direction.TO_MAIN_TERMINAL;
    }
    if (value === 2) {
      return Direction.TO_SECONDARY_TERMINAL;
    }
    throw new InvalidValueError(`invalid direction "${value}", expected 1 or 2`);
  }

  /**
   * Returns the direction for the GTFS field direction_id, which counts from 0.
   */
  static fromGtfs(directionId: number): Direction {
    if (directionId !== 0 && directionId !== 1) {
      throw new InvalidValueError(`invalid GTFS direction_id "${directionId}", expected 0 or 1`);
    }
    return Direction.of(directionId + 1);
  }

  /**
   * Returns the GTFS direction_id, which is the Olho Vivo number minus one.
   */
  toGtfs(): 0 | 1 {
    return this.value === 1 ? 0 : 1;
  }

  /**
   * Returns the way back.
   */
  opposite(): Direction {
    return this.value === 1 ? Direction.TO_SECONDARY_TERMINAL : Direction.TO_MAIN_TERMINAL;
  }

  /**
   * Compares by value.
   */
  equals(other: Direction): boolean {
    return this.value === other.value;
  }

  /**
   * Returns the Olho Vivo number as text.
   */
  toString(): string {
    return String(this.value);
  }
}
