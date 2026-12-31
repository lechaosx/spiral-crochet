# Spiral Crochet

A tool for designing three-dimensional crocheted objects and working them out as one continuous spiral, stitch by stitch, without fixed rounds.

Any stitch will do, as long as the whole piece is worked in it: you name it, and only the size it has with your yarn and hook counts.

The app runs in the browser. You draw the side of an object or start from a ready shape, drag it or type exact sizes, choose what its sides are and how they meet, and see its stitches in 3D and read the pattern as they change. Where a shape cannot be crocheted, the drawing shows the place and says what would help. Objects are saved in the browser, and an exported file takes one to another computer.

- `core` turns a design document (shape, gauge and generation settings) into a complete stitch sequence, with the position of every stitch, written instructions, and an explanation of whatever the shape asks for that crochet cannot do. From measurements of real pieces it learns the gauge, predicts sizes with their uncertainty, suggests what to measure next, and plans the rest of a partly worked piece again.
- `web` is the app. When you change the yarn, the hook or the stitch, it takes the gauge that is known for them or an estimate, and says which. It does not offer measurements and planning again yet.

```text
Magic ring: 5 HDC
33 HDC, INC  (6)
103 HDC, INC  (7)
…
[4 HDC, INC] × 2  (18)
[3 HDC, INC] × 2  (20)
…
```

- [How patterns are derived](doc/method.md): the method, what it guarantees, and its limits.
- [What measurements say about the fabric](doc/material.md): how the gauge is learned, and what cannot be predicted.
- [Mushroom hat](core/examples/mushroom-hat.json): an example design document, and [why it has its dimensions](core/examples/mushroom-hat.md). [Earlier hat](core/examples/earlier-hat.json): a material profile with all measurements of a real one.

## Development

`nix develop` provides Node.js, Biome and the browsers for the tests; `npm install` fetches the rest.

| Command | |
|---|---|
| `npm run dev` | start the app, and update it while you edit |
| `npm run build` | build the app into `web/dist`, as static files for any web server |
| `npm run check` | lint, type check and test |
| `npm run test:e2e` | only the tests that use the built app in a browser |
| `npm run format` | format and apply safe fixes |
| `npm run validate` | print the evidence: patterns against round-by-round ones, the material model against measurements, planning again on made-up pieces |
