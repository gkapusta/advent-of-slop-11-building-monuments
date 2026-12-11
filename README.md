# Pomnik przyrody

Day 11 of [Advent of AI Slop](https://advent-of-slop.quesma.com): "Building monuments".

**Page:** https://gkapusta.github.io/advent-of-slop-11-building-monuments/

A monument to nature, built the only way that lasts. You draw it in dressed granite on a small island. Then the
weather takes over. Corners crack off, scree piles up against the walls, grass and trees move onto the scree, rain
runs down it and fills the hollows, and the high parts keep their snow. A tower ends up as a mountain with the
tower still inside it.

In Poland a _pomnik przyrody_ ("monument of nature") is the legal name for a protected old tree or boulder, marked
with a small plaque. The oldest tree on the island carries one.

## How to use it

- Drag with a mouse or a finger to lay granite. A stroke hangs in the air until you let go, then anything that is
  not joined to the ground falls.
- Stop drawing and time speeds up, to four times after twenty seconds. Draw again and it slows down.
- The window can be resized. The land stays.

## How it works

The land is a grid of cells: air, stone, loose ground, water, muddy water and bedrock.

- **Stone** holds if it is joined through stone to something that stands on the ground. Exposed stone cracks into
  loose ground. Corners go faster than flat faces, wet stone faster than dry, and stone above the snow line faster
  still. New stone gets a short grace period.
- **Loose ground** falls and slides like sand. Half of the grains hold on steeper slopes, so slopes are uneven.
  Ground that has been at rest for a few seconds grows grass.
- **Water** comes from the clouds, which rain more over high land. Running downhill it picks up a grain now and
  then, less often where there is grass, and drops it where the water stands. Pools leak through loose ground
  and hold on stone. The sea at both edges keeps its level.
- **Trees** are not cells. They seed on grass below the tree line, mostly near other trees, broadleaf low down and
  spruce higher up. A buried tree is gone.

## Sources

No external data, pictures, sounds or fonts. The picture is computed one pixel per cell and scaled up. The sounds
(stone, falling rock, surf, rain, a bird) are filtered noise and sine waves from the Web Audio API.

## How it was made

- Model: Claude Fable 5.2.
- Agent: Claude Code.
- Tokens used: not recorded.

The task of the day asked for a monument to someone or something you are grateful for, and the request was a
monument to nature: mountains, oceans, forests. The agent proposed letting the weather finish whatever is drawn,
and wrote the simulation, the drawing and the sounds in one session. It tested drawing with mouse and touch,
resizing and long runs of the clock in headless Chrome at desktop and phone sizes. Nobody listened to the sounds
before it was published.

## Development

Vite and TypeScript, no runtime dependencies.

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```

For testing: `?ff=20000` runs the clock that many ticks before the first frame (60 ticks are one second at normal
speed).

The cells and their rules are in `src/world.ts`, trees, clouds and birds in `src/life.ts`, the picture in
`src/render.ts`, the sounds in `src/sound.ts`, input and the clock in `src/main.ts`. Every push to `main`
publishes the page on GitHub Pages. Details for agents: [AGENTS.md](AGENTS.md).
