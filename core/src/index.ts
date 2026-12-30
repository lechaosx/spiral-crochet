export {
  type Design,
  type DesignIssue,
  type DesignNode,
  type Gauge,
  type ParsedDesign,
  parseDesign,
  type Section,
} from './design.ts';
export type { Diagnostic, Region } from './diagnostics.ts';
export { type Dimension, liveStitchesAt, predictDimension } from './dimensions.ts';
export {
  designGauge,
  type Estimate,
  type GaugeModel,
  gaugeOf,
  type Interval,
  type LearnedGauge,
  learnGauge,
  type Prediction,
  predictReading,
  type Suggestion,
  type Suggestions,
  suggestMeasurements,
  type UnusedMeasurement,
} from './gauge.ts';
export { type Generation, generate } from './generate.ts';
export {
  formatInstruction,
  type Instruction,
  type RoundMarker,
  roundMarkers,
  toInstructions,
} from './instructions.ts';
export {
  type MaterialProfile,
  type Measurement,
  type ParsedProfile,
  type Piece,
  parseProfile,
  QUANTITIES,
  type Quantity,
  type Reading,
  startingProfile,
  type Working,
} from './material.ts';
export { type Place, placeIn, type RoundCount } from './measuring.ts';
export { type Curve, type MeridianPoint, sampleCurve } from './meridian.ts';
export type { Pattern, Stitch, WorkedOperation } from './pattern.ts';
export { RECOUNT, roundCounts, type Worked, type WorkedStep, workedSoFar } from './progress.ts';
export {
  type PlannedSize,
  type PlanReview,
  replan,
  reviewPlan,
} from './replan.ts';
export type { Path } from './spiral.ts';
export {
  isTakenAbbreviation,
  OPERATIONS,
  type Operation,
  PLAIN,
  readStitch,
  type StitchLabel,
} from './stitches.ts';
export {
  pointAt,
  type Row,
  type RowProfile,
  rowAt,
  rowPoint,
  type SketchedSegment,
  type Surface,
  sketchShape,
  type Vec3,
} from './surface.ts';
