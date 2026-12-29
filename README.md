# Spiral Crochet

A tool for designing three-dimensional crocheted objects and working them out as one continuous spiral, stitch by stitch, without fixed rounds.

The repository currently holds the `core` package. It turns a design document (shape, gauge and generation settings) into a complete stitch sequence, with the position of every stitch, written instructions, and an explanation of whatever the shape asks for that crochet cannot do. From measurements of real pieces it learns the gauge, predicts sizes with their uncertainty, suggests what to measure next, and plans the rest of a partly worked piece again. An interface for editing designs is not part of it yet.

```text
Magic ring: 5 HDC
34 HDC
INC
102 HDC
INC
…
```

- [How patterns are derived](doc/method.md): the method, what it guarantees, and its limits.
- [What measurements say about the fabric](doc/material.md): how the gauge is learned, and what cannot be predicted.
- [Mushroom hat](core/examples/mushroom-hat.json): an example design document, and [why it has its dimensions](core/examples/mushroom-hat.md). [Earlier hat](core/examples/earlier-hat.json): a material profile with all measurements of a real one.

## Development

`nix develop` provides Node.js and Biome; `npm install` fetches the rest.

| Command | |
|---|---|
| `npm run check` | lint, type check and test |
| `npm run format` | format and apply safe fixes |
| `npm run validate` | print the evidence: patterns against round-by-round ones, the material model against measurements, planning again on made-up pieces |
