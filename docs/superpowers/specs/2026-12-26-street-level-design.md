# STREET LEVEL (`streetlevel/`) — design

**Date:** 2026-12-26 · **Status:** direction set in conversation, awaiting Cody's review of this document
**Name:** "Street Level" is a working title.

## What it is

A first-person city builder for Windows, made in Unity. It has two halves that meet:

- **A building game.** You stand in your city and make it with your own hands: ground, roads, and
  buildings put up piece by piece.
- **A city simulation.** It does what *Cities: Skylines* does: zones, utilities, services, traffic,
  transport, money and citizens.

## Decisions

| Question | Decision | Whose |
|---|---|---|
| Point of view | First person | Cody |
| Scope | The same functions as Cities: Skylines, and everything can be built from scratch | Cody |
| Engine | "Unity or Unreal" was left open. Unity: lighter to run and build | Claude |
| Which Skylines | The first game. Base-game functions first, expansion functions in Stage 5 | Claude |
| Look | Realistic modern city from professional art packs, not blocky and not home-made art | Claude |
| Relation to the rest of the repo | Standalone. Not on the Maz engine, not in MAZ ARCADE | CLAUDE.md |

**Functions, not content.** We match what the player can *do* in Skylines. The name, code, art,
maps, building designs, text and sound are our own or licensed. Nothing is taken from that game.

## The idea that joins the two halves: blueprints

Building everything by hand is the fun part, and doing it 500 times is not. So:

1. You build a structure piece by piece and save it as a **blueprint**.
2. You tag the blueprint: home, shop, office, factory or service, plus its density.
3. You can stamp copies by hand anywhere.
4. Zoned land can also grow buildings by itself, as in Skylines, choosing from *your* tagged
   blueprints, the built-in library, or both. This is a switch on each district.

A player who wants to hand-build every building can turn growth off. A player who wants a Skylines
city can leave it on and hand-build only the landmarks.

## How each Skylines function works in first person

| Function | In first person | Stage |
|---|---|---|
| Camera | Walk, run, drive, or fly. A **survey drone** gives an overhead view for long roads and planning; it is optional | 1 |
| Terraforming | Aim and raise, lower, level or smooth the ground | 1 |
| Roads | Drop points while walking, driving or flying. Streets, avenues, one-ways, highways, ramps, bridges, tunnels, sidewalks. Upgrade in place | 1 |
| Placing buildings, props, trees | A see-through preview at the aim point: green fits, red says why not | 1 |
| Building design (Skylines' asset editor) | Done in the world, piece by piece, and saved as a blueprint | 1 |
| Zoning | Paint lots along a road: low/high homes, low/high shops, industry, offices | 2 |
| Growth, demand and levelling up | Lots build on site over time; demand shows on the tablet | 2 |
| Electricity | Coal, oil, wind, solar, hydro, nuclear; pylons and cables you string yourself | 2 |
| Water and sewage | Pumps, towers, pipes, outlets, treatment. Pipes show through the ground while the tool is out | 2 |
| Citizens | Named people with a home, job, age and education. Walk up to one to see their life | 2 |
| Traffic | Cars, trucks and service vehicles use real lanes, lights and junction rules | 2 |
| Pollution, noise, land value, natural resources, wind | Seen and heard in the street, plus map overlays | 2 |
| Garbage | Trucks, landfill, incinerator, recycling | 2 |
| Budget, taxes, loans | The **city tablet**, held in the hand; also a desk in city hall | 3 |
| Fire, police, health, deathcare, education | Build and staff the buildings, watch the vehicles respond | 3 |
| Public transport | Bus, metro, train, ship, plane, cargo. Draw a line by visiting its stops | 3 |
| Districts and policies | Paint a district; set policies and industry specialisation on the tablet | 3 |
| Milestones, land purchase | Population goals unlock tools; buy neighbouring land | 3 |
| Parks, unique buildings, wonders | Placed or hand-built | 3 |
| Outside connections, imports, exports, tourists | Roads, rail, sea and air at the map edge | 3 |
| Information views | Overlays drawn on the real street and on the tablet map | 2–3 |
| Citizen messages, radio | Messages on the tablet; radio in vehicles and on the tablet | 4 |
| Day and night, weather | Full cycle | 4 |
| Map editor, sharing blueprints | Same tools with limits off; blueprints export as one file | 4 |

**Stage 5, expansion functions:** nightlife, tourism, bikes and taxis · snow, heating and trams ·
disasters and early warning · ferries, monorail, cable cars and hubs · green buildings · park areas ·
industry supply chains and post · campuses · fishing, trolleybuses and helicopters · airport areas ·
pedestrian zones · finance districts · hotels · concerts and stadium matches.

## Modes

- **Creative:** unlimited money, everything unlocked.
- **Career:** start with a budget and unlock tools at milestones. Arrives in Stage 3.

## Stages

A game this size is built in stages. Each has its own plan, and ends in something playable and
tested before the next begins.

1. **Builder** — movement, land, roads, piece-by-piece building, blueprints, saving. Creative only.
2. **Living city** — zones, growth, power, water, garbage, people, jobs, traffic.
3. **Running it** — money, services, transport, districts, milestones, Career mode.
4. **Polish** — sound, day and night, weather, tutorial, radio, map editor, blueprint sharing.
5. **Expansions** — the list above, one at a time, in the order Cody wants.

Basic sound, menus and settings are in Stage 1, so that it never feels like a test scene.

## Stage 1 in detail

**Map.** One 2 km × 2 km starting area with hills, a river and a highway at the edge. The map is
stored in tiles so more land can be added in Stage 3.

**Player.** Walk, run, jump, climb stairs. Double-tap jump to fly. One drivable car. Survey drone on
one key. Keyboard and mouse, and a controller. Keys can be changed.

**Tools**, on a hotbar with a build menu:

- **Ground:** raise, lower, level, smooth, paint surface; brush size and strength.
- **Road:** straight, curved, free. Snaps to roads, angles and lengths. Makes junctions by itself.
  Rises into a bridge or drops into a tunnel. Shows slope, and refuses one that is too steep with a
  reason.
- **Build:** foundations, floors, walls, windows, doors, stairs, roofs, columns, railings.
  Snaps to a 1 m grid and to other pieces, with a free-placement key. Paint materials and colours.
  Drag to lay a whole wall or floor. "Repeat this floor upward" makes towers practical.
- **Props:** furniture, street lights, signs, benches, trees, parked cars.
- **Blueprint:** select, name, tag, save, stamp, rotate, mirror.
- **Remove and copy.** Undo and redo at least 100 steps, for every tool.

No structural collapse: a floating piece is allowed. It is a creative builder, not an engineering test.

**Saving.** Manual saves, and an autosave every 5 minutes. A save is written to a new file and then
swapped in, so a crash never destroys the last good one. Saves carry a version number, and later
stages must open Stage 1 cities.

**Shell.** Title screen, new, continue, load, settings (graphics, sound, controls), pause menu.

### Stage 1 is done when

1. A new player can lay a street, build a two-floor house with an interior, save it as a blueprint
   and stamp ten copies, without leaving first person.
2. A save with 20 km of road, 2,000 stamped buildings and 10,000 props loads and matches what was saved.
3. That city holds 60 fps at 1080p, High, on a mid-range graphics card with 8 GB or more, and 30 fps
   at 1080p, Low, on current built-in laptop-class graphics. Frame times are measured in a built
   game, not in the editor.
4. Every tool can be undone and redone, with the city data identical afterwards.
5. No errors in the log over a 30-minute play session, and all automated tests pass.
6. It scores 3 or better on every axis of the Unity `craft-game-floors` visual scorecard.

## Architecture

The rule that matters: **the city is data, and Unity only draws it.**

```
streetlevel/
  Core/        plain C#, no Unity types. Builds and tests anywhere with dotnet
    City/        ids, tiles, the city state
    Terrain/     height edits
    Roads/       road graph, curves, junctions, lanes, slope rules
    Building/    pieces, snapping, structures, blueprints
    Commands/    every change is a command that can be undone
    Save/        versioned format, migrations
  Core.Tests/  unit tests for all of the above
  Game/        the Unity project; uses Core as a local package
    Player/  Tools/  View/  UI/  Audio/  Bootstrap/
  docs/  README.md
```

| Unit | Does | Depends on |
|---|---|---|
| `Core` | Holds the city, validates and applies commands, saves and loads | Nothing |
| `Tools` | Turns aim and clicks into commands; shows the preview | `Core`, `Player` |
| `View` | Listens for changes in `Core` and builds meshes, colliders and levels of detail | `Core` |
| `UI` | Hotbar, build menu, menus, settings | `Core`, `Tools` |

**Flow:** input → tool → command → `Core` checks it → accepted: state changes and `View` updates;
refused: the tool shows the reason. Stages 2 and 3 add simulation beside `Core` in the same way,
running on a fixed step on background threads, so a busy city never stalls the camera.

**Unity setup:** the current long-term-support release of Unity 6 on install day, recorded in the
project; Universal Render Pipeline, Forward+, GPU Resident Drawer.

## The main risk: speed

A city of hand-made buildings seen from the pavement is the hardest case for a renderer. The answers
are in Stage 1, not left for later:

- A finished building is **baked** from its pieces into a few meshes with levels of detail. It
  returns to separate pieces only while being edited.
- Copies of a blueprint share the same baked meshes.
- Interiors draw only when you are near or inside.
- Land, roads and buildings load by tile around the player.
- Later: every citizen exists as data, but only those near the player get a body.

The first job in Stage 1 is a **stress scene** with the numbers in "done when" item 2, using plain
shapes. If it misses the target, the design changes before any art goes in.

## Art and add-ons

- Ready-made packs only, for buildings, vehicles, people, plants, materials and sound. Realistic,
  consistent with each other, and compatible with the render pipeline.
- Free and openly licensed sources first. **Nothing is bought without asking Cody**, with the price
  and a picture.
- Asset Store packs may not be redistributed, so they are **never committed**. The repo keeps a list
  (name, version, source, licence), and the game shows plain stand-ins when a pack is missing.
- Known gap: the first search found mostly low-poly city packs. A realistic set that also comes in
  modular wall, floor and roof pieces still has to be found, before any art is chosen.

## When things go wrong

- **Bad placement:** refused with a plain reason, such as "Too steep: 14%, limit 10%".
- **Damaged save:** offer the previous save and the autosave. Never overwrite the damaged file.
- **Missing pack or blueprint piece:** show a stand-in and keep the data, so nothing is lost.
- **Newer save in an older game:** say so and refuse; do not guess.

## Testing

- `Core` is written test-first and runs in its own CI workflow with `dotnet test`: snapping, road
  joins, slope limits, undo/redo returning identical data, save round-trips, old saves still opening.
- Random sequences of commands, undone and redone, must return to the same state.
- Unity play-mode tests for each tool, plus a scripted run of "done when" item 1.
- The stress scene is measured after each milestone and the numbers are kept in `docs/`.
- After each milestone: play it, fix what is found, test again, until nothing is left.

## Where the work happens

`Core` and its tests can be written on any machine. Everything in `Game/` needs the Unity editor,
which means a session running on Cody's own computer.

## Not in this design

Multiplayer, phone and console versions, virtual reality, and selling the game. None is ruled out
for later.
