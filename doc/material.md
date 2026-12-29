# What measurements say about the fabric

A design is given in millimetres, and its gauge (stitch width, row height, thickness) decides how many stitches that takes. Measuring a piece shows what the gauge really is, and how far that can be trusted. `npm run validate` prints the numbers behind the statements here, except those on [standing height and fit](#what-the-earlier-hat-taught).

## What a tape shows

The surface of a design is the middle of the fabric. For *n* live stitches of width *w* after *r* rounds of height *h*, in fabric of thickness *t*:

| Measured | Ideal reading |
|---|---|
| Outer, inner circumference | *n w* ± π *t* |
| Half edge of a flat piece, along the curve | *n w* / 2 + *t* |
| Width of a flat piece, straight across | the chord of the arc *n w* / 2, + *t* |
| Length from the tip, flat | *r h* |
| Standing height | the sum over all rounds of √(*h*² − *d*²) |
| Thickness | *t* |

- **Flat pieces.** A fold adds half a thickness at each side, which is what makes thin tubes look wide.
- **Flared edges.** A cone lies flat as a sector, so its edge is an arc, and the width across it is shorter than the edge. Strongly widening fabric does not lie flat without folds, so its flat measurements count as less exact, the more it widens.
- **Height.** *d* is how much the radius changes in a round. A standing piece drapes by an unknown amount, so its height is predicted but not learned from.

## Model

A reading is its ideal value plus three deviations, each normally distributed:

- of the **piece**, in stitch width and in row height, shared by everything measured on it,
- of the **edge**, in stitch width, shared by all readings of that edge until it is unravelled,
- of the **reading**, by the kind of measurement or as stated with it.

Every ideal reading that is learned from is a sum over *w*, *h* and *t*, so learning is one exact step: conditioning the distribution on the readings. How much pieces and how much edges vary is learned too, by weighing a range of values by how well they explain the readings.

Many readings of one piece settle the gauge of that piece, but hardly that of the next one. A prediction reports separately

- **gauge**: what is not known about the stitches of the piece, which measuring it reduces,
- **fabric**: how much the edge will differ from the rest of the piece, which measuring other edges does not reduce,
- **reading**: what the tape adds.

For a design, the difference between the predicted size and that of the shape is also taken apart: into what the pattern causes, by **discretization** to whole stitches, and what the learned gauge causes. The first follows from the pattern exactly. On round shapes it is a few millimetres of circumference, which is less than fabric varies.

## Why this model

Models were compared on the earlier hat by the probability they gave to readings they had not seen: each reading from those before it, and each group of related readings from the other groups.

- Thickness and the arc of a flared edge each improve the prediction clearly.
- Taking flat measurements of flared edges as less exact improves it by a few units more. How much less, 20 % of the size where an edge flares like a flat disc, was chosen after seeing these data, so they cannot confirm it.
- That a tape around the outside reads π *t* more is geometry. The data support it only weakly.
- How much edges vary is learned rather than fixed, because one hat cannot say how evenly someone else works.

Of the 19 held-out readings that other readings decide, 18 lie in their 90 % intervals and 12 in the 50 % intervals. That can only rule out gross errors. The lengths and the thickness are no test: held out, they are predicted from the starting gauge, which was taken from the same hat.

## What is known and what is not

| | |
|---|---|
| Estimated from the earlier hat | its stitch width and row height |
| Estimated, but depends on assumptions | how much its edges vary: 2 to 3 %, less if readings are taken to be less exact |
| Needs other measurements | how much pieces differ (a second piece), thickness (more than one reading), the inner circumference (never measured) |
| Assumed | the accuracy of readings by kind, that pieces most likely differ by 4 %, how inexact flared edges read, the starting gauge |
| Cannot be predicted | the size of a single edge to better than a few per cent, fit and stretch when worn, drape, the shape of a wavy edge, other yarns, hooks or stitches |

The most useful measurements, in this order:

1. The circumference of the new piece itself, at one edge or better three, as soon as a tape fits around it. A single one more than halves the uncertainty of its opening. Any number of further readings of the earlier hat would add almost nothing.
2. A second finished piece of the same material, which shows how much pieces differ.
3. One widening edge, both flat and with a tape. The earlier hat has no such pair.
4. For the fit: the opening off the head and a note of how it sits, on at least two pieces.

## What the earlier hat taught

[Its measurements](../core/examples/earlier-hat.json) are kept as they were reported. What was unravelled is on record as its own stretch of work. Remarks about the fit are kept apart, and nothing is calculated from them.

- **The same count does not give the same size.** One round of 105 stitches measured 57 cm, and about 55 cm when it was worked again. The round with three increases came out 3 cm smaller than the round below it, which had three stitches fewer. No stitch count explains that, and it lies outside the 90 % interval of the model.
- **The shoulder is not settled.** Its flat measurements are 5 to 15 % below what the rest of the hat predicts. Folds, a size that lags some rounds behind the edge, or stitches that widened later would all explain it, and three readings at two edges cannot tell them apart.
- **The antenna gives a first idea of the crown.** From its widths alone, the opening is predicted 2 to 6 % below what was read at round 80, depending on the starting gauge. The interval of ±10 % holds it.
- **Standing height is geometry.** Where the hat lay 43 cm long, its rounds and counts give a standing height near the 39 to 40 cm that were read.
- **Fit.** By the model, the inside of the loose opening of 114 stitches was about as large as the head. One of 100 stitches is a good tenth smaller than the head and has to stretch. That agrees with what was judged to fit, but one judgement cannot tell how far this fabric stretches.

## Limits

- Neighbouring edges are taken as independent. If tension drifts slowly along a piece, the intervals are too narrow: on made-up pieces with strongly related neighbours, 90 % intervals held about 80 %.
- With one earlier piece, intervals for the next one rest on the assumed 4 %. On made-up pieces they held about 90 % if pieces differ by 5 %, and just under 80 % if they differ by 8 %.
- Stitches that are narrower wherever a piece widens are not modelled. Edges measured in one kind of place say less about another kind than the intervals claim, and [planning again](method.md#going-on-from-a-partly-worked-piece) from edges that all widen fast can make such a piece worse.
- The circumference counts the fabric along the edge. Around a ruffled edge a tape shows less.
- The starting gauge of a new material scales the earlier hat's proportions by the size of the hook and is taken to be uncertain by 20 %.

## Which measurement next

A suggestion ranks what can be measured at the present edge by how much it would narrow down one chosen size. Nothing is suggested if no measurement takes a tenth, and at least a millimetre, off its standard deviation. A tape around the inside is only suggested where a hand fits in.

## Profiles

A profile holds the labels of a material, its starting gauge and all measured pieces. The learned gauge is worked out from these whenever it is needed, so it cannot disagree with them. Measurements that were not taken, have no known place or are doubted stay in the profile and are listed as not used.
