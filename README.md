# Spiral Crochet

A tool for designing three-dimensional crocheted objects and working them out as one continuous spiral, stitch by stitch, without fixed rounds.

The repository currently holds the `core` package: it turns a design document (shape, gauge and generation settings) into a complete stitch sequence, with the position of every stitch, written instructions, and an explanation of whatever the shape asks for that crochet cannot do. An interface for editing designs is not part of it yet.

```text
Magic ring: 5 HDC
34 HDC
INC
102 HDC
INC
…
```

- [How patterns are derived](doc/method.md): the method, what it guarantees, and its limits.
- [Mushroom hat](core/examples/mushroom-hat.json): an example design document, and [why it has its dimensions](core/examples/mushroom-hat.md).

## Development

`nix develop` provides Node.js and Biome; `npm install` fetches the rest.

| Command | |
|---|---|
| `npm run check` | lint, type check and test |
| `npm run format` | format and apply safe fixes |
| `npm run validate` | compare generated patterns with round-by-round ones and print the tables |
