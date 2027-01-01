# Credits

Everything you see and hear in Milk Run is made in this repository. The game uses no outside pictures, models, fonts, music, or recordings.

| What | Where it is made |
| --- | --- |
| Engines, wagons, buildings, trees, people, and decorations | Built from simple shapes in `src/render` |
| Ground, water, track, light, and weather | Shaders and meshes in `src/render` |
| Pictures in the panels | Photographed from the same models by `src/render/booth.ts` |
| Icons and the logo | Drawn in `src/ui/icons.ts` and `src/ui/logo.ts` |
| Music and sound effects | Synthesized in `src/sound.ts` |
| Names, letters, and descriptions | Written for this game in `src/sim` |
| Letters on the screen | The fonts already on your device |

## Software

| Name | License | Use |
| --- | --- | --- |
| [three.js](https://threejs.org/) | MIT | Draws the world. It is the only library in the finished game |
| [Vite](https://vite.dev/), [Vitest](https://vitest.dev/), and [TypeScript](https://www.typescriptlang.org/) | MIT, MIT, and Apache 2.0 | Build and test the game |
| [Playwright](https://playwright.dev/) | Apache 2.0 | Plays the game in real browsers for the checks |
| [sharp](https://sharp.pixelplumbing.com/) | Apache 2.0 | Makes the icons and the pictures in the README |
