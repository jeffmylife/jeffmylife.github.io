# Nocturne

## The walk

The eight places share one 3D scene. The title, free walk, guided walk and offline edition all use that scene. The [place menu thumbnails](../../public/nocturne/places) and [link preview](../../public/nocturne/cover.webp) are captures from the renderer.

Ilyr, the sword, the two architectural scans, the brocade, the rose, the halo and the court paving come from [Ashen Vespers](../vespers/ART.md). That document lists the base mesh licenses, image sources, adaptations and generation prompts.

The [sky](../../src/experiences/nocturne/sky.ts) is procedural. The eclipse and stars provide fixed points of reference for the [clouds](../../src/experiences/nocturne/clouds.ts), the windblown lower layer and the aurora above the orchard. The [distant city](../../src/experiences/nocturne/city.ts) is generated as rings of spires, buttresses and arcades at different distances. Nocturne and its offline download no longer load the storm panoramas from the duel.

The new bridges, catkins, candle banks, piers, robed figures, poppies, votive blades, hanging chains, ribs, masonry and window surrounds are assembled in [the scene builders](../../src/experiences/nocturne). The music and environmental sound are [synthesized in the browser](../../src/experiences/nocturne/sound.ts).

## New materials

The built-in image generation tool made these five texture maps. The source images were encoded as WebP. These are the generation prompts.

### [flagstones](../../public/nocturne/flagstones.webp)

```text
Use case: photorealistic-natural. Game environment material. Make ONE seamless square texture of a section of old gothic cathedral floor, about 5 meters square, perfectly orthographic straight down, filling all four edges. It must tile as an albedo texture. Staggered courses of irregular large rectangular blue-grey charcoal slate paving slabs, 6 to 8 slabs across, tightly fitted with narrow dark weathered seams. Vary the proportions and orientation of the ancient flagstones. Slightly raised worn edges, water-darkened pits and fine silver grain. Hairline faults, little flecks of pale lichen in some seams, fine gritty sediment. Hyperreal scanned archaeological material with exquisite tactile detail. Even neutral cloudy soft lighting, medium dark values with nuanced tonal separation. No cast shadow, no reflection, no gold, no decorations, no inscription, no plants, no objects, no gradient or vignette or perspective. Identical feel along all four edges.
```

### [frieze](../../public/nocturne/frieze.webp)

```text
Use case: photorealistic-natural. One ultrawide 3:1 game architectural material texture. Orthographic straight frontal museum scan, edge to edge, no margins or background. One continuous horizontal high relief Gothic frieze carved from weathered dark grey limestone, depicting a long procession of nine anonymous robed mourners in heavy hooded cloaks with deep folds and lowered heads. Each figure stands inside a slender trefoil niche carved in the stone. At the top and bottom thin eroded stone cornices with traces of extremely tarnished dull antique gold filigree and tiny repeating leaf moulding. A long-lost royal tomb in an original dark fantasy world. Centuries of wear, tiny chips and microcracks. Subtle soft light from above, convincing occlusion in undercuts. Grey muted mineral coloration, consistent value edge to edge, tiling horizontally. Full length figures from hem to head. Camera precisely square to wall, perfect symmetry and architectural detail. No words, lettering or borders outside the panel, no modern elements, no physical people.
```

### [canticle](../../public/nocturne/canticle.webp)

```text
Use case: stylized-concept. Texture asset for a ruined cathedral. A single monumental, haunting early-Renaissance fresco covering all edges of the image. Very wide landscape 2.4:1. Flat front orthographic reproduction, no setting or frame. Original strange sacred art. In the center a regal androgynous saint wearing a white elongated horned stag bone mask and black and gold liturgical vestments with an enormous engraved halo of aged gold leaf behind their head. Black feather wings trail down. They are gently carrying a tiny burning star in cupped gauntlets, and an immense crowd of veiled pilgrims holding little lanterns crosses a narrow crumbling stone causeway rising from the left and descends towards a drowned citadel at right. Far delicate thin spires silhouetted in faded blue. An eclipse and sinuous orbit lines in a star filled obsidian sky. Fantastic exquisite workmanship, tempera, intricate antique gilding, dark umber, deep ultramarine, dull madder red. Moving, mournful, humanistic. The paint is finely distressed by age, thin cracks and specks of flaking gold. No text, no title, no letters, no modern effects or vignetting, no photograph of a room. Full bleed edge to edge painting.
```

### [lancet](../../public/nocturne/lancet.webp)

```text
Use case: photorealistic-natural. A single extremely tall narrow richly detailed stained glass artwork for a 3D Gothic ruin, straight front-on texture, portrait 1:2.7. Fill the ENTIRE rectangular image edge to edge with luminous intricate stained glass, no surrounding masonry, no blank background, no perspective. One wistful hooded female pilgrim in a cascading midnight blue cloak and wine red robes, head slightly bowed, standing in profile holding a luminous gold oil lantern with both hands in front of her chest, a circle of pale yellow glass around her head. Tiny exquisitely detailed gold stars and ivory vine tracery around her against saturated deep sapphire glass. Heavily defined dark black irregular lead cames and hundreds of small pieces of textured old jewel-like glass. Luminous medieval cathedral craftsmanship, realistic backlighting. No text, letters, borders, empty margins, modern things or logos. The bottom, sides and very top are deep indigo mosaic patterns.
```

### [orrery](../../public/nocturne/orrery.webp)

```text
Use case: stylized-concept. A square PBR texture asset for an original dark fantasy cathedral. A single PERFECT CIRCULAR Gothic rose window seen exactly straight-on at midnight. The circular pane fills 98% of a square frame and is centered in it, black in the tiny corners outside the circle. Extremely fine, restrained, tactile medieval leaded stained glass, intricately assembled from small irregular pieces. Dominant deep Prussian blue and cyan blue flashed glass, lapis, glints of silver-white and tiny accents of very warm pale amber. In the very center a black sun with an exquisite fine warm gilded corona. Two ghostly tall branching ivory antlers curl up around the black sun, branching and interlocking with twelve outer radiating ogival petals of delicate gothic tracery. The petals enclose ornate angelic wings, crescent moons and filigree constellations in the manner of a 13th century astronomical instrument, very intricate Radial symmetry with an emphatic simple central motif that reads at a distance. Dark aged slightly mottled glass with beautiful painted detail and backlit blue glass, sparkling flecks like faceted gems. Pure front orthographic albedo of one window with a clear dark lead outline. No perspective, no surrounding stonework, no architecture outside the pane, no photograph of the room, no shadows cast outside, no glow halos in front, no words, no letters, no symbols from existing games or religions, no watermark. Both outer and inner frames centered at the same point. Entire circle visible, almost tangent to all four sides.
```
