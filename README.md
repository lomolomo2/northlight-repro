# Northlight — a from-scratch reproduction

Live: **https://lomolomo2.github.io/northlight-repro/**

A browser recreation of [northlight-thawhouse.vercel.app](https://northlight-thawhouse.vercel.app/): a small timber cabin on a drifting ice floe in the Arctic sea, under the aurora. Written from scratch by Claude in plain JavaScript and [three.js](https://threejs.org/) 0.170 (loaded from jsDelivr), with no build step and no assets — every model, texture, sound and shader is generated in code.

![Home view](docs/home.png)

## What is in it

- Dark-timber cabin with a glazed gable, side annex, solar panels, deck, string lights, chimney smoke, wind turbine and flag, on a cracked ice floe with drift ice around it
- Animated sea, icebergs, an arch, a moon, procedural aurora and clouds
- Weather presets that cross-fade: Calm, Light snow, Sea storm, Blizzard, Thaw, Aurora storm
- Camera modes: Free flight, Guided tour, Walk the ice, Ride a gull, Follow boat
- Procedural ambient sound via Web Audio: wind, sea and waves washing the floe (louder in storms), stove crackle near the cabin, gull calls, ice creaks. Browsers only allow sound after a gesture, so it starts on your first click, tap or key press; the speaker button or `M` mutes and unmutes it
- Works on phones (touch to orbit, pinch to zoom)

![All views](docs/sheet.jpg)

## Run locally

Any static server works:

```
python3 -m http.server 8000
# open http://localhost:8000/
```

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css` | page, UI chrome |
| `main.js` | renderer, camera modes, UI wiring, main loop |
| `sky.js` | sky dome, aurora, moon, stars, clouds |
| `world.js` | sea, ice floe, icebergs, weather |
| `craft.js` | cabin, props, boat, gull |
| `fx.js` | snow, smoke, spray particles |
| `audio.js` | procedural ambient sound |
| `util.js` | shared helpers, procedural textures |

This is an independent reproduction for learning purposes; it shares no code or assets with the original.
