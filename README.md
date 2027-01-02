# Spiral Crochet

Draw the side of an object, type its sizes, and get a crochet pattern for it, worked as one continuous spiral.

**[Open the app](https://lechaosx.github.io/spiral-crochet/)**. It runs in your browser, with nothing to install and no account.

![A vase in the app: the pattern on the left, what is crocheted of it in 3D in the middle, and the next step on the right](doc/screenshot.png)

> **In development:** no pattern from this app has been crocheted yet. Its size may come out different from the drawing.

## What it does

- **Starts from sizes.** Draw a side from scratch or begin with a ready shape, such as a hat, a ball or a vase, then drag it or type exact sizes.
- **Takes any stitch**, as long as you work the whole piece in it. Say how large it comes out with your yarn and hook, or start from an estimate.
- **Checks every stitch against the drawing**, and says where the fabric will differ from it. Choose a place in the 3D view to see its instruction.
- **Says what will not work.** Where crochet cannot follow the shape, it marks the place and suggests what would help.
- **Shapes it in two ways:** with each increase and decrease where the drawing needs it, or in even rounds as in classical patterns.
- **Gives you the pattern** to print, copy or send to another app, as one spiral or split by round.
- **Follows you while you crochet**, on a phone too: one tap per step, with the place shown on the object. A step is a line of the pattern or a round, and never more than once around, so that a marker can show where it ends. The app keeps your place, works without a network, and can start from a piece that you have begun already.
- **Plans the rest again** when you change the design on the way. What is crocheted and the step that you are at stay.

## Known limits

- It makes one tube at a time, open or closed at the end: no branches, holes or flat panels.
- It does not take measurements of the piece on the way yet, so it cannot tell whether your stitches come out as large as expected.
- Objects are saved only in your browser. Save the ones you want to keep or move to another computer as files.
- It is tested only in Chromium.

## More

- [How patterns are derived](doc/method.md): the method, what it guarantees, and its limits
- [What measurements say about the fabric](doc/material.md): how the size of a stitch is learned, and what cannot be predicted
- [Development](doc/development.md): how to build and test it
- [Mosaic Crochet Editor](https://github.com/lechaosx/mosaic-crochet-editor): a sister project for mosaic crochet charts

## Licence

[MIT](LICENSE). The app also contains [work under other licences](https://lechaosx.github.io/spiral-crochet/licenses.txt).
