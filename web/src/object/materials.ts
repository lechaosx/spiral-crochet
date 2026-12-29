import { type Color, DoubleSide, ShaderMaterial, Vector2, Vector4 } from 'three';
import { CORNERS } from './model.ts';

/** Colours of the scene and the style tokens they come from, so that both follow the theme. */
export const COLOURS = {
  fabric: '--fabric',
  shade: '--fabric-shade',
  increase: '--increase',
  decrease: '--decrease',
  drawn: '--drawn',
  drawnShade: '--drawn-shade',
  drawnLine: '--drawn-line',
  spiral: '--spiral',
  marker: '--marker',
  ground: '--ground',
  asDrawn: '--as-drawn',
  inside1: '--inside-1',
  inside2: '--inside-2',
  inside3: '--inside-3',
  outside1: '--outside-1',
  outside2: '--outside-2',
  outside3: '--outside-3',
} as const;

export type Colours = Readonly<Record<keyof typeof COLOURS, Color>>;

/** Lit from over the shoulder, so that whatever is turned towards the viewer is bright. */
const LIGHT = /* glsl */ `
  float lightOn(vec3 normal) {
    float key = max(0.0, dot(normal, normalize(vec3(-0.45, 0.7, 0.75))));
    float fill = max(0.0, dot(normal, normalize(vec3(0.7, -0.1, 0.6))));
    return clamp(0.12 + 0.82 * key + 0.22 * fill, 0.0, 1.0);
  }
`;

/** Keeps the side of the cut that its direction points away from. */
const CUT = /* glsl */ `
  uniform vec4 cut;
  bool isCutAway(vec3 place) {
    return dot(place, cut.xyz) > cut.w;
  }
`;

/**
 * Draws every stitch on its patch of fabric: a leg from each of the stitches it is worked into, and
 * the loops on top that the next row goes into. The relief is only light and shadow on flat patches,
 * so that a large object stays quick to draw.
 */
export function fabricMaterial(colours: Colours): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      ...uniformsOf(colours),
      cut: { value: new Vector4(0, 0, 0, 1) },
      isDifference: { value: false },
      isOld: { value: false },
      /** Index of the chosen stitch, or -1. */
      chosen: { value: -1 },
      /** The stitches of the same instruction, from the first to before the last number. */
      stretch: { value: new Vector2(-1, -1) },
      /** The stitches that the chosen one is worked into. */
      below: { value: new Vector2(-1, -1) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 looks;
      flat varying vec4 vLooks;
      flat varying float vIndex;
      varying vec2 vPlace;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vWorld;
      void main() {
        int corner = gl_VertexID % ${CORNERS};
        vIndex = float(gl_VertexID / ${CORNERS});
        vPlace = vec2(float(corner % 3) * 0.5, corner < 3 ? 0.0 : 1.0);
        vLooks = looks;
        vNormal = normalMatrix * normal;
        vWorld = position;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vView = view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      ${Object.keys(colours)
        .map((name) => `uniform vec3 ${name};`)
        .join('\n')}
      uniform bool isDifference;
      uniform bool isOld;
      uniform float chosen;
      uniform vec2 stretch;
      uniform vec2 below;
      flat varying vec4 vLooks;
      flat varying float vIndex;
      varying vec2 vPlace;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vWorld;
      ${CUT}
      ${LIGHT}

      float ridge(float away, float halfWidth) {
        float t = away / halfWidth;
        return sqrt(max(0.0, 1.0 - t * t));
      }

      /** Height of the yarn over the gaps between stitches, from 0 to 1. */
      float reliefAt(vec2 at) {
        float rise = smoothstep(0.0, 0.8, at.y);
        float first = abs(at.x - mix(vLooks.x, 0.5, rise));
        float last = abs(at.x - mix(vLooks.y, 0.5, rise));
        // Yarn is wound around the legs.
        float twist = 0.09 * sin(34.0 * at.y + 9.0 * at.x);
        float legs = ridge(min(first, last), 0.37) * (0.82 + twist);
        float beside = abs(at.x - 0.5);
        float loops = ridge(abs(at.y - 0.84), 0.17) * (1.0 - 0.45 * smoothstep(0.36, 0.5, beside));
        return max(legs, loops);
      }

      vec3 differenceColour(float off) {
        float size = abs(off);
        if (size <= 1.0) return asDrawn;
        if (off < 0.0) return size <= 2.0 ? inside1 : size <= 4.0 ? inside2 : inside3;
        return size <= 2.0 ? outside1 : size <= 4.0 ? outside2 : outside3;
      }

      void main() {
        bool isChosen = vIndex == chosen;
        if (isCutAway(vWorld) && !isChosen) discard;
        bool isStitch = vLooks.z < 2.5;

        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec2 acrossX = dFdx(vPlace);
        vec2 acrossY = dFdy(vPlace);
        // Relief that is finer than the screen would only flicker.
        vec2 grain = abs(acrossX) + abs(acrossY);
        float detail = isStitch ? 1.0 - smoothstep(0.16, 0.5, max(grain.x, grain.y)) : 0.0;
        float relief = reliefAt(vPlace);
        if (detail > 0.0) {
          vec2 slope = vec2(reliefAt(vPlace + acrossX), reliefAt(vPlace + acrossY)) - relief;
          vec3 alongX = dFdx(vView);
          vec3 alongY = dFdy(vView);
          vec3 a = cross(alongY, normal);
          vec3 b = cross(normal, alongX);
          float area = dot(alongX, a);
          vec3 tilt = sign(area) * (slope.x * a + slope.y * b) * 1.7;
          normal = normalize(mix(normal, normalize(abs(area) * normal - tilt), detail));
        }

        vec3 yarn = vLooks.z == 1.0 ? increase : vLooks.z == 2.0 ? decrease : fabric;
        vec3 deep = mix(shade, yarn * 0.55, vLooks.z == 1.0 || vLooks.z == 2.0 ? 0.8 : 0.0);
        if (isDifference) {
          yarn = differenceColour(vLooks.w);
          deep = yarn * 0.62;
        }
        if (vIndex >= stretch.x && vIndex < stretch.y) yarn = mix(yarn, marker, 0.42);
        if (vIndex >= below.x && vIndex < below.y) yarn = mix(yarn, vec3(1.0), 0.6);
        if (isChosen) {
          yarn = marker;
          deep = marker * 0.6;
        }
        float light = lightOn(normal) * mix(0.93, mix(0.45, 1.0, smoothstep(0.0, 0.55, relief)), detail);
        if (!gl_FrontFacing) light *= 0.72;
        vec3 colour = mix(deep, yarn, light);
        if (isOld) {
          float grey = dot(colour, vec3(0.3, 0.59, 0.11));
          colour = mix(mix(colour, vec3(grey), 0.75), ground, 0.45);
        }
        gl_FragColor = vec4(colour, 1.0);
      }
    `,
  });
}

/** The drawn shape: smooth, because there are no stitches in it. */
export function drawnMaterial(colours: Colours): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      ...uniformsOf(colours),
      cut: { value: new Vector4(0, 0, 0, 1) },
      isOld: { value: false },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vNormal = normalMatrix * normal;
        vWorld = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 drawn;
      uniform vec3 drawnShade;
      uniform vec3 ground;
      uniform bool isOld;
      varying vec3 vNormal;
      varying vec3 vWorld;
      ${CUT}
      ${LIGHT}
      void main() {
        if (isCutAway(vWorld)) discard;
        float light = lightOn(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0));
        if (!gl_FrontFacing) light *= 0.72;
        vec3 colour = mix(drawnShade, drawn, light);
        gl_FragColor = vec4(isOld ? mix(colour, ground, 0.45) : colour, 1.0);
      }
    `,
  });
}

const uniformsOf = (colours: Colours) =>
  Object.fromEntries(Object.entries(colours).map(([name, value]) => [name, { value }]));
