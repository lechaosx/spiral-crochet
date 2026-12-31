/** The sign of the app: the first stitches of a piece, with an increase on the last row. */
export const Mark = () => (
  <svg className="app-mark" viewBox="0 0 16 20" aria-hidden="true">
    {[0, 1, 2].flatMap((column) =>
      [1, 2, 3].map((row) => (
        <rect
          key={`${column} ${row}`}
          x={0.5 + column * 5.2}
          y={0.2 + row * 5}
          width="4.4"
          height="4.2"
        />
      )),
    )}
    <rect x="0.5" y="0.2" width="4.4" height="4.2" />
    <path className="up" d="M6 .2h9.3l-4.65 4.2z" />
  </svg>
);
