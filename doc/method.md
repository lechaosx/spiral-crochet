# How patterns are derived

`npm run validate` prints the measurements behind the findings at the end.

## Problem

Given an intended surface, a stitch width *w* and a row height *h*, find a sequence of operations, worked without a break from a ring, whose fabric has the size of the surface everywhere. An operation works into the next one or two stitches of the live edge and adds one or two: a plain stitch 1→1, INC 1→2, DEC 2→1. Which stitch that is does not matter. It has a name and an abbreviation for the instructions, and its size is all that is calculated with.

## Surface

The shape is a tube around an axis. Its **meridian** gives the size of each row, as its circumference over 2π, and its height. Nodes divide it into sides and add an outline (aspect, squareness, lobes, twist), a sideways shift, and **fullness**, the fraction of extra stitches in a row. Outlines are scaled to the row's circumference, so the size of a row means the same for every outline.

**Sides and joins.** A design says what each side is, and how two of them meet: at a corner, smoothly (in one direction) or extra smoothly (also with one curvature). The curves are worked out from that, so an arc is still an arc after its nodes have moved. What a side leaves open gives way to a smooth join:

| Side | Always | Gives way |
|---|---|---|
| straight | the line between its nodes | nothing |
| round | an arc of a circle | its bend, up to 60°, so one end can follow a neighbour, the one before if both could lead |
| oval | a quarter of an ellipse, or nearly a straight line where its nodes are almost level or of one size | the directions of its ends, which are otherwise along the axis and square to it, up to 120° from one to the other |
| free | a curve that leaves and arrives along its handles | the directions of its handles, and the curvature at its ends |

Straight sides decide first, then arcs, then ovals, then free sides. Two free sides meet halfway between their handles. Extra smooth takes a free side, because the curvature of the others is settled.

Moving a node can put a join out of reach, such as when the wall below a dome leans too far for the dome to follow. The dome then stays at its limit while a corner opens, and closes the corner again on the way back. Only where the wall points nearly the opposite way does the dome let go, so that it never jumps from one limit to the other. The design keeps both the side and the join. A side with a fixed fabric length keeps its joins too, and is reported if it is too short for them.

A small move of a node thus makes a small change, except in two cases:

- Nodes that meet in one place have no direction between them, so what follows that direction can turn at once.
- A curved side with a fixed fabric length can have that length at two heights. It takes the greater one, and drops to the other where moving a node makes that one impossible.

An oval straightens within the last few degrees before its nodes are level or of one size. What follows its ends turns fast there, but does not jump.

**Between nodes.** The outline and the fullness follow one monotone cubic along the meridian from corner to corner. They ease in and out at smooth nodes, also where such a join is out of reach, and change at an even rate between neighbouring corners. The sideways shift must not ease: rows of a flat brim lie inside one another only as long as none shifts by more than it grows, so a shift that levels off at the rim, while the size still changes at full rate, folds the brim over. The shift is therefore tied to the way in both directions, outward and along the axis. A side by itself leans over as a whole. Where sides are to meet smoothly they share one rate of shift per millimetre outward, that of the side which shifts more, and one along the axis.

**Fabric distance** *S* measures the surface from the tip in the direction the rows are stacked. On a surface of revolution it is the length of the meridian. Elsewhere the spacing of two rows varies around the row, and *S* uses its average over the row's length. Circumference times *dS* is then exactly the area between two rows, so the stitch count agrees with the area.

**Working direction.** Angles count the way the work goes. The instructions name no direction, so either hand can follow them, and the left hand makes the mirror image of what the right hand makes. With the outside towards the crocheter, the right hand works from right to left with the live edge up. Looking at the outside of the start, the angles then run counterclockwise. A drawing where they run clockwise has to be mirrored before a pattern of it is planned or continued. It makes no difference to a shape that is its own mirror image, such as any surface of revolution. For all others the pattern has to say which hand it is for.

**Fabric columns** cross every row at a right angle, because a stitch stands upright on the one below. On a square pyramid they run parallel on the faces and spread at the corners, which is where increases belong; lines of constant angle would spread them over the faces.

**Gauge.** The stitch width *w* applies at the finished top edge of a stitch, in the middle of the fabric. A tape around the outside of a steep edge also goes around the thickness and [reads more](material.md). A stitch whose top is at distance *S* therefore needs the circumference of the surface at *S*.

## The start

An opening of up to one row in radius starts with a **magic ring**, and a wider one with a **chain** joined into a ring, with one stitch in each chain. The limit is how far the stitches of a magic ring reach when it is pulled closed and they lie flat: they cover a smaller opening, and would close a wider one. The shape decides alone.

- A magic ring has as many stitches as fit on the row at *h*, the top of the first round.
- A chain has as many as fit halfway up, at *h*/2. One stitch goes into each chain, so the first round cannot shape, and this is as far off its lower edge as off its upper one. On an upright tube both are the same. On a flat ring each is π *h* / *w* stitches off, which the second round makes up for.

The chain is taken to have no height of its own and to lie along the edge that is drawn. How tightly it is worked is not modelled: if it is tighter than the fabric, the opening comes out narrower than drawn.

## Where a stitch sits

A stitch stands one row above the stitches it is worked into. Its place follows from the operations alone:

- Follow the fabric column through the start of the ring upwards, as a stitch marker that is moved up does. The live edge passes it once per turn, at a boundary that the operations determine.
- The stitches between two passes are one **lap**. They share it evenly, because neighbouring stitches pull each other even.
- Every stitch is worked at full height, so the ring would stand level with a step of one row at its start. The fabric evens that step out over the turn: at turn *t* the working edge is at *S* = *h* (*t* + ½), which puts the ring at *h* on average and each lap one row above the last.

At the end the edge stays level for one turn at the end of the shape. Its stitches shrink from full height to nothing in the model, while the pattern has them worked like all others. A closed shape ends one row before its tip, and the remaining stitches are drawn together.

Rows cannot drift, however long the piece is: they are counted in the fabric and not along an assumed path. The marker is an origin for positions and no more. Stitch counts are compared at every stitch, and nothing has to add up at the marker.

## Error

When *c* stitches have been consumed and *P* produced, the live edge starts at the turn *t_c* of boundary *c* and spans one full turn. With *T(t)* stitches fitting on it between *t* and the place where the column through *t* meets it again, one row on, the error is

> *e* = (*P* − *c*) − *T(t_c)*

the live stitches minus those that fit. An error *e* means a radius off by *e w* / 2π.

A lap is complete before the first stitch is worked into it, so all its *t_c*, and with them the target *G(c)* = *c* + *T(t_c)* for *P*, are known before they are needed. From one *c* to the next, *G* increases by about ϱ, the ratio of the stitch counts of the next row and this one at that place. The exact value for *n* stitches in the lap is 1 + (*C(t+1)* − *C(t)*) / *n*, averaged over the stitch, where *C(t)* is the count that fits a whole row at *t*; the two agree when *n* = *C(t)*.

## Shapes that are not round

The count does not say where in a row to shape. A tube that shifts sideways keeps its count, yet needs increases in front and decreases behind. Moving it by *X* takes at least 2*X*/*w* of each, however long the way.

Each boundary therefore carries its **lean**: how far the stitches below it have been pushed along their rows, ahead of the columns of the intended surface. In every lap it grows by the difference between where the boundary sits, with the lap spread evenly, and where the column from the stitch below arrives. The average over a lap is only a rotation and is left out. The aim for *P* is then *G(c)* − lean: a boundary that is one stitch ahead of its column needs one stitch fewer before it. The correction is limited to the stitches that the row can spare above three, in both directions.

The part of the lean that moves a whole row sideways is also added up over the rows, as the **offset** of the row from its intended centre. Lean carried from stitch to stitch fades where columns end in decreases, which would let the centre wander off over a long piece. The offset does not fade, so it takes the place of the sideways part of the lean.

With at least eight stitches around, the centre of a shifted tube stays within two stitch widths of the intended one in the cases tried, and this does not grow with length. On narrower tubes a steep shift can exceed that, and not every such case is reported. On surfaces of revolution every place in a row is as good as any other, and lean is zero by definition.

## Choosing operations

A design says which of two ways is taken. The one described here places every operation by itself, and the other one works in [even rounds](#even-rounds). Both follow the same spiral, with the same starts and ends.

Operations are planned over the whole live edge, by dynamic programming over the live count. Half a lap of the plan is worked, and the rest is planned again from there. Otherwise shaping that is put off past the end of a plan would cost nothing, and it would gather beside the marker. A plan minimises the sum over all stitches consumed of

- the squared difference between *P* and its aim,
- a cost for each increase or decrease that the shape does not ask for. Increasing where the rows of the shape grow is free, as is decreasing where they shrink. The opposite costs a mean square of ¼ over the live edge, and either costs half of that where the size of the rows does not change. Between an increase and a decrease that cancel there is one stitch more than in the rest of the row, which pushes stitches up to half a stitch off an even row, so a pair has to put more than that right. Without this cost, a tube that fits half a stitch more than a whole count would keep switching between its two neighbours, which fit equally well,
- a cost for shaping close to shaping of the last three turns, if ridge avoidance is on.

On a surface of revolution the live count to aim for only rises where rows grow and only falls where they shrink, so without ridge avoidance only the first term is left, and it is smallest at the nearest whole number. The rest of this section says when that is possible.

**When is ½ possible?** Let *R(c)* be the integer nearest to *G(c)*, ties aside, and *d(c)* = *R(c+1)* − *R(c)* ≥ 0. A sequence with |*e*| ≤ ½ after every operation exists exactly when

1. every *d(c)* is 0, 1 or 2, and
2. every 0 can be paired with a neighbouring 1, using each 1 once.

*Proof.* After every operation *P* must be *R(c)*. A plain stitch and INC therefore cover one step with *d* = 1 and *d* = 2. DEC covers two steps whose sum is 1, a 0 and a 1 in either order. A sequence is thus a tiling of the steps by {1}, {2}, {0,1} and {1,0}, which is the condition. ∎

**In terms of growth.** Let *g(c)* = *G(c+1)* − *G(c)*.

- If all *g* are in [1, 2], no 0 or 3 can occur, so ½ is always possible.
- If all *g* are in [½, 1], two steps add at least 1, so there are never two 0s in a row and each can take the 1 after it. ½ is always possible as long as the piece does not end on a 0.
- If *g* moves freely within [½, 2], a 0 can meet a 2 where shrinking turns into growing, and ½ can be impossible.

The planner keeps ½ wherever the edge grows, as long as the shape is a surface of revolution and ridges are not avoided. Where the edge shrinks it can go a few hundredths beyond, because it also weighs the misfit between two stitches worked together.

**What this means for shapes.** On a surface of revolution without fullness a row can gain or lose at most 2π*h*/*w* stitches per turn, as in a flat disc. Growth therefore stays within 2 wherever a lap has at least that many stitches, and shrinking within ½ wherever it has twice as many. A disc started from its centre is at that limit: its second turn is all increases. Only very narrow parts, or abrupt changes of fullness, ask for more than the operations can do.

## Avoiding ridges

Shaping that lands above shaping of the previous turns forms visible lines. **Ridge avoidance** is the cost, in squared stitches of misfit, of shaping right above shaping of the turn before. Two and three turns before count for a half and a third of it, or the lines would only move there. An operation moves aside as long as the misfit this adds is cheaper, so shaping stays at corners, where moving it is expensive.

## Even rounds

A lap is a round, from marker to marker. In even rounds each has a whole number of stitches and one kind of shaping, spread evenly, as in a pattern written by hand. The spiral goes on from one round into the next without joining.

**Count.** At the end of a round *P* − *c* is its number of stitches, and *T* the number that fits, averaged over the turn that the live edge climbs. The count of the round before is kept as long as it is within ½ of that. Otherwise the round takes the nearest whole number, or comes as near to it as increasing in every stitch or decreasing all the way round can. The last round, which is worked only up to where the edge levels off, makes its whole change on the way there.

**Within a round.** The numbers of plain stitches between shaping differ by one at most, also across the marker. The longer ones stand side by side, which reads as one or two repeats, as long as that puts nothing more than a stitch off its even place. Otherwise they are mixed evenly.

**From round to round.** What is left to choose is where the marker cuts the round. Cuts are tried at every stitch of a gap, in gaps that lie where longer ones meet shorter ones, because cuts anywhere else take more steps to write. Each increase or decrease costs 1/*d*² for the nearest one in each round with shaping below, where *d* is the distance in the fabric. The unit of *d* is the distance they would have if they were scattered evenly, and rounds further down than 2½ of it do not count. The mean of that is weighed against the number of steps in the text of the round, at 0.05 for each, and the cheapest cut is taken. Shaping thus keeps clear of what is below in all directions, so it neither stacks nor drifts around in a constant slant. The text decides only between cuts that look nearly alike. A repeat that begins right at the marker is one step shorter, and would be taken in round after round if the text counted for more.

Lean plays no part. Shaping that is spread evenly pushes no row sideways, so a sideways shift is not followed and nothing gathers at the corners of an outline.

## Going on from a partly worked piece

A piece can be planned again from its live edge, for the gauge that it turned out to have and from the number of stitches that were counted.

**When it is worth it.** A learned gauge is never exactly that of the design, and a new pattern follows the errors of the measurements too. The plan is therefore kept unless the learned gauge puts the largest round ahead or the whole length off by more than two standard deviations, and by more than a stitch or a row. A wrong number of live stitches always takes a new plan. The rule takes the stitches to be of one size in the whole piece. Where all measured edges widen fast, it is safer to measure again where the piece widens less, because stitches that are narrower only there look like a wrong gauge.

**What stays fixed.** The worked stitches, and the place on the shape that the edge had reached when they were worked: after the row that finishes the crown, the brim comes next, however high the rows have turned out. Measuring the finished part again and looking up its length on the shape would instead skip parts that are not made yet, or make parts twice. What lies ahead keeps its dimensions in millimetres, so a new gauge changes the number of stitches and rows still to come.

**Length.** A finished part that is longer or shorter than drawn leaves the whole piece too long or too short. The rest makes up for that, spread over all of it in proportion to how little the shape changes from row to row, and by at most a quarter anywhere. A straight wall takes up all of a few per cent. A widening brim takes up little, because that would change its slope.

**Stitch count.** A difference between the live stitches and those that fit is worked out evenly over the smallest number of turns that adds a slope of no more than one in five. If the shape grows or shrinks to the live count by itself within ten turns, the difference is left to that. A piece that ends sooner does not shorten this. Sizes that come up in the meantime are off by what is left of it, and each node that the edge passes more than one and a half stitches off is reported, with the difference in millimetres.

What is left of either at the end is reported.

**A corrected count** becomes an entry between the operations. Which stitch was missed or added is not known, so missing ones are taken off the front of the live edge and extra ones are added at its end. This puts the marker off by that many stitches at most.

The rest is planned in the way that the design says. In even rounds the round under way is finished first: the part of it that is left brings the edge to the whole number that fits at its end, with the shaping spread evenly over that part. Whole rounds follow. A difference in the stitch count is worked out in both ways alike.

The piece keeps the start that it has, also where the new gauge would choose the other one. If the pattern would have started with the same operations under the new gauge, it is used as it is.

## What is and is not optimal

- ½ is the best worst case any method can promise, because the target passes through half-integers.
- Each plan is optimal for the sum given above, with the laps below as they are. There is no claim about the whole pattern: earlier choices move later positions slightly, and a plan sees one turn ahead.
- In even rounds the count at the end of a round is the nearest whole number, which no other count beats there. Within the round the count changes in steps that are placed for looks, so ½ does not hold between the ends.
- The cut of a round is the best of those tried for the rounds below. No round looks ahead, and other splits into gaps are not tried.
- Nothing is claimed about looks.

## Limits

- **One tube.** Branches, holes, flat panels and short rows are not covered.
- **Rows lie in parallel planes.** A bend is a sideways shift, and uneven row spacing is reported beyond 15 %, which is an assumption and not a measurement. A tube cannot turn past the horizontal.
- **Approximated, not physical.** The approximated positions come from the operations: the size of a row from its live count, its centre from the lean. Rows worked before the gauge was corrected are shown at their place on the shape, not at the height they turned out to have. They do not show outlines that shaping has rounded off, and stretch, drape and stuffing are not modelled.
- **Fullness** makes an edge wave only where the fabric then grows faster than a flat disc or the surface itself. With less, the fabric can lie smoothly and will flare more than drawn.
- **Starts.** Between a magic ring and a chain the number of stitches of a flat start jumps, because the magic ring still counts at the top of its round. From the second round on they agree.
- **Shift against growth.** A smooth join shares one rate of shift outward. Where a flat brim shifts one way by nearly as much as it grows and then as far back, no such rate keeps all rows apart, and it is drawn folded by a few millimetres. A corner there does not fold. Changes of the outline on a flat brim can fold it as well, at corners and at smooth nodes alike.
- **Narrow tips.** Fabric is never narrower than three live stitches. Where the shape is, it is worked as if three fitted, and reported.
- **Misplaced shaping.** A tube of a few stitches cannot spare any to shift sideways. Lean above five stitches, or a centre off by more than two stitch widths by the generator's own estimate, is reported. On tubes under eight stitches the estimate can miss an excess. Both limits are assumptions, set above what whole stitches leave on shapes that can be made.
- **Count given up.** On shapes that are not round the count gives way to lean, and with ridge avoidance also to the shaping below. Where it is more than one and a half stitches off although operations could have met it, this is reported. Even rounds are judged at their ends. In between they are off by design, by more the more stitches a round adds, which is up to 2π*h*/*w* on a round shape. A first round on a chain may also be off by what a flat ring leaves.
- **Layers.** Two places closer than the fabric is thick are reported as layers that touch, and as a crossing where nothing is left between them. The room they need is counted across the fabric, so edges that only meet end to end are none. Places joined by a short way through the fabric belong to one bend and are left out: up to four thicknesses along a column, or six along a row, whose two sides are joined at both ends. A tight bend or a corner of the meridian is reported as such instead. A corner that only the offset or the outline makes is not. Both numbers are assumptions. A fold is therefore reported from a little below its edge on, with the smallest gap found there. Places are looked at one thickness apart. Only on fabric of more than about 50,000 such patches are they further apart, and thin gaps can then be missed. The check is of the drawn surface, not of how the fabric gives way.

## Findings

**How accuracy is measured.** From the instructions and the shape alone: the stitches are linked up again, rows are located by the marker rule above, and the live count is compared with the circumference around the working edge. The marker rule is the primary one because crocheters count rows that way and because fabric evens out along a row. Both ways are measured alike.

- **Round shapes: a small gain.** Counting rows by the marker and without ridge avoidance, the spiral stays within half a stitch on all round shapes tried. Even rounds are off by 1.1 to 1.5 with rows of 6 mm and stitches of 5.2 mm, because their count is right only at the end of each round, and because their shaping is moved to keep clear of that below. Taller stitches make it more: up to 4.3 on the same shapes with rows of 20 mm. On cylinders and very slender horns there is no difference. The typical (root mean square) error is 0.3 stitches against 0.4 to 0.5. For a stitch 5 mm wide the worst cases are mostly 0.4 and 1.1 mm of radius. The same round of 105 stitches of a real hat measured 55 cm around once and 57 cm another time, which is 3 mm of radius, so accuracy is not a strong argument for the spiral.
- **The gain depends on how rows are located.** With the marker started at whichever stitch of the ring is worst for the method, the same patterns are off by 0.5 to 3.1 stitches. The spiral is ahead on nearly all round shapes, by 0.8 stitches at most, and behind where growth accelerates. With every stitch exactly one row above its own parents and nothing evened out, the spiral is off by 0.5 to 2.8 and even rounds by 0.5 to 2.6, with the same exception.
- **Shapes that are not round: placement matters, not the count.** Even rounds keep the count about as well or better, by up to one stitch, but work a straight tube where the shape shifts sideways, and let stitches drift by 8 to 9 places around the row on angular shapes. The spiral follows the shape. Someone who writes rounds for a pyramid would put the shaping at the corners by hand, so evenly spread rounds are a weak opponent there.
- **Shifting sideways** costs about the least possible number of increases and decreases on tubes of 12 stitches and above, up to about 60 % more in the cases tried. It is highest where the size is about half a stitch from a whole count. Narrower tubes need more. A tube that does not shift needs none, whatever its size and outline.
- The count error in stitches does not depend on stitch size, so the error in millimetres shrinks with it.
- A ridge avoidance of 1 removes about two thirds of the shaping that sits above shaping of the turn before, for a worst count error of about 0.8 stitches on round shapes. On angular shapes much of it stays, at the corners.
- **Even rounds stack hardly more than the spiral does** with a ridge avoidance of 1: between none and three tenths of the shaping sits above shaping of the round before, most where a tip has a decrease in every second or third stitch. For two rounds before it is up to half on either.
- **Even rounds are quicker to read**, once the pattern is split by round. On the starting shapes of the app they take up to a third fewer steps, with repeats counted once, and hardly fewer on the cone and the basket. Without the split the cone and the basket take more, because a repeat of the spiral can go on over many rounds.
- **Planning again half way** was tried on made-up spheres, baskets and hats, measured at three rounds and varying the way the material model assumes. Pieces 6 % off the gauge gain: errors in length fall by a fifth to a half, and errors in radius from 2 to 4 mm to about 2 mm or less. Pieces that are as designed lose if they are planned again anyway, by 5 to 8 mm in length. The rule above leaves nearly all of those alone and changes nearly all of the others.
- **Stitches that are narrower only where the piece widens** make planning again harmful, because the gauge measured there is not that of the rest. With stitches 8 % narrower there, the rule leaves most pieces alone half way. On a sphere stopped after 30 % of its stitches, where all measured edges widen fast, it plans about half of them again. A new plan is typically 10 mm off in length there, where the old one would have been right, and its error in radius is nearly twice as large, about 2 mm.
