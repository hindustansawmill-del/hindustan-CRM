import { describe, expect, it } from 'vitest';
import {
  calculateRoundLogVolume,
  calculateSawnTimberVolume,
  cbmToCft,
  cftToCbm,
  toFeet,
  toInches,
} from '../timber.js';

describe('Timber unit conversions', () => {
  it('converts feet and inches accurately', () => {
    expect(toInches(2, 'feet')).toBeCloseTo(24, 5);
    expect(toFeet(36, 'inches')).toBeCloseTo(3, 5);
    expect(toFeet(1, 'meters')).toBeCloseTo(3.28084, 4);
  });

  it('converts CFT and CBM round-trip', () => {
    const cbm = cftToCbm(35.3147);
    expect(cbm).toBeCloseTo(1, 3);
    expect(cbmToCft(1)).toBeCloseTo(35.3147, 3);
  });

  it('rejects negative measurements', () => {
    expect(() => toInches(-5, 'inches')).toThrow(RangeError);
    expect(() => toFeet(-1, 'feet')).toThrow(RangeError);
  });
});

describe('Round-log volume formulas', () => {
  it('computes Hoppus Quarter-Girth CFT correctly', () => {
    // Girth = 48 in -> Quarter girth = 12 in -> 12^2 * 10 / 144 = 10 CFT
    const res = calculateRoundLogVolume({
      length: 10,
      lengthUnit: 'feet',
      girth: 48,
      crossSectionUnit: 'inches',
      method: 'hoppus_quarter_girth',
      ratePerCft: 3200,
    });
    expect(res.volumeCft).toBe(10);
    expect(res.estimatedValue).toBe(32000);
    expect(res.method).toBe('hoppus_quarter_girth');
  });

  it('computes geometric cylinder CFT correctly and differs from Hoppus', () => {
    const res = calculateRoundLogVolume({
      length: 10,
      lengthUnit: 'feet',
      girth: 48,
      crossSectionUnit: 'inches',
      method: 'geometric_cylinder',
    });
    // Cylinder volume for 48 in girth is ~12.7324 CFT (vs 10 Hoppus)
    expect(res.volumeCft).toBeCloseTo(12.7324, 3);
    expect(res.method).toBe('geometric_cylinder');
  });

  it('computes sawn timber rectangular prism CFT', () => {
    // 10 ft * 6 in (0.5 ft) * 4 in (1/3 ft) * 6 planks = 10 CFT
    const res = calculateSawnTimberVolume({
      length: 10,
      lengthUnit: 'feet',
      width: 6,
      widthUnit: 'inches',
      thickness: 4,
      thicknessUnit: 'inches',
      quantity: 6,
    });
    expect(res.volumeCft).toBeCloseTo(10, 4);
  });
});
