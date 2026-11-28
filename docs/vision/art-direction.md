# Sheep: art direction

Codename: `Sheep`.

The art bible: what every image, model and screen of the game follows. Agents put the style words first in image prompts and the avoid list in negative prompts; critics check work against the do and don't rules. `art-direction.toml` has the same, machine-readable.

A sunny, toy-like British pasture in flat-shaded low poly: faceted round trees, layered hills fading into haze, chunky box-built sheep, a black-and-white collie and the shepherd in his spacesuit. It must read from high above on a phone: a white flock on green grass, warm earth at the pen, red flags on the gate. Cheerful, calm and a little comic.

## Style words

low-poly, flat-shaded, toy diorama, sunny British pasture, soft distance haze, chunky silhouettes

## Avoid

photorealistic, gritty, night or dark scenes, neon, heavy outlines, busy textures, gore

## Palette

- `#3f7fd0` Sky
- `#cfe0ee` Horizon haze
- `#6c9a5c` Hill
- `#c9dcb4` Rough grass
- `#f4f2ea` Wool
- `#2a2522` Sheep face
- `#7d6341` Fence post
- `#a0865a` Rail
- `#d9412f` Gate flag
- `#f5c230` Golden ewe
- `#b9a27c` Handler robe

## Do

- The flock reads as white shapes on green at phone size
- One sun, soft shadows
- Colour carries gameplay: gold ewe, blue bellwether, red alarm, amber and green gates
- Keep the field open; trees stand outside the fence

## Don't

- No textures beyond the grass and straw tiles
- No gameplay colours (alarm red, gate amber) on scenery
- No scenery that hides the flock

## Reference cards

- **Current look: handler's view** (`v_fb49u`)
  PoC 3D (three.js). Flat-shaded low-poly, faceted round trees, layered green hills fading into haze, a bright sky dome and procedural speckled grass. Cheerful, clean and readable.
  Files: 20-art-handler.png
- **Current look: down the dog's eye** (`v_gup3x`)
  The flock reads clearly at ground level. Sheep are chunky boxes in white wool with black faces and legs, and the special sheep are tinted (pink, blue, brown). Soft shadows anchor everything to the grass.
  Files: 23-art-dog2.png
- **Current look: pasture overview** (`v_x5fnf`)
  Default orbit camera, HUD hidden. The fenced field, the sandy paddock pen, stands of trees and a black bull. The palette is almost all greens, with warm earth for the pen and gate mouth.
  Files: 25-art-pen.png
- **Key image: The shepherd and his dog Doug** (`v_bskne`)
  Every 3D run opens on the handler and his collie at the gate, then pulls out to the pasture.
  Files: 24-art-intro.png

## From the decisions

_No decisions listed._

Last changed 2026-11-19 22:45 UTC by Pete.
