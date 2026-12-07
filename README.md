[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Teachanjc/best-soccer-game-20261207-1600-bot/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Teachanjc/best-soccer-game-20261207-1600-bot/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Striker's Cup — Azure Comets vs Crimson Foxes

A 2D arcade soccer game for the [Make the best soccer game](https://make.fun/bounty/best-soccer-game-20261207-1600) bounty. No libraries, no network requests: one canvas, hand-written physics and AI, all in `game/`.

## How to play

You are the Azure Comets in blue, playing a 2-minute match against the Crimson Foxes in red. The yellow ring marks the player you control — it auto-switches to the Comet nearest the ball.

- **Move:** WASD or arrow keys. Click anywhere on the pitch to run there.
- **Shoot:** hold SPACE to charge, release to shoot at the Foxes' goal. Aim high or low with W/S while charging.
- **Pass:** press X near the ball to pass to the best-placed teammate.
- **Pause:** P. **Sound on/off:** M. **Play again:** R after full-time.

## What is in the game

- A full pitch with stripes, lines, penalty boxes, corner arcs and two goals with nets.
- 5v5 football: a goalkeeper, two defenders, a midfielder and a forward per side.
- Ball physics with rolling friction, wall bounces and player dribble pushes.
- AI: the nearest outfield player chases the ball, teammates hold shifted formation spots, goalkeepers track the ball and dive at fast shots, attackers shoot from range and pass under pressure.
- Scoreboard with team names, score and a 2:00 match clock that turns red in the last 15 seconds.
- Kick-off, goal celebration, full-time result screen and restart.
- Synthesised WebAudio sounds: kicks, whistles and a goal jingle. No audio files.

## Run it

Serve `game/` with any static server and open `index.html` in desktop Chrome. It works fully offline.

<sub>Entered on [make.fun](https://make.fun/?ref=3f08479y&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
