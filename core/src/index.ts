export {
  type Design,
  type DesignIssue,
  type DesignNode,
  type Gauge,
  isClosed,
  type Join,
  LARGEST_BEND,
  type Method,
  partNames,
  type Section,
  type Segment,
  type SideCurve,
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
  formatCount,
  formatInstruction,
  type Instruction,
  inRounds,
  inSections,
  instructionFor,
  operationsIn,
  type Phrase,
  partsOf,
  type Repeated,
  type Round,
  type RoundInstructions,
  type Run,
  roundsOf,
  stepAt,
  toInstructions,
  type Words,
  wordsOf,
} from './instructions.ts';
export { type JoinObstacle, joinObstacle } from './joins.ts';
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
export { layNet, type Net, placeNet, TILES } from './net.ts';
export type { Pattern, Start, Stitch, WorkedOperation } from './pattern.ts';
export {
  recorded,
  roundCounts,
  type Worked,
  type WorkedStep,
  workedSoFar,
} from './progress.ts';
export {
  type PlannedSize,
  type PlanReview,
  replan,
  restore,
  reviewPlan,
} from './replan.ts';
export { type ParsedDesign, parseDesign, parseRecord } from './saved.ts';
export {
  type Curve,
  type CurveSample,
  directionsOf,
  type MeridianPoint,
  sampleCurve,
} from './sides.ts';
export type { Path } from './spiral.ts';
export {
  isTakenAbbreviation,
  OPERATIONS,
  type Operation,
  PLAIN,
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
