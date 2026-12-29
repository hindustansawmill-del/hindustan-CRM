import { z } from 'zod';

export const LengthUnitSchema = z.enum(['inches', 'feet', 'cm', 'meters']);
export type LengthUnit = z.infer<typeof LengthUnitSchema>;

export const VolumeUnitSchema = z.enum(['cft', 'cbm']);
export type VolumeUnit = z.infer<typeof VolumeUnitSchema>;

export const RoundLogMethodSchema = z.enum(['hoppus_quarter_girth', 'geometric_cylinder']);
export type RoundLogMethod = z.infer<typeof RoundLogMethodSchema>;

export const TimberShapeSchema = z.enum(['round_log', 'square', 'rectangular', 'plank']);
export type TimberShape = z.infer<typeof TimberShapeSchema>;

const INCHES_PER_UNIT: Record<LengthUnit, number> = {
  inches: 1,
  feet: 12,
  cm: 1 / 2.54,
  meters: 100 / 2.54,
};

const FEET_PER_UNIT: Record<LengthUnit, number> = {
  inches: 1 / 12,
  feet: 1,
  cm: 1 / 30.48,
  meters: 1 / 0.3048,
};

export const CFT_PER_CBM = 35.31466672148859;

export function toInches(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Measurement value must be a non-negative finite number');
  }
  return value * INCHES_PER_UNIT[unit];
}

export function toFeet(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Measurement value must be a non-negative finite number');
  }
  return value * FEET_PER_UNIT[unit];
}

export function roundTo(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function cftToCbm(cft: number): number {
  return roundTo(cft / CFT_PER_CBM, 4);
}

export function cbmToCft(cbm: number): number {
  return roundTo(cbm * CFT_PER_CBM, 4);
}

export interface RoundLogInput {
  length: number;
  lengthUnit: LengthUnit;
  girth?: number;
  diameter?: number;
  crossSectionUnit: LengthUnit;
  quantity?: number;
  method: RoundLogMethod;
  ratePerCft?: number;
}

export interface TimberCalculationResult {
  volumeCft: number;
  volumeCbm: number;
  estimatedValue: number | null;
  method: string;
  formulaVersion: string;
}

/**
 * Calculates round-log volume in CFT & CBM.
 * - `hoppus_quarter_girth`: Standard Indian commercial formula: ((Girth_in / 4)^2 * Length_ft) / 144
 * - `geometric_cylinder`: True cylinder: pi * (Diameter_ft / 2)^2 * Length_ft
 * Never mixes methods silently; stores method and formulaVersion in output.
 */
export function calculateRoundLogVolume(input: RoundLogInput): TimberCalculationResult {
  const qty = input.quantity ?? 1;
  if (qty <= 0) {
    throw new RangeError('Quantity must be greater than zero');
  }

  const lengthFt = toFeet(input.length, input.lengthUnit);
  let girthIn: number;
  let diameterIn: number;

  if (input.girth !== undefined && input.girth > 0) {
    girthIn = toInches(input.girth, input.crossSectionUnit);
    diameterIn = girthIn / Math.PI;
  } else if (input.diameter !== undefined && input.diameter > 0) {
    diameterIn = toInches(input.diameter, input.crossSectionUnit);
    girthIn = diameterIn * Math.PI;
  } else {
    throw new Error('Either girth or diameter must be provided and greater than zero');
  }

  let singleCft: number;
  if (input.method === 'hoppus_quarter_girth') {
    const quarterGirth = girthIn / 4;
    singleCft = (quarterGirth * quarterGirth * lengthFt) / 144;
  } else {
    const radiusFt = diameterIn / 12 / 2;
    singleCft = Math.PI * radiusFt * radiusFt * lengthFt;
  }

  const volumeCft = roundTo(singleCft * qty, 4);
  const volumeCbm = cftToCbm(volumeCft);
  const estimatedValue =
    input.ratePerCft !== undefined ? roundTo(volumeCft * input.ratePerCft, 2) : null;

  return {
    volumeCft,
    volumeCbm,
    estimatedValue,
    method: input.method,
    formulaVersion: '1.0.0',
  };
}

export interface SawnTimberInput {
  length: number;
  lengthUnit: LengthUnit;
  width: number;
  widthUnit: LengthUnit;
  thickness: number;
  thicknessUnit: LengthUnit;
  quantity?: number;
  ratePerCft?: number;
}

/**
 * Calculates volume for square timber, rectangular beams, or wooden planks.
 * Formula: Length_ft * Width_ft * Thickness_ft * Quantity
 */
export function calculateSawnTimberVolume(input: SawnTimberInput): TimberCalculationResult {
  const qty = input.quantity ?? 1;
  if (qty <= 0) {
    throw new RangeError('Quantity must be greater than zero');
  }

  const lengthFt = toFeet(input.length, input.lengthUnit);
  const widthFt = toFeet(input.width, input.widthUnit);
  const thicknessFt = toFeet(input.thickness, input.thicknessUnit);

  const volumeCft = roundTo(lengthFt * widthFt * thicknessFt * qty, 4);
  const volumeCbm = cftToCbm(volumeCft);
  const estimatedValue =
    input.ratePerCft !== undefined ? roundTo(volumeCft * input.ratePerCft, 2) : null;

  return {
    volumeCft,
    volumeCbm,
    estimatedValue,
    method: 'rectangular_prism',
    formulaVersion: '1.0.0',
  };
}
