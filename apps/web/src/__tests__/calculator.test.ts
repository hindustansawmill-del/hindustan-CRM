import { describe, expect, it } from 'vitest';
import { calculateRoundLogVolume } from '@hindustan-erp/shared';

describe('Web Timber Calculator integration with shared formulas', () => {
  it('computes commercial Hoppus CFT and INR valuation', () => {
    const res = calculateRoundLogVolume({
      length: 12,
      lengthUnit: 'feet',
      girth: 54,
      crossSectionUnit: 'inches',
      quantity: 2,
      method: 'hoppus_quarter_girth',
      ratePerCft: 3400,
    });
    expect(res.volumeCft).toBe(30.375);
    expect(res.estimatedValue).toBe(103275);
  });
});
