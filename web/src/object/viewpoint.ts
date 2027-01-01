import type { Vec3 } from '@spiral-crochet/core';
import { PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface Extent {
  readonly from: Vec3;
  readonly to: Vec3;
  /** Coordinates of places on the outside, one after the other. */
  readonly places: Float32Array;
}

/** A ring around the middle of the object, by how far it lies above and away from that. */
type Ring = readonly [up: number, out: number];

/** All of the object from the front, a place on it from close by, or what the user has turned to. */
export type Seen = 'front' | 'near' | 'other';

/** From where the object is seen, and everything that changes that. */
export interface Viewpoint {
  readonly camera: PerspectiveCamera;
  seen(): Seen;
  /** Pixels that a mm takes in the middle of the object. */
  scale(): number;
  /** Takes the extent of the object. It keeps filling the view until the user zooms or moves it. */
  setExtent(extent: Extent): void;
  setSize(width: number, height: number): void;
  /** Zooms into the middle, or so that a place in view stays where it is. */
  zoom(factor: number, place: Vector3 | null): void;
  turn(sideways: number, upward: number): void;
  move(right: number, up: number): void;
  /** Stops an unfinished turn. */
  stop(): void;
  showAll(): void;
  /** Looks against a direction, with all of the object in view. */
  face(direction: Vec3): void;
  /** Brings a place on the surface to the front, with as little turning as it takes. */
  reveal(place: Vector3, outward: Vector3): void;
  /**
   * Brings a place to the front with only its surroundings in view, up to so many mm above and below
   * it. Where the user has zoomed or shows everything, that stays unless it is insisted on.
   */
  approach(place: Vector3, outward: Vector3, reach: number, insists: boolean): void;
  dispose(): void;
}

const TAN = Math.tan((14 * Math.PI) / 180);
/** From the front and slightly from above. */
const STANDARD = { polar: (74 * Math.PI) / 180, azimuth: 0 };
/** The furthest that a place is turned away from the viewer once it is revealed, or approached. */
const AWAY = Math.PI / 4;
const AWAY_UP_CLOSE = Math.PI / 10;
/** Room that is left around the object, as a share of the view. */
const ROOM = 0.06;
/** So many tell the outline of an object well enough to fit it into the view. */
const LAYERS = 48;
/** Half of the view at the closest, in mm. */
const CLOSEST = 8;

/** Directions around a ring, by how far they point sideways and to the front. The other side is the same. */
const AROUND = Array.from({ length: 13 }, (_, i) => {
  const angle = (i * Math.PI) / 12;
  return [Math.sin(angle), Math.cos(angle)] as const;
});

/** The outermost place in every one of a few layers. */
function ringsOf({ from, to, places }: Extent, { x, y, z }: Vector3): readonly Ring[] {
  // A disc can be flat.
  const high = to.y - from.y || 1;
  const widest = new Array<number>(LAYERS).fill(-1);
  for (let i = 0; i < places.length; i += 3) {
    const above = Math.floor((LAYERS * (places[i + 1] - from.y)) / high);
    const layer = Math.min(LAYERS - 1, above);
    widest[layer] = Math.max(widest[layer], Math.hypot(places[i] - x, places[i + 2] - z));
  }
  const at = (layer: number) => from.y + (layer * high) / LAYERS - y;
  return widest.flatMap((out, i) => {
    if (out < 0) return [];
    return [[at(i), out] as const, [at(i + 1), out] as const];
  });
}

/**
 * Zooming narrows the view and leaves the camera where it is, at a distance from which it can never
 * get into the object.
 */
export function createViewpoint(canvas: HTMLElement, onChange: () => void): Viewpoint {
  const camera = new PerspectiveCamera((2 * Math.atan(TAN) * 180) / Math.PI);
  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false;
  let middle = new Vector3();
  let rings: readonly Ring[] = [[0, 1]];
  let distance = 1;
  /** What fills the view until the user zooms or moves it: everything, or so many mm around its centre. */
  let fitted: 'all' | number | null = 'all';
  let turning = 0;

  const centre = () => middle.clone();
  const direction = () => {
    const { phi, theta } = new Spherical().setFromVector3(
      camera.position.clone().sub(controls.target),
    );
    return { polar: phi, azimuth: theta };
  };

  /** Zoom at which all of the object is just in view, whichever way it is turned around itself. */
  const fittingZoom = (polar: number) => {
    const [cos, sin] = [Math.cos(polar), Math.sin(polar)];
    let needed = 0;
    for (const [up, out] of rings) {
      for (const [side, front] of AROUND) {
        const depth = distance - up * cos - out * front * sin;
        const high = Math.abs(up * sin - out * front * cos);
        needed = Math.max(needed, high / depth, (out * side) / camera.aspect / depth);
      }
    }
    return (TAN * (1 - ROOM)) / needed;
  };
  /** Null where the user has zoomed. */
  const wantedZoom = (polar: number) =>
    typeof fitted === 'number'
      ? (TAN * distance) / Math.max(fitted, fitted / camera.aspect)
      : fitted && fittingZoom(polar);
  const setZoom = (zoom: number) => {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    // The surface stays under the pointer.
    controls.rotateSpeed = Math.min(1, fittingZoom(direction().polar) / zoom);
    controls.panSpeed = 1 / zoom;
  };
  const place = (target: Vector3, polar: number, azimuth: number) => {
    controls.target.copy(target);
    const tilt = Math.min(Math.PI - 1e-3, Math.max(1e-3, polar));
    camera.position.setFromSpherical(new Spherical(distance, tilt, azimuth)).add(target);
    controls.update();
    setZoom(wantedZoom(tilt) ?? camera.zoom);
    onChange();
  };
  const refit = () => {
    const { polar, azimuth } = direction();
    place(fitted === 'all' ? centre() : controls.target.clone(), polar, azimuth);
  };

  const stop = () => {
    cancelAnimationFrame(turning);
    turning = 0;
  };
  /** Turns the object, quickly enough not to be waited for. */
  const turnTo = (target: Vector3, polar: number, azimuth: number) => {
    stop();
    const from = direction();
    const [start, zoom] = [controls.target.clone(), camera.zoom];
    const by = shortest(azimuth - from.azimuth);
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const began = performance.now();
    const step = (now: number) => {
      const part = isStill ? 1 : Math.min(1, Math.max(0, now - began) / 260);
      const eased = 1 - (1 - part) ** 3;
      place(
        start.clone().lerp(target, eased),
        from.polar + (polar - from.polar) * eased,
        from.azimuth + by * eased,
      );
      setZoom(zoom + (camera.zoom - zoom) * eased);
      turning = part < 1 ? requestAnimationFrame(step) : 0;
    };
    step(began);
  };

  /** Moves the object by parts of half the view. */
  const shift = (right: number, up: number) => {
    const half = (TAN * distance) / camera.zoom;
    const target = controls.target.clone();
    target.addScaledVector(axisOf(camera, 0), -right * half * camera.aspect);
    target.addScaledVector(axisOf(camera, 1), -up * half);
    const { polar, azimuth } = direction();
    place(target, polar, azimuth);
  };
  /** Zooms so that what is at a place in the view, from -1 to 1 each way, stays there. */
  const zoomAt = (factor: number, x: number, y: number) => {
    stop();
    const least = 0.3 * fittingZoom(direction().polar);
    const next = Math.min((TAN * distance) / CLOSEST, Math.max(least, camera.zoom * factor));
    const actual = next / camera.zoom;
    fitted = null;
    shift(x * (1 / actual - 1), y * (1 / actual - 1));
    setZoom(next);
  };

  /** The least that everything has to turn until a surface faces the viewer. */
  const turnedTo = (outward: Vector3, sideways = AWAY): [polar: number, azimuth: number] => {
    const { polar, azimuth } = direction();
    const { phi, theta } = new Spherical().setFromVector3(outward);
    // From a place on a flat top or bottom every direction around is as good.
    const isLevel = Math.sin(phi) < 0.35;
    const away = isLevel ? 0 : shortest(theta - azimuth);
    return [
      Math.min(phi + AWAY, Math.max(phi - AWAY, polar)),
      azimuth + away - Math.min(sideways, Math.max(-sideways, away)),
    ];
  };
  const reveal = (spot: Vector3, outward: Vector3) => {
    const seen = spot.clone().project(camera);
    const isInView = Math.max(Math.abs(seen.x), Math.abs(seen.y)) < 0.85;
    turnTo(fitted === 'all' || isInView ? controls.target.clone() : spot, ...turnedTo(outward));
  };

  const inView = (x: number, y: number) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return [((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2] as const;
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    // Browsers report a pinch on a touchpad as a wheel with Ctrl, in smaller steps.
    const speed = event.ctrlKey ? 0.01 : 0.0015;
    zoomAt(Math.exp(-event.deltaY * lines * speed), ...inView(event.clientX, event.clientY));
  };
  const fingers = new Map<number, { x: number; y: number }>();
  const press = ({ pointerId, clientX, clientY }: PointerEvent) => {
    fingers.set(pointerId, { x: clientX, y: clientY });
  };
  const slide = ({ pointerId, clientX, clientY }: PointerEvent) => {
    if (!fingers.has(pointerId)) return;
    const gap = () => {
      const [a, b] = fingers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const before = fingers.size === 2 ? gap() : null;
    fingers.set(pointerId, { x: clientX, y: clientY });
    if (before === null || before === 0) return;
    const [a, b] = fingers.values();
    zoomAt(gap() / before, ...inView((a.x + b.x) / 2, (a.y + b.y) / 2));
  };
  const lift = ({ pointerId }: PointerEvent) => {
    fingers.delete(pointerId);
  };
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('pointerdown', press);
  canvas.addEventListener('pointermove', slide);
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  /** What the view was centred on when a drag began, or null outside of one. */
  let held: Vector3 | null = null;
  controls.addEventListener('start', () => {
    stop();
    held = controls.target.clone();
  });
  controls.addEventListener('end', () => {
    held = null;
  });
  controls.addEventListener('change', () => {
    if (held === null) return;
    if (controls.target.distanceTo(held) > 1e-6 * distance) fitted = null;
    setZoom(wantedZoom(direction().polar) ?? camera.zoom);
    onChange();
  });

  return {
    camera,
    seen: () => {
      if (typeof fitted === 'number') return 'near';
      const { polar, azimuth } = direction();
      const turned = Math.abs(polar - STANDARD.polar) + Math.abs(azimuth - STANDARD.azimuth);
      return fitted === 'all' && turned < 0.01 ? 'front' : 'other';
    },
    scale: () => (camera.zoom * canvas.clientHeight) / (2 * TAN * distance),
    setExtent: (next) => {
      const [from, to] = [toVector(next.from), toVector(next.to)];
      middle = from.clone().add(to).divideScalar(2);
      rings = ringsOf(next, middle);
      const reach = to.distanceTo(from) / 2;
      distance = (1.05 * reach) / Math.sin(Math.atan(TAN));
      camera.near = distance / 10;
      camera.far = distance * 4;
      refit();
    },
    setSize: (width, height) => {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      refit();
    },
    zoom: (factor, place) => {
      camera.updateMatrixWorld();
      const seen = place?.clone().project(camera);
      if (!place || !seen || Math.max(Math.abs(seen.x), Math.abs(seen.y)) > 1) {
        return zoomAt(factor, 0, 0);
      }
      // Moving the view shifts what is nearer than its centre by more, and what is behind by less.
      const depth = -place.clone().applyMatrix4(camera.matrixWorldInverse).z / distance;
      zoomAt(factor, seen.x * depth, seen.y * depth);
    },
    turn: (sideways, upward) => {
      stop();
      const { polar, azimuth } = direction();
      const { rotateSpeed: speed } = controls;
      place(controls.target.clone(), polar - speed * upward, azimuth - speed * sideways);
    },
    move: (right, up) => {
      stop();
      fitted = null;
      shift(right, up);
    },
    stop,
    showAll: () => {
      stop();
      fitted = 'all';
      place(centre(), STANDARD.polar, STANDARD.azimuth);
    },
    face: (towards) => {
      fitted = 'all';
      const { phi, theta } = new Spherical().setFromVector3(toVector(towards));
      turnTo(centre(), phi, theta);
    },
    reveal,
    approach: (spot, outward, reach, insists) => {
      if (!insists && typeof fitted !== 'number') return reveal(spot, outward);
      fitted = reach;
      // The object turns about its middle, so the place stays where it is on the screen.
      const { x, z } = centre();
      turnTo(new Vector3(x, spot.y, z), ...turnedTo(outward, AWAY_UP_CLOSE));
    },
    dispose: () => {
      stop();
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointermove', slide);
      canvas.removeEventListener('pointerup', lift);
      canvas.removeEventListener('pointercancel', lift);
      controls.dispose();
    },
  };
}

const toVector = ({ x, y, z }: Vec3) => new Vector3(x, y, z);
const axisOf = (camera: PerspectiveCamera, column: number) =>
  new Vector3().setFromMatrixColumn(camera.matrix, column);
/** The same turn the short way round. */
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
