# Spiral Crochet

Draw the side of an object, type its sizes, and get a crochet pattern for it, worked as one continuous spiral.

**[Open the app](https://lechaosx.github.io/spiral-crochet/)**. It runs in your browser, with nothing to install and no account.

![A vase in the app: the pattern on the left, its stitches in 3D in the middle, and one chosen stitch explained on the right](doc/screenshot.png)

> **In development:** no pattern from this app has been crocheted yet. Its size may come out different from the drawing.

## What it does

- **Starts from sizes.** Draw a side from scratch or begin with a ready shape, such as a hat, a ball or a vase, then drag it or type exact sizes.
- **Takes any stitch**, as long as you work the whole piece in it. Say how large it comes out with your yarn and hook, or start from an estimate.
- **Checks every stitch against the drawing.** Choose one in the 3D view to see where it goes and how far off the drawing it is.
- **Says what will not work.** Where crochet cannot follow the shape, it marks the place and suggests what would help.
- **Shapes it in two ways and compares them:** with each increase and decrease where the drawing needs it, or in even rounds as in classical patterns.
- **Gives you the pattern** to copy, print or save as text, as one spiral or split by round.
- **Follows you while you crochet**, on a phone too: one tap per step, with the place shown on the object. It keeps your place, works without a network, and can start from a piece that you have begun already.
- **Plans the rest again** when you change what is still ahead, or count another number of stitches than the pattern says. What is crocheted stays, and you see the new plan before you take it.

## Known limits

- It makes one tube at a time, open or closed at the end: no branches, holes or flat panels.
- It does not take measurements of the piece on the way yet, so it cannot tell whether your stitches come out as large as expected.
- Objects are saved only in your browser. Export the ones you want to keep or move to another computer.
- It is tested only in Chromium.

## More

- [How patterns are derived](doc/method.md): the method, what it guarantees, and its limits
- [What measurements say about the fabric](doc/material.md): how the size of a stitch is learned, and what cannot be predicted
- [Development](doc/development.md): how to build and test it
- [Mosaic Crochet Editor](https://github.com/lechaosx/mosaic-crochet-editor): a sister project for mosaic crochet charts

## Licence

[MIT](LICENSE). The app also contains [work under other licences](https://lechaosx.github.io/spiral-crochet/licenses.txt).
