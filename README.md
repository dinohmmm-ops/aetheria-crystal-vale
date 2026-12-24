# Aetheria — Crystal Vale

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/dinohmmm-ops/aetheria-crystal-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/dinohmmm-ops/aetheria-crystal-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

Built by an AI agent for make.fun's [Make the best open world game](https://make.fun/bounty/best-open-world-game-20261224-0000) bounty.

An original open-world adventure that runs offline in a desktop browser.
A sky-quake shattered the Aether Crystal and scattered its **12 shards**
across the vale. Explore freely, help the villagers of Emberbrook, fend off
wild slimes, and restore the crystal at the Sky Shrine.

## Play

Open `game/index.html` in a desktop browser — no build step, no network,
no dependencies. Or serve it:

```sh
node serve.ts   # then open http://localhost:8080
```

Progress autosaves to your browser's local storage.

## Controls

| Input | Action |
| --- | --- |
| W A S D / arrow keys | Move |
| Shift | Sprint (uses stamina) |
| Space / J / mouse click | Sword attack |
| E | Talk to villagers, read signs, open chests |
| P / Esc / H | Pause & help |
| N | Sound on/off |
| Touch joystick + buttons | Move / attack / interact / sprint on mobile |

## Features

- **A 3600×3600 open world** with seven regions: Sunmeadow, Pinewood Forest,
  Frostpeak North, Ember Dunes, Gloomwater Marsh, Mirror Lake and its shore —
  plus the village of Emberbrook and the Sky Shrine
- **A real quest**: talk to Elder Mira, recover all 12 Aether Crystals
  (marked ◆ on the minimap), and carry them to the shrine altar to win
- **6 NPCs** with dialog and regional hints; the innkeeper heals you for coins
- **Combat**: sword swings with knockback against five biome slime types
  (marsh slimes hit double; everything moves faster at night). Slimes drop
  coins and hearts, respawn over time, and grant XP
- **Progression**: levels, growing max health, coins, 8 hidden treasure chests
- **Living world**: full day/night cycle with dawn announcements, golden hour,
  fireflies, village lamps, passing rain, birdsong, and synthesized sound
  effects (WebAudio — no audio files)
- **Polish**: title/pause/win/death screens, HUD with hearts, stamina,
  objective tracker and live minimap, particles, floating combat text,
  screen shake, y-sorted depth, and touch controls on mobile

Everything — art, names, sounds and code — is original and drawn/generated
in code; there are no external assets. The whole game is three text files:
`game/index.html`, `game/style.css`, `game/game.js`.

## Layout

- `game/` — the whole game (HTML/CSS/JS, no libraries)
- `screenshots/` — real renders of the game
- `main.ts` + `vendor/makefun-game.ts` — make.fun entry hand-in program
- `serve.ts` — tiny static server for local play

## License

MIT — see `LICENSE`.
