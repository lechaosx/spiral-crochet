import { TILES } from '@spiral-crochet/core';
import { type Color, DoubleSide, ShaderMaterial, Vector2, Vector4 } from 'three';
import { CORNERS } from './model.ts';

/** Colours of the scene and the style tokens they come from, so that both follow the theme. */
export const COLOURS = {
  fabric: '--fabric',
  shade: '--fabric-shade',
  increase: '--increase',
  decrease: '--decrease',
  drawnLine: '--drawn-line',
  spiral: '--spiral',
  marker: '--marker',
  ground: '--mat',
  asDrawn: '--as-drawn',
  section: '--section',
  inside1: '--inside-1',
  inside2: '--inside-2',
  inside3: '--inside-3',
  outside1: '--outside-1',
  outside2: '--outside-2',
  outside3: '--outside-3',
} as const;

export type Colours = Readonly<Record<keyof typeof COLOURS, Color>>;

/** What the tiles that are worked already and those that are still to come have in common. */
export const tileUniforms = (colours: Colours) => ({
  ...Object.fromEntries(Object.entries(colours).map(([name, value]) => [name, { value }])),
  /** Takes away the side that its direction points to. */
  cut: { value: new Vector4(0, 0, 0, 1) },
  isDifference: { value: false },
  isOld: { value: false },
  /** Index of the chosen stitch, or -1. */
  chosen: { value: -1 },
  /** The stitches of the same instruction, from the first to before the last number. */
  stretch: { value: new Vector2(-1, -1) },
  /** The stitches that a press where the pointer is would choose. */
  over: { value: new Vector2(-1, -1) },
  /** The stitches that the chosen one is worked into. */
  below: { value: new Vector2(-1, -1) },
  /** The last stitch that is worked. */
  worked: { value: 0 },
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
      attribute vec4 looks;
      flat varying vec4 vLooks;
      varying vec4 vSides;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        int corner = gl_VertexID % ${CORNERS};
        // How far it is from each side of the tile. Every side leads to the next corner.
        vSides = vec4(1.0);
        vSides[corner] = 0.0;
        vSides[(corner + 3) % 4] = 0.0;
        if (looks.w == 3.0) {
          // The third side leads back to the first corner.
          vSides.w = corner == 1 ? 1.0 : 0.0;
          vSides.z = 1.0;
        }
        vLooks = looks;
        vNormal = normalMatrix * normal;
        vWorld = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${Object.keys(COLOURS)
        .map((name) => `uniform vec3 ${name};`)
        .join('\n')}
      uniform vec4 cut;
      uniform bool isDifference;
      uniform bool isOld;
      uniform float chosen;
      uniform vec2 stretch;
      uniform vec2 over;
      uniform vec2 below;
      uniform float worked;
      flat varying vec4 vLooks;
      varying vec4 vSides;
      varying vec3 vNormal;
      varying vec3 vWorld;

      /** Lit from over the shoulder, so that whatever is turned towards the viewer is bright. */
      float lightOn(vec3 normal) {
        float key = max(0.0, dot(normal, normalize(vec3(-0.45, 0.7, 0.75))));
        float fill = max(0.0, dot(normal, normalize(vec3(0.7, -0.1, 0.6))));
        return clamp(0.12 + 0.82 * key + 0.22 * fill, 0.0, 1.0);
      }

      vec3 differenceColour(float off) {
        float size = abs(off);
        if (size <= 1.0) return asDrawn;
        if (off < 0.0) return size <= 2.0 ? inside1 : size <= 4.0 ? inside2 : inside3;
        return size <= 2.0 ? outside1 : size <= 4.0 ? outside2 : outside3;
      }

      void main() {
        float stitch = vLooks.x;
        bool isChosen = stitch == chosen;
        if (dot(vWorld, cut.xyz) > cut.w) discard;
        if (stitch ${isToCome ? '<=' : '>'} worked) discard;

        bool isIncrease = vLooks.y == ${TILES.increase}.0;
        bool isDecrease = vLooks.y == ${TILES.decrease}.0;
        vec3 colour = isDifference
          ? differenceColour(vLooks.z)
          : isIncrease ? increase : isDecrease ? decrease : fabric;
        bool isPlain = isDifference || !(isIncrease || isDecrease);
        if (stitch >= stretch.x && stitch < stretch.y) colour = mix(colour, marker, 0.4);
        else if (stitch >= over.x && stitch < over.y) colour = mix(colour, marker, 0.18);
        if (isChosen) colour = marker;

        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = mix(0.35, 1.0, lightOn(normal));
        if (!gl_FrontFacing) light *= 0.66;
        colour = mix(isPlain && !isChosen ? shade : colour * 0.4, colour, light);

        vec4 perPixel = max(fwidth(vSides), 1e-5);
        // Lines closer than a few pixels would only make the object dark.
        float rowRoom = smoothstep(1.5, 12.0, 1.0 / max(perPixel.y, perPixel.w));
        float columnRoom = smoothstep(2.5, 12.0, 1.0 / max(perPixel.x, perPixel.z));
        float row = 0.85 * rowRoom;
        float column = 0.5 * min(columnRoom, rowRoom);
        vec4 strength = vec4(column, isDecrease ? column : row, column, isIncrease ? column : row);
        bool isBelow = stitch >= below.x && stitch < below.y;
        float halfWidth = isBelow ? 2.6 : 0.75;
        vec4 lines = (isBelow ? vec4(1.0) : strength)
          * (1.0 - smoothstep(halfWidth - 0.45, halfWidth + 0.45, vSides / perPixel));
        float line = max(max(lines.x, lines.y), max(lines.z, lines.w));
        colour = mix(colour, isBelow ? marker : spiral, line * (isBelow ? 1.0 : 0.75));

        if (isOld) {
          float grey = dot(colour, vec3(0.3, 0.59, 0.11));
          colour = mix(mix(colour, vec3(grey), 0.75), ground, 0.45);
        }
        gl_FragColor = vec4(colour, ${isToCome ? '0.22' : '1.0'});
      }
    `,
  });

/**
 * Triangles that lie at `position` and reach from there by `offset`, in the given number of mm. So
 * they can keep their size on the screen.
 */
export const arrowMaterial = (colour: Color) =>
  new ShaderMaterial({
    side: DoubleSide,
    clipping: true,
    uniforms: { colour: { value: colour }, size: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 offset;
      uniform float size;
      #include <clipping_planes_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position + size * offset, 1.0);
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 colour;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(colour, 1.0);
      }
    `,
  });
