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
export { type Generation, generate } from './generate.ts';
export {
  formatInstruction,
  type Instruction,
  type RoundMarker,
  roundMarkers,
  toInstructions,
} from './instructions.ts';
export type { Pattern, Stitch, WorkedOperation } from './pattern.ts';
export { type Operation, STITCHES, type StitchId, type StitchType } from './stitches.ts';
export { pointAt, type Row, rowAt, type Surface, type Vec3 } from './surface.ts';
