import type { Vec3 } from '@spiral-crochet/core';
import { PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { between, type Pose, poseOf, type Stand, shortest, takePose } from './stand.ts';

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

/** Pixels at the edges of the view that something else takes. */
export interface Insets {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** What something takes of the view, from -1 to 1 to the right and up. */
export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** It is seen from a side, and not from above or below. */
  readonly isUpright: boolean;
}

/** From where the object is seen, and everything that changes that. */
export interface Viewpoint {
  camera(): PerspectiveCamera;
  seen(): Seen;
  /** Takes the extent of the object. It keeps filling the view until the user zooms or moves it. */
  setExtent(extent: Extent): void;
  /** In the middle the object is, or beside it as far as it has to be to keep clear of the insets. */
  setSize(width: number, height: number, insets: Insets): void;
  /** What the object takes of the view as it is seen now, whichever way it is turned around itself. */
  box(): Box;
  /** Zooms into the middle, or so that a place in view stays where it is. */
  zoom(factor: number, place: Vector3 | null): void;
  turn(sideways: number, upward: number): void;
  move(right: number, up: number): void;
  /** Stops an unfinished turn. */
  stop(): void;
  showAll(): void;
  /** Brings a place on the surface to the front, with as little turning as it takes. */
  reveal(place: Vector3, outward: Vector3): void;
  /**
   * Brings a place to the front with only its surroundings in view, up to so many mm above and below
   * it. Where the user has zoomed or shows everything, that stays unless it is insisted on.
   */
  approach(place: Vector3, outward: Vector3, reach: number, insists: boolean): void;
  /**
   * Turns the object from how one flat sheet shows it to how another does, and keeps it so until it
   * lands. Null is how it is seen otherwise, which stays as it is. Tells whether it came to the end,
   * which it does not where drawing it takes too long.
   */
  glide(from: Stand | null, to: Stand | null, onEnd: (isWhole: boolean) => void): void;
  /** Shows the object as it is seen otherwise. */
  land(): void;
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
/** Milliseconds that it takes to turn into a flat sheet, and that a picture of it may take. */
const GLIDE = { lasts: 320, slowest: 60 };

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
  let reach = 1;
  /** What fills the view until the user zooms or moves it: everything, or so many mm around its centre. */
  let fitted: 'all' | number | null = 'all';
  let turning = 0;
  let size = { width: 1, height: 1 };
  let insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

  const centre = () => middle.clone();
  const direction = () => {
    const { phi, theta } = new Spherical().setFromVector3(
      camera.position.clone().sub(controls.target),
    );
    return { polar: phi, azimuth: theta };
  };

  /** The furthest that the object reaches up or down, and sideways, over how far away that is. */
  const reachAt = (polar: number) => {
    const [cos, sin] = [Math.cos(polar), Math.sin(polar)];
    let [above, below, wide] = [0, 0, 0];
    for (const [up, out] of rings) {
      for (const [side, front] of AROUND) {
        const depth = distance - up * cos - out * front * sin;
        const high = (up * sin - out * front * cos) / depth;
        above = Math.max(above, high);
        below = Math.max(below, -high);
        wide = Math.max(wide, (out * side) / depth);
      }
    }
    return { above, below, wide };
  };
  /** Turns the object around the height at which it reaches as far up as down, seen from the front. */
  const balance = () => {
    for (let i = 0; i < 3; i++) {
      const { above, below } = reachAt(STANDARD.polar);
      const by = ((above - below) * distance) / 2 / Math.sin(STANDARD.polar);
      middle.y += by;
      rings = rings.map(([up, out]) => [up - by, out]);
    }
  };
  /** Zoom at which so much of the height and the width of the view holds all of the object. */
  const zoomInto = (polar: number, height: number, width: number) => {
    const { above, below, wide } = reachAt(polar);
    return (
      (TAN * (1 - ROOM)) / Math.max(above / height, below / height, wide / camera.aspect / width)
    );
  };
  /**
   * Where the object fits: how much of the view it can take, and how far its middle lies from that of
   * the view, in pixels to the right and down.
   */
  const fitInto = ({ left, right, top, bottom }: Insets) => {
    const { width, height } = size;
    const high = (height - top - bottom) / height;
    const zoom = zoomInto(STANDARD.polar, high, (width - left - right) / width);
    const half = (reachAt(STANDARD.polar).wide * zoom * height) / 2 / TAN;
    const middle = Math.max(left + half, Math.min(width / 2, width - right - half));
    return {
      high,
      wide: (2 * Math.min(middle - left, width - right - middle)) / width,
      x: middle - width / 2,
      y: (top - bottom) / 2,
    };
  };
  let room = { high: 1, wide: 1, x: 0, y: 0 };
  const makeRoom = () => {
    room = fitInto(insets);
    camera.setViewOffset(size.width, size.height, -room.x, -room.y, size.width, size.height);
  };
  /** Zoom at which all of the object is just in view, whichever way it is turned around itself. */
  const fittingZoom = (polar: number) => zoomInto(polar, room.high, room.wide);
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

  /** A place in the view, from what the object is turned around. */
  const fromMiddle = (x: number, y: number) =>
    [x - (2 * room.x) / size.width, y + (2 * room.y) / size.height] as const;
  const inView = (x: number, y: number) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return fromMiddle(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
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

  /** A camera of its own, so that what the user has turned and zoomed to stays. */
  const travelling = new PerspectiveCamera(camera.fov);
  let isAway = false;
  let gliding = 0;
  const scale = () => (camera.zoom * size.height) / (2 * TAN * distance);
  const poseFor = (stand: Stand | null): Pose =>
    stand === null
      ? {
          ...direction(),
          target: controls.target.clone(),
          scale: scale(),
          nearness: 1 / distance,
          shift: room,
        }
      : poseOf(stand, middle, reach);
  const land = () => {
    cancelAnimationFrame(gliding);
    isAway = false;
    onChange();
  };
  const glide: Viewpoint['glide'] = (from, to, onEnd) => {
    stop();
    cancelAnimationFrame(gliding);
    isAway = true;
    const began = performance.now();
    let before: number | null = null;
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - began) / GLIDE.lasts);
      // The first picture can take longer, as the object has to be loaded for it.
      const isSlow = before !== null && now - before > GLIDE.slowest;
      if (now > began) before = now;
      const eased = isSlow ? 1 : part * part * (3 - 2 * part);
      takePose(travelling, between(poseFor(from), poseFor(to), eased), size, reach);
      onChange();
      if (eased < 1) gliding = requestAnimationFrame(step);
      else onEnd(!isSlow);
    };
    step(began);
  };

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
    camera: () => (isAway ? travelling : camera),
    seen: () => {
      if (typeof fitted === 'number') return 'near';
      const { polar, azimuth } = direction();
      const turned = Math.abs(polar - STANDARD.polar) + Math.abs(azimuth - STANDARD.azimuth);
      return fitted === 'all' && turned < 0.01 ? 'front' : 'other';
    },
    setExtent: (next) => {
      const [from, to] = [toVector(next.from), toVector(next.to)];
      middle = from.clone().add(to).divideScalar(2);
      rings = ringsOf(next, middle);
      reach = to.distanceTo(from) / 2;
      distance = (1.05 * reach) / Math.sin(Math.atan(TAN));
      camera.near = distance / 10;
      camera.far = distance * 4;
      balance();
      makeRoom();
      refit();
    },
    setSize: (width, height, taken) => {
      size = { width, height };
      insets = taken;
      camera.aspect = width / height;
      makeRoom();
      refit();
    },
    box: () => {
      camera.updateMatrixWorld();
      const { polar, azimuth } = direction();
      const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
      const place = new Vector3();
      const [xs, ys]: [number[], number[]] = [[], []];
      for (const [up, out] of rings) {
        for (const [side, front] of AROUND) {
          for (const way of [side, -side]) {
            place
              .set(way * cos + front * sin, 0, front * cos - way * sin)
              .multiplyScalar(out)
              .add(middle);
            place.y += up;
            place.project(camera);
            xs.push(place.x);
            ys.push(place.y);
          }
        }
      }
      const [left, right] = [Math.min(...xs), Math.max(...xs)];
      const isUpright = Math.abs(polar - Math.PI / 2) < Math.PI / 4;
      return { left, right, top: Math.max(...ys), bottom: Math.min(...ys), isUpright };
    },
    zoom: (factor, place) => {
      camera.updateMatrixWorld();
      const seen = place?.clone().project(camera);
      if (!place || !seen || Math.max(Math.abs(seen.x), Math.abs(seen.y)) > 1) {
        return zoomAt(factor, 0, 0);
      }
      // Moving the view shifts what is nearer than its centre by more, and what is behind by less.
      const depth = -place.clone().applyMatrix4(camera.matrixWorldInverse).z / distance;
      const [x, y] = fromMiddle(seen.x, seen.y);
      zoomAt(factor, x * depth, y * depth);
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
    reveal,
    approach: (spot, outward, reach, insists) => {
      if (!insists && typeof fitted !== 'number') return reveal(spot, outward);
      fitted = reach;
      // The object turns about its middle, so the place stays where it is on the screen.
      const { x, z } = centre();
      turnTo(new Vector3(x, spot.y, z), ...turnedTo(outward, AWAY_UP_CLOSE));
    },
    glide,
    land,
    dispose: () => {
      stop();
      cancelAnimationFrame(gliding);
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
