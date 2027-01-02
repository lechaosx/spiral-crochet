import { BufferAttribute, BufferGeometry, Color, Mesh } from 'three';
import { COLOURS, type ColourName } from './colours.ts';
import { type Colours, tileMaterial, tileUniforms } from './materials.ts';
import { CORNERS, LOOKS, type ObjectModel, TILE_TRIANGLES } from './model.ts';

export type Fabric = ReturnType<typeof createFabric>;

/** The stitches of an object as they are drawn, those that are made apart from those to come. */
export function createFabric() {
  const colours = Object.fromEntries(
    Object.keys(COLOURS).map((name) => [name, new Color()]),
  ) as unknown as Colours;
  const uniforms = tileUniforms(colours);
  const made = new Mesh(new BufferGeometry(), tileMaterial(uniforms, false));
  const toCome = new Mesh(made.geometry, tileMaterial(uniforms, true));
  // It is nearly always in view, and finding out takes longer than drawing it.
  for (const part of [made, toCome]) part.frustumCulled = false;
  return {
    made,
    toCome,
    colours,
    uniforms,
    paint: (read: Readonly<Record<ColourName, string>>) => {
      for (const [name, colour] of Object.entries(read)) {
        colours[name as ColourName].setStyle(colour);
      }
    },
    lay: (model: ObjectModel) => {
      const index = made.geometry.getIndex();
      const count = model.net.kinds.length;
      const needed = count * TILE_TRIANGLES.length;
      const isEnough = index !== null && index.count >= needed;
      // The triangles are the same for every pattern, so they stay where they are.
      if (isEnough) made.geometry.setIndex(null);
      made.geometry.dispose();
      made.geometry = new BufferGeometry()
        .setAttribute('position', new BufferAttribute(model.tiles.positions, 3))
        .setAttribute('normal', new BufferAttribute(model.tiles.normals, 4, true))
        .setAttribute('looks', new BufferAttribute(model.tiles.looks, LOOKS))
        .setIndex(isEnough ? index : new BufferAttribute(trianglesFor(count), 1));
      made.geometry.setDrawRange(0, needed);
      toCome.geometry = made.geometry;
    },
    /** Shows so many of all stitches as made. Null if they are all shown alike. */
    showMade: (count: number | null, all: number) => {
      toCome.visible = count !== null && count < all;
      // The fabric that closes an end is of no stitch, and comes after the last one.
      uniforms.made.value = count !== null && count < all ? count : all + 1;
    },
  };
}

function trianglesFor(tiles: number): Uint32Array {
  // Some more than needed, so that growing a little does not take new ones.
  const triangles = new Uint32Array(Math.ceil(tiles * 1.3) * TILE_TRIANGLES.length);
  for (let i = 0; i < triangles.length; i++) {
    const tile = Math.floor(i / TILE_TRIANGLES.length);
    triangles[i] = tile * CORNERS + TILE_TRIANGLES[i % TILE_TRIANGLES.length];
  }
  return triangles;
}
