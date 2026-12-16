# Realistic Map Creator

**English** · [Português](README.pt-BR.md)

Create a galaxy, a planetary system and a whole planet, with relief, rivers, climate, biomes and resources computed from physical data. The result can be exported to other projects.

> The interface is in Portuguese for now. The code is ready for other languages (`src/textos`), and translations are welcome.

![A planet after 500 million years of plate tectonics](docs/imagens/planeta.jpg)

## What it does

- **Galaxies:** spiral, elliptical, lenticular and irregular, showing the regions more and less favorable to life.
- **Systems:** up to three stars (including white dwarfs, neutron stars and black holes), rocky, gas and dwarf planets, moons, rings, asteroid belts and comets. Orbits follow Kepler's laws, and unstable orbits can end in collisions.
- **Rocky planets**, built in steps: tectonic plates drawn by hand or generated, continents painted by hand, relief and rivers shaped by the plates, and a seasonal climate (temperature, rain, winds, ocean currents, Köppen-Geiger climates and biomes).
- **Resources** on the globe: 27 minerals, 15 rock types, 14 gemstones, soil, fertility and productivity, tied to plate history and climate.
- **Timeline:** billions of years in which plates move the continents and the star ages, with a way back to any computed moment.
- **God Mode** removes the physical limits and lets you edit mountains, rivers and biomes.
- **Export** as a zip with maps (on the program's grid and in latitude and longitude), monthly data, history and images.

Numbers and formulas come from papers and datasets; design choices are marked in the code (`src/nucleo/constantes.ts`).

| | |
|---|---|
| ![Home screen](docs/imagens/inicio.jpg) | ![Köppen-Geiger climates on the flat map](docs/imagens/climas.jpg) |
| ![Chance of copper on the globe](docs/imagens/recursos.jpg) | ![A gas giant with rings](docs/imagens/gigante.jpg) |

## How to use

The [user guide](COMO-USAR.md) explains every screen step by step (in Portuguese).

## Running it

You need [Node.js](https://nodejs.org) 22.12 or newer and a browser with WebGL 2 (Chrome or Edge).

```
npm install
npm run dev
```

Then open http://localhost:5173.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Opens the program for use and development |
| `npm test` | Tests the computations |
| `npm run test:tela` | Opens Chrome, uses the program and measures performance |
| `npm run verificar` | Checks the code for type errors |
| `npm run build` | Builds the final version into `dist` |

## Layout

| Folder | Contents |
|---|---|
| `src/nucleo` | Formulas and simulations, independent of the screen |
| `src/dados` | Radiation tables used by the climate model |
| `src/processos` | Runs the computations off the main thread |
| `src/estado` | Open data, undo and redo |
| `src/armazenamento` | Save format and file. `exemplos` holds version 5 and 6 saves to test conversion |
| `src/visual` | 3D (Three.js) |
| `src/telas` | Buttons, sliders and warnings (Svelte) |
| `src/textos` | Interface text, one file per language |
| `ferramentas` | Conversion of the original tables |
| `testes` | Browser tests, and a reduced Earth used to check the climate |

## Saves

The program saves automatically in the browser, one galaxy per save. "Baixar galáxia" (download galaxy) creates a `.galaxia` file (a zip with the data, no 3D models) that can be opened in another browser from the home screen. Clearing the site's data deletes the galaxies saved in it.

## License and third-party data

- Code under the [MIT license](LICENSE).
- The radiation tables in `src/dados` were converted from [HEXTOR](https://github.com/BlueMarbleSpace/hextor), by Haqq-Misra and Hayworth, under the MIT license. The notice is in `src/dados/LICENSE-HEXTOR.txt`.
- The libraries and data included in the built program (Three.js, fflate, idb and the HEXTOR tables) keep their own licenses, listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). `npm run build` copies this file and `LICENSE` into `dist/`.
- The test file `testes/dados/terra.bin` (not used by the program) was reduced from ETOPO5 (NOAA/NGDC, public domain) and from the University of Delaware air temperature and precipitation climatologies by C. J. Willmott and K. Matsuura: data provided by the NOAA PSL, Boulder, Colorado, USA, from their website at https://psl.noaa.gov. Details in `testes/dados/LEIAME.md`.
