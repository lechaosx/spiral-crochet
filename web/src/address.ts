/** Where an object is opened, with its drawing or in 3D. */
export const addressOf = (id: string, isDrawing: boolean) =>
  `#/object/${id}${isDrawing ? '/drawing' : ''}`;
