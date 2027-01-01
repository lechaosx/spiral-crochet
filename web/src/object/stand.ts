import { type PerspectiveCamera, Spherical, Vector3 } from 'three';
import type { SeenFrom, Size, StartsAt, View } from '../shape/view.ts';

/** From where a flat sheet shows the object. */
export type Plane = SeenFrom | 'above';

/** How a flat sheet shows the object: what is at its centre, in mm, and how many pixels a mm takes. */
export interface Stand {
  readonly seenFrom: Plane;
  readonly right: number;
  readonly up: number;
  readonly scale: number;
}

export const standAt = (seenFrom: Plane, { x, z, scale }: View, startsAt: StartsAt): Stand => ({
  seenFrom,
  right: x,
  up: startsAt === 'top' ? -z : z,
  scale,
});

/** Everything that decides where on the screen a place of the scene is. */
export interface Pose {
  readonly target: Vector3;
  /** Directions to the viewer. */
  readonly polar: number;
  readonly azimuth: number;
  /** Pixels that a mm takes at the target. */
  readonly scale: number;
  /** One over how far away the viewer is, in mm. */
  readonly nearness: number;
  /** Pixels from the centre of the view to the target, to the right and down. */
  readonly shift: { readonly x: number; readonly y: number };
}

/** So many times its own size away, an object is seen as it is drawn to within a pixel. */
const FAR = 1000;

const QUARTER = Math.PI / 2;

/** The pose in which an object of a size stands as the sheet shows it. */
export function poseOf({ seenFrom, right, up, scale }: Stand, middle: Vector3, reach: number) {
  const { x, y, z } = middle;
  const target = {
    front: new Vector3(right, up, z),
    side: new Vector3(x, up, -right),
    above: new Vector3(right, y, -up),
  }[seenFrom];
  return {
    target,
    polar: seenFrom === 'above' ? 0 : QUARTER,
    azimuth: seenFrom === 'side' ? QUARTER : 0,
    scale,
    nearness: 1 / (FAR * reach),
    shift: { x: 0, y: 0 },
  } satisfies Pose;
}

/** The same turn the short way round. */
export const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** A pose on the way from one to another, from 0 to 1. */
export function between(from: Pose, to: Pose, part: number): Pose {
  const mix = (a: number, b: number) => a + (b - a) * part;
  return {
    target: from.target.clone().lerp(to.target, part),
    polar: mix(from.polar, to.polar),
    azimuth: from.azimuth + shortest(to.azimuth - from.azimuth) * part,
    scale: Math.exp(mix(Math.log(from.scale), Math.log(to.scale))),
    nearness: mix(from.nearness, to.nearness),
    shift: { x: mix(from.shift.x, to.shift.x), y: mix(from.shift.y, to.shift.y) },
  };
}

/** Puts a camera into a pose, from where it sees everything within reach of the target. */
export function takePose(camera: PerspectiveCamera, pose: Pose, size: Size, reach: number): void {
  const { target, polar, azimuth, scale, nearness, shift } = pose;
  const { width, height } = size;
  const distance = 1 / nearness;
  // Looking straight down has no "up" to turn the camera by, but angles of its own.
  camera.rotation.set(polar - QUARTER, azimuth, 0, 'YXZ');
  camera.position.setFromSpherical(new Spherical(distance, polar, azimuth)).add(target);
  camera.aspect = width / height;
  camera.near = Math.max(distance / 10, distance - 3 * reach);
  camera.far = distance + 3 * reach;
  camera.zoom = (2 * Math.tan((camera.fov * Math.PI) / 360) * distance * scale) / height;
  // This works out the projection too.
  camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
  camera.updateMatrixWorld();
}
