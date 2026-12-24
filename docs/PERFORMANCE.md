# Performance

**The machine this was built on has no GPU.** Its browser draws every pixel on the processor, tens of times slower than graphics hardware would. The frame times below therefore say nothing about your laptop or phone. Everything else (simulation, geometry, memory, download, script time) carries over.

## On a real GPU

Nobody has measured this yet. It takes about a minute:

```bash
npm run build
npm run measure -- --gpu
```

This opens a window, plays the first experiment on this machine's graphics hardware at 1440 × 900 (2×) and in a phone layout (3×), and prints the table below for it. The two lines to look at are *frame time, playing* (16.7 ms is 60 frames per second) and *resolution it settled on* (100% means nothing had to be reduced). The mode itself was tried here in a window on a virtual display.

## Measured here

Intel Xeon at 2.10 GHz, 4 cores, Node 22.24, Chromium with the SwiftShader software renderer. Lowest and highest of three runs of the production build.

| Independent of the GPU | |
|---|---|
| One step of 0.1 ms: your circuit, its control and the recording | 17 to 24 µs, so it runs at 4 to 6 times real time |
| Building circuit and meshes in a worker, low / medium / high detail | 1.8–1.9 / 1.8–2.2 / 2.3–2.6 s |
| Script time per drawn frame | 1.7 to 2.1 ms |
| Draw calls per frame | 20 |
| Frames drawn while paused | 0 |
| JavaScript heap, at the start and after three more circuits | 8 and 10 MB |
| Geometries and textures on the GPU, before and after | 8 and 16, unchanged |
| Download, compressed | 520 kB scripts, 89 kB fonts, 6 kB styles |

Playback normally shows 10 simulated milliseconds per second. That is 100 steps, or about 2 ms of processor time in every second.

| Drawn by the processor, low quality | Desktop, 1440 × 900 at 1× | Phone, 390 × 844 at 1× |
|---|---|---|
| First picture after | 3.3–3.7 s | 3.2–3.3 s |
| Frame time, median | 357–424 ms | 179–205 ms |
| Frame time, 95th percentile | 483–510 ms | 250–262 ms |
| Resolution it settled on, per side | 70–85% | 48–85% |

At two to six frames per second the spikes are the same, but playback falls behind: a frame moves a run by at most 0.1 s of playing time, so that nothing is skipped. The status line says so, and the clock shows the time that really passed.

## GPU memory

Render targets take most of it. They grow with the number of pixels, so each quality tier has a ceiling. The figures are computed by the app, and were checked against every allocation it makes.

| Screen | Quality | Pixels drawn | Render targets |
|---|---|---|---|
| Phone, 390 × 844 | Medium | 1.3 million | 86 MB |
| Full HD, 1920 × 1080 at 1× | High | 2.1 million | 135 MB |
| MacBook Pro 14″, 1512 × 982 at 2× | High | 5.9 million | 388 MB |
| 4K, and anything larger | High | 8.3 million at most | 542 MB at most |

Meshes add 10, 17 or 34 MB (low, medium, high).

## What keeps it cheap

- **Nothing changed, nothing drawn.** A paused scene uses no GPU time.
- **Little to upload.** 6 kB per frame. The shaders work out radius, glow and distance from it.
- **Few draw calls.** All dendrites are one mesh, all axons another, all contacts one instanced mesh.
- **Detail where it shows.** Spines exist only within half a millimetre of the camera. Branches narrower than 1.2 pixels are widened and dimmed, which avoids flicker without extra samples.
- **Resolution last.** When frames take too long, the internal resolution drops in steps while text and plots stay sharp. If that does not help, it goes back up.
- **Heavy work off the main thread.** Circuits, meshes and the 20-seed repeats are computed in workers.
