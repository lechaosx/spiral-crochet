/** One instruction of a pattern: it works into `consumes` stitches of the live edge and adds `produces`. */
export interface Operation {
  readonly code: string;
  readonly consumes: number;
  readonly produces: number;
}

/**
 * A stitch the fabric is made of, with the operations available in it. The gauge of a design
 * describes this stitch. `plain` must be 1 to 1. `shaping` is ordered from the gentlest change of the
 * stitch count to the strongest.
 */
export interface StitchType {
  readonly name: string;
  readonly plain: Operation;
  readonly shaping: readonly Operation[];
}

export const STITCHES = {
  hdc: {
    name: 'US half double crochet',
    plain: { code: 'HDC', consumes: 1, produces: 1 },
    shaping: [
      { code: 'INC', consumes: 1, produces: 2 },
      { code: 'DEC', consumes: 2, produces: 1 },
    ],
  },
} as const satisfies Record<string, StitchType>;

export type StitchId = keyof typeof STITCHES;
