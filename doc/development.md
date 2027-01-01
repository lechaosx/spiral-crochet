# Development

- `core` turns a design document (shape, gauge and generation settings) into a complete stitch sequence, with the position of every stitch, written instructions, and an explanation of whatever the shape asks for that crochet cannot do. From measurements of real pieces it learns the gauge, predicts sizes with their uncertainty, suggests what to measure next, and plans the rest of a partly worked piece again.
- `web` is the app. When you change the yarn, the hook or the stitch, it takes the gauge that is known for them or an estimate, and says which. Once a piece is begun, its pattern is stored in the project as its operations, with the way of the edge along the shape, and is shown from those, so a change of the generator does not change it. When the design changes, they stay up to the end of the step that is shown. Learning from measurements is not in the app yet.

```text
5 HDC
33 HDC, INC
103 HDC, INC
…
[4 HDC, INC] × 2
[3 HDC, INC] × 2
…
```

- [How patterns are derived](method.md): the method, what it guarantees, and its limits.
- [What measurements say about the fabric](material.md): how the gauge is learned, and what cannot be predicted.
- [Mushroom hat](../core/examples/mushroom-hat.json): an example design document, and [why it has its dimensions](../core/examples/mushroom-hat.md). [Earlier hat](../core/examples/earlier-hat.json): a material profile with all measurements of a real one.

## Working on it

`nix develop` provides Node.js, Biome and the browsers for the tests; `npm install` fetches the rest.

| Command | |
|---|---|
| `npm run dev` | start the app, and update it while you edit |
| `npm run build` | build the app into `web/dist`, as static files for any web server |
| `npm run check` | lint, type check and test |
| `npm run test:e2e` | only the tests that use the built app in a browser |
| `npm run format` | format and apply safe fixes |
| `npm run validate` | print the evidence: both ways to make a pattern against each other, the material model against measurements, planning again on made-up pieces |
