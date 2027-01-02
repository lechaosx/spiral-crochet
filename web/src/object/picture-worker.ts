import {
  ColorManagement,
  LinearSRGBColorSpace,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { stepsIn } from '../crochet/steps.ts';
import { patternOf, restored } from '../pattern/rest.ts';
import { followed, movesMade, stitchesAfter } from '../projects/work.ts';
import { createFabric } from './fabric.ts';
import { describeObject } from './model.ts';
import type { Order, Wanted } from './pictures.ts';

/** Half of how deep the space is in which an object is seen, in mm */
const DEEP = 1e5;

function prepare() {
  // Colours are used as the style sheet gives them.
  ColorManagement.enabled = false;
  const canvas = new OffscreenCanvas(1, 1);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const fabric = createFabric();
  const scene = new Scene();
  scene.add(fabric.made, fabric.toCome);
  return { canvas, renderer, fabric, scene };
}

let prepared: ReturnType<typeof prepare> | null = null;

/** Null if it cannot be crocheted. */
async function draw({ of, colours }: Order): Promise<Blob | null> {
  const { design, startsAt, work, step: size, polar, box, sharpness }: Wanted = JSON.parse(of);
  const plan = work && followed(work);
  const generation = plan ? restored(plan) : patternOf({ design, startsAt }).generation;
  if (!generation.ok) return null;
  const model = describeObject(generation, startsAt);

  prepared ??= prepare();
  const { canvas, renderer, fabric, scene } = prepared;
  fabric.paint(colours);
  fabric.lay(model);
  const made = work && movesMade(work);
  fabric.showMade(plan && made && stitchesAfter(plan.record, made), model.stitches.count);
  const step = work && stepsIn(work, size).find(({ first }) => first === made);
  const { stitch: first, stitches } = step ?? { stitch: -1, stitches: 0 };
  fabric.uniforms.stretch.value.set(first, first + stitches);
  fabric.uniforms.isStep.value = step != null;

  const camera = new OrthographicCamera(box.left, box.right, -box.top, -box.bottom, -DEEP, DEEP);
  camera.rotation.x = polar - Math.PI / 2;
  const pixels = (mm: number) => Math.max(1, Math.round(mm * sharpness));
  renderer.setSize(pixels(box.right - box.left), pixels(box.bottom - box.top), false);
  renderer.render(scene, camera);
  return canvas.convertToBlob();
}

self.addEventListener('message', async ({ data }: MessageEvent<Order>) => {
  // Without 3D, or for a damaged object, there is none.
  self.postMessage(await draw(data).catch(() => null));
});
