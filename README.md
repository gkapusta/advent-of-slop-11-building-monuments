# Pomnik przyrody

Day 11 of [Advent of AI Slop](https://advent-of-slop.quesma.com): "Building monuments".

**Page:** https://gkapusta.github.io/advent-of-slop-11-building-monuments/

A monument to nature, made by leaving a monument alone. A stone temple stands on a small island with nobody in it.
The years go by and everything else moves in.

- Creeper climbs the walls from the ground and lets strands down from the ledges. One kind turns red in autumn
  and drops its leaves, the other is ivy and stays green.
- Bushes, birches and oaks seed on the roofs and towers, a wood grows around the foot. Nothing prunes the
  trees, so they get a cell taller every year. The oaks send pale roots down over the walls, and roots crack the
  stone they stand on.
- Cracks run through the stone, patches of the face fall in, corners and whole pieces break off. Most of it
  falls as dust, the rest lands as rubble. Grass and flowers grow on the rubble.
- Rain collects in pools on the roofs. In winter it snows, the pools freeze, the trees are bare.
- Hares come first, then a fox, deer and wild boar. Nobody keeps their numbers down either. Storks nest on
  two of the towers from spring to late summer, while the towers stand.
- The sun is higher and the days are longer in summer.

After ten years the temple is mostly green. After twenty it is a wood in the shape of a temple, and for a while
it stays that way: about three quarters of the stone are still there underneath. From year 40 nature stops
holding back. Walls crumble, bigger pieces fall, roots rot the buried stone, and the wood sinks with the ground.
By about year 90 there is next to nothing left of the building: a low hill with flowers, trees and a plaque.

In Poland a _pomnik przyrody_ ("monument of nature") is the legal name for a protected old tree or boulder, marked
with a small plaque. The oldest tree on the island carries one. After 15 years the temple gets one too.

The temple is modelled on the outline of Angkor Wat: lotus bud towers on stepped terraces, with pillared
galleries. The climate is not Cambodian. It has four seasons and it snows.

## Controls

- **1×, 3×, 10×**: how fast the years pass. At 1× a year takes 24 seconds.
- **sound**: off at the start. Surf, rain, birds, and a rumble when something big comes down.

There is nothing else to do. It runs on its own.

## How it works

The land is a grid of cells: air, stone, loose ground, water, muddy water and bedrock.

- **Stone** holds if it stands on the ground or on stone that holds, or sticks out from it by no more than six
  cells. Flat walls last. Corners, ledges and cracked stone crumble, faster in frost. Now and then a larger piece
  comes loose: a fifth of it lands as rubble, the rest is dust. For forty years the losses slow down as the temple
  shrinks and stop when three quarters of it are left. After that flat walls crumble too, the pieces that fall
  get bigger, and stone that lies under soil rots away, until almost none is left around year 85.
- **Loose ground** falls and slides like sand. Ground that has been at rest for a few seconds grows grass, and
  rubble that has lain for a couple of years is drawn overgrown.
- **Water** comes from the clouds, runs downhill, takes a grain along now and then, soaks into loose ground and
  stands on stone. The sea at both edges keeps its level.
- **Creeper** is a layer over the cells. It spreads from grass and from its own edge, mostly upward, where
  there is a wall to hold on to or creeper to hang from, and takes the best places first.
- **Trees and animals** are not cells. Trees seed on grass and on old roofs. Animals walk along the ground and
  turn back at water and at steps higher than two cells.

## Sources

No external data, pictures, sounds or fonts. The picture is computed one pixel per cell and scaled up. The sounds
are filtered noise and sine waves from the Web Audio API.

## How it was made

- Model: Claude Fable 5.2.
- Agent: Claude Code.
- Tokens used: not recorded.

The task of the day asked for a monument to someone or something you are grateful for, and the request was a
monument to nature. The first version asked the visitor to draw a monument that then weathered into a mountain.
That was hard to understand, so it became a finished building that nature takes over on its own, with seasons and
a speed control. A second round made the takeover about twice as fast and let it get out of hand. A third swapped
the building, a palace modelled on one in Warszawa, for the temple. A fourth added the years after 40, in which
the temple goes altogether. The agent wrote the simulation, the drawing and the sounds, and tested long runs of
the clock and the controls in headless Chrome at desktop and phone sizes. Nobody listened to the sounds before it was published.

## Development

Vite and TypeScript, no runtime dependencies.

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```

For testing: `?ff=20` runs the clock 20 years before the first frame.

The cells and their rules are in `src/world.ts`, plants, animals and weather in `src/life.ts`, the picture in
`src/render.ts`, the sounds in `src/sound.ts`, the controls and the clock in `src/main.ts`. Every push to `main`
publishes the page on GitHub Pages. Details for agents: [AGENTS.md](AGENTS.md).
