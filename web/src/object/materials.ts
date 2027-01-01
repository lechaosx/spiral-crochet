import { TILES } from '@spiral-crochet/core';
import { type Color, DoubleSide, ShaderMaterial, Vector2 } from 'three';
import { CORNERS } from './model.ts';

/** Colours of the scene and the style tokens they come from, so that both follow the theme. */
export const COLOURS = {
  fabric: '--fabric',
  shade: '--fabric-shade',
  increase: '--increase',
  decrease: '--decrease',
  spiral: '--spiral',
  marker: '--marker',
  ground: '--mat',
} as const;

export type Colours = Readonly<Record<keyof typeof COLOURS, Color>>;

/** What the tiles that are worked already and those that are still to come have in common. */
export const tileUniforms = (colours: Colours) => ({
  ...Object.fromEntries(Object.entries(colours).map(([name, value]) => [name, { value }])),
  isOld: { value: false },
  /** The stitches of what is chosen, from the first to before the last number. */
  stretch: { value: new Vector2(-1, -1) },
  /** They are worked in one step, which begins where they are the most coloured. */
  isStep: { value: false },
  /** The stitches that a press where the pointer is would choose. */
  over: { value: new Vector2(-1, -1) },
  made: { value: 0 },
  kept: { value: 0 },
  /** Device pixels in one of the page. */
  pixelRatio: { value: 1 },
});

/**
 * Draws the tiles of the net flat in their colours, with lines where they meet. Those along the work
 * are stronger than those from one row to the next.
 */
export const tileMaterial = (uniforms: ReturnType<typeof tileUniforms>, isToCome: boolean) =>
  new ShaderMaterial({
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    transparent: isToCome,
    depthWrite: !isToCome,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 looks;
      flat varying vec3 vLooks;
      varying vec4 vSides;
      varying vec3 vNormal;
      void main() {
        int corner = gl_VertexID % ${CORNERS};
        // How far it is from each side of the tile. Every side leads to the next corner.
        vSides = vec4(1.0);
        vSides[corner] = 0.0;
        vSides[(corner + 3) % 4] = 0.0;
        if (looks.z == 3.0) {
          // The third side leads back to the first corner.
          vSides.w = corner == 1 ? 1.0 : 0.0;
          vSides.z = 1.0;
        }
        vLooks = looks;
        vNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${Object.keys(COLOURS)
        .map((name) => `uniform vec3 ${name};`)
        .join('\n')}
      uniform bool isOld;
      uniform vec2 stretch;
      uniform bool isStep;
      uniform vec2 over;
      uniform float made;
      uniform float kept;
      uniform float pixelRatio;
      flat varying vec3 vLooks;
      varying vec4 vSides;
      varying vec3 vNormal;

      /** Lit from over the shoulder, so that whatever is turned towards the viewer is bright. */
      float lightOn(vec3 normal) {
        float key = max(0.0, dot(normal, normalize(vec3(-0.45, 0.7, 0.75))));
        float fill = max(0.0, dot(normal, normalize(vec3(0.7, -0.1, 0.6))));
        return clamp(0.12 + 0.82 * key + 0.22 * fill, 0.0, 1.0);
      }

      void main() {
        float stitch = vLooks.x;
        bool isIn = stitch >= stretch.x && stitch < stretch.y;
        bool isThere = stitch < made || (isStep && isIn);
        if (${isToCome ? 'isThere' : '!isThere'}) discard;

        bool isIncrease = vLooks.y == ${TILES.increase}.0;
        bool isDecrease = vLooks.y == ${TILES.decrease}.0;
        vec3 colour = isIncrease ? increase : isDecrease ? decrease : fabric;
        bool isPlain = !(isIncrease || isDecrease);
        float along = (stitch - stretch.x) / (stretch.y - stretch.x);
        if (isIn) colour = mix(colour, marker, isStep ? mix(0.95, 0.35, sqrt(along)) : 0.4);
        else if (stitch >= over.x && stitch < over.y) colour = mix(colour, marker, 0.18);

        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = mix(0.35, 1.0, lightOn(normal));
        if (!gl_FrontFacing) light *= 0.66;
        colour = mix(isPlain ? shade : colour * 0.4, colour, light);

        vec4 perPixel = max(fwidth(vSides), 1e-5);
        // Lines closer than a few pixels would only make the object dark.
        float rowRoom = smoothstep(1.0, 8.0, 1.0 / max(perPixel.y, perPixel.w));
        float columnRoom = smoothstep(2.0, 9.0, 1.0 / max(perPixel.x, perPixel.z));
        float row = 0.85 * rowRoom;
        float column = 0.5 * min(columnRoom, rowRoom);
        vec4 strength = vec4(column, isDecrease ? column : row, column, isIncrease ? column : row);
        vec4 lines = strength * (1.0 - smoothstep(0.3, 1.2, vSides / perPixel));
        float line = max(max(lines.x, lines.y), max(lines.z, lines.w));
        colour = mix(colour, spiral, line * 0.75);

        if (stitch < kept) {
          float across = fract((gl_FragCoord.x + gl_FragCoord.y) / (9.0 * pixelRatio));
          float width = 1.0 / (9.0 * pixelRatio);
          float stripe = smoothstep(0.0, width, across) - smoothstep(0.34, 0.34 + width, across);
          colour = mix(mix(colour, ground, 0.25), ground, 0.5 * stripe);
        }
        if (isOld) {
          float grey = dot(colour, vec3(0.3, 0.59, 0.11));
          colour = mix(mix(colour, vec3(grey), 0.75), ground, 0.45);
        }
        gl_FragColor = vec4(colour, ${isToCome ? '0.22' : '1.0'});
      }
    `,
  });
