# Nocturne

## The walk

The eight places share one 3D scene. The title, free walk, guided walk and offline edition all use that scene. The [place menu thumbnails](../../public/nocturne/places) and [link preview](../../public/nocturne/cover.webp) are captures from the renderer.

The sword, the two architectural scans and the masonry come from [Ashen Vespers](../vespers/ART.md). That document lists the base mesh licenses, image sources, adaptations and generation prompts.

The [sky](../../src/experiences/nocturne/sky.ts) is procedural apart from the moon texture. The [clouds](../../src/experiences/nocturne/clouds.ts), the [sea of cloud](../../src/experiences/nocturne/sea.ts) and the aurora above the orchard move with the same wind. The [distant city](../../src/experiences/nocturne/city.ts) is generated as rings of spires, buttresses and arcades at different distances.

The whale, tree, flowers, meadow, herons, lotus bowls, paper lanterns, candle banks, orrery, bell and bridges are assembled in [the scene builders](../../src/experiences/nocturne). The music and other sounds are [synthesized in the browser](../../src/experiences/nocturne/sound.ts).

## New materials

Codex made these nine textures with its built-in image generation tool. The source images were cropped and encoded as WebP. These are the generation prompts.

### [flagstones](../../public/nocturne/flagstones.webp)

```text
Use case: photorealistic-natural. Game environment material. Make ONE seamless square texture of a section of old gothic cathedral floor, about 5 meters square, perfectly orthographic straight down, filling all four edges. It must tile as an albedo texture. Staggered courses of irregular large rectangular blue-grey charcoal slate paving slabs, 6 to 8 slabs across, tightly fitted with narrow dark weathered seams. Vary the proportions and orientation of the ancient flagstones. Slightly raised worn edges, water-darkened pits and fine silver grain. Hairline faults, little flecks of pale lichen in some seams, fine gritty sediment. Hyperreal scanned archaeological material with exquisite tactile detail. Even neutral cloudy soft lighting, medium dark values with nuanced tonal separation. No cast shadow, no reflection, no gold, no decorations, no inscription, no plants, no objects, no gradient or vignette or perspective. Identical feel along all four edges.
```

### [lancet](../../public/nocturne/lancet.webp)

```text
Use case: photorealistic-natural. A single extremely tall narrow richly detailed stained glass artwork for a 3D Gothic ruin, straight front-on texture, portrait 1:2.7. Fill the ENTIRE rectangular image edge to edge with luminous intricate stained glass, no surrounding masonry, no blank background, no perspective. One wistful hooded female pilgrim in a cascading midnight blue cloak and wine red robes, head slightly bowed, standing in profile holding a luminous gold oil lantern with both hands in front of her chest, a circle of pale yellow glass around her head. Tiny exquisitely detailed gold stars and ivory vine tracery around her against saturated deep sapphire glass. Heavily defined dark black irregular lead cames and hundreds of small pieces of textured old jewel-like glass. Luminous medieval cathedral craftsmanship, realistic backlighting. No text, letters, borders, empty margins, modern things or logos. The bottom, sides and very top are deep indigo mosaic patterns.
```

The seven textures below also shared this brief:

```text
World: a moonlit drowned cathedral city, wondrous and tender, hopeful, like a storybook for adults. Medieval European craftsmanship. ABSOLUTELY AVOID in every image: skulls, horns, antlers, goats, hooded or robed cultists, black suns, eclipses, pentagrams, occult or ritual circles, runes, blood, thorns, spikes, letters, words, watermarks. No people unless stated.
```

### [mural](../../public/nocturne/mural.webp)

```text
very wide landscape, about 2.4:1 (e.g. 1942x809), full bleed, no frame. A monumental early-Renaissance fresco in tempera and gold leaf. An immense gentle whale made of night sky swims left to right across the whole picture through a starry lapis heaven, its body filled with fine gold constellations, its long pale throat grooves softly lit, a kind eye. Below, a calm sea reflecting a large ivory full moon; a pale city of slender towers and domes with hundreds of tiny warm lit windows; small boats with golden lanterns looking up; white swallows and white flowers. At the far right the horizon is turning rose-gold with dawn. Palette ultramarine, lapis, ivory, gold leaf, blush. Fine craquelure and flaking gold. Joyful awe. Flat frontal reproduction, no wall around it.
```

### [rosenight](../../public/nocturne/rosenight.webp)

```text
square. A single PERFECT CIRCULAR Gothic rose window seen exactly straight on, filling 98% of the square, centred, pure black corners outside the circle. Backlit medieval stained glass: sapphire, cobalt, cyan, pearl white, small touches of warm amber. In the centre a luminous pearl-white full moon with a soft face-free surface. Around it twelve petals holding white swallows in flight, curling waves, moon phases and white water lilies. Dark lead cames, delicate stone tracery, strict radial symmetry, jewel-like.
```

### [rosedawn](../../public/nocturne/rosedawn.webp)

```text
square, same geometry rules as 2 (perfect circle, 98%, centred, black corners). Backlit stained glass of a sunrise: centre is a radiant golden-ivory rising sun with soft petal-like rays, twelve petals of apricot, honey gold, blush rose, cream and pale sky blue holding small songbirds, wheat, apple blossom and lilies. Luminous, warm, joyful. Very little dark red. Strict radial symmetry.
```

### [banner](../../public/nocturne/banner.webp)

```text
portrait 2:3 (e.g. 640x960 or larger same ratio), full bleed flat cloth texture, straight-on, gently hanging folds. Deep midnight teal-blue woven silk brocade with subtle tone-on-tone wave damask. In the upper-middle one large embroidered emblem in pale antique gold and ivory thread: a leaping whale curved inside a slender crescent moon with seven small stars. Delicate gold wave-and-lily border down both sides, old gold fringe at the bottom, softly worn. Medium-dark values, clean and noble.
```

### [tides](../../public/nocturne/tides.webp)

```text
ultrawide 3:1, edge to edge, tiles horizontally, orthographic frontal museum scan of a high-relief carved limestone frieze, weathered mid-grey, no background or margins. A continuous flowing procession of sea and garden: whales, dolphins, herons, swallows, curling waves, water lilies and willow branches, inside slender trefoil arches with little leaf mouldings top and bottom. Soft light from above, convincing deep undercuts. No people.
```

### [inlay](../../public/nocturne/inlay.webp)

```text
square 1:1, orthographic straight down, a cathedral courtyard floor: large irregular blue-grey slate flagstones filling all four edges, tightly fitted, medium-dark, with a restrained thin worn-brass and pale mother-of-pearl inlay: a large circle of gently curling waves near the edge, a ring of eight moon phases, and in the centre two whales circling each other like a calm eddy, around a small lily. Elegant and decorative like a mariner's chart, clearly NOT a magic circle: no star polygons, no rays, no spikes. Even neutral overcast light, no shadows, no vignette.
```

### [moon](../../public/nocturne/moon.webp)

```text
square 1:1, photoreal telescopic full moon, perfectly centred, disc diameter exactly 96% of the image width, pure black background, crisp maria and rayed craters, high detail, slightly warm ivory, even frontal illumination, no glow, no stars, no text.
```
