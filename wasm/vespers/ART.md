# Art notes for Ashen Vespers

## The Hollow Saint

Ilyr wears a tapered bone mask with dark antlers, a carved ring of figures, a mantle of torn brocade and three bells. The second phase reveals two fans of 28 split metal feathers. The antlers, halo fittings, bells, feathers, staff, cloaks, architectural details, braziers and magical effects are built at runtime in [the renderer](../../src/experiences/vespers).

## Base meshes and materials

The following public-domain or CC0 sources were adapted for the runtime files in [public/vespers](../../public/vespers). The published assets are optimized derivatives. The original scans and source models stay outside the repository.

| File | Source | Adaptation |
| --- | --- | --- |
| relic.glb | Smithsonian, [White-tailed Deer Skull and Mandible](https://www.si.edu/object/3d/white-tailed-deer-skull-and-mandible:fcc69841-d8be-4103-be0f-143e374c9ce6), USNM EO404749 | Cut and fitted as a mask. Baked ambient occlusion, bone weathering and simplified geometry. |
| saint.glb | Stuffin3D, [Knight Boss Pauldrons](https://stuffin3d.com/en/model/boss-knight-pauldrons) | Reworked armour, joint weights and proportions for the saint. |
| pilgrim.glb | Stuffin3D, [Knight's Breastplate](https://stuffin3d.com/en/model/knight-breastplate) | Fitted and weighted to the broadsword rig. |
| evoker.glb | Stuffin3D, [Hooded Mage](https://stuffin3d.com/en/model/hooded-mage) | Fitted and weighted to the casting rig. |
| burden.glb | Stuffin3D, [Corrupted Greatsword](https://stuffin3d.com/en/model/corrupted-greatsword) | Aligned the hilt and edge to the swinging blade. |
| vesper.glb | Stuffin3D, [Great Scythe of Darkness](https://stuffin3d.com/en/model/shadow-reaper-scythe) | Matched the grip and the scythe head to Ilyr's reach. |
| cloister.glb | Mint, [Ruined Gothic Abbey](https://mint.gg/free-3d-models/ruined-gothic-abbey) | Rescaled and simplified for distant ruins. |
| minster.glb | Mint, [Gothic Stone Cathedral](https://mint.gg/free-3d-models/gothic-stone-cathedral) | Rescaled and simplified for distant spires. |
| masonry.webp and relief.webp | Poly Haven, [Medieval Blocks 03](https://polyhaven.com/a/medieval_blocks_03) | Colour and tangent-space normal maps for the arena masonry. |

The GLBs use meshoptimizer compression and embedded WebP textures. The combatants' joint transforms come from the simulation. All music, room sound and combat cues are synthesized in [audio.ts](../../src/experiences/vespers/audio.ts).

## Image generation

The title illustration and four material or environment maps were generated with the image generation tool. The title illustration appears only in the menus. The fight is rendered from a movable perspective camera with 3D meshes. The following prompts are included verbatim as production records.

### [Title illustration](../../public/vespers/vespers.webp)

```text
Use case: stylized-concept. Asset type: full-bleed 16:9 cinematic title screen illustration for an original dark fantasy dueling game. No lettering at all. A stunning, haunting, detailed masterwork of etched linework and painterly weathered oils, black ink cross hatching, gilding, deep chiaroscuro, a slightly grainy printed metal album cover. Compose a VERY asymmetrical wide landscape. Leave the entire LEFT 48% as extremely dark almost black atmospheric blue-black cloud shadow, minimal and quiet enough for a title to be overlaid later, distant dim cathedral spires lost in shadow at lower left. On the RIGHT, huge waist-up portrait, an original imposing fallen saint knight in profile facing left, hunched and solemn, head bowed. He wears a long ivory bleached deer skull as a helmet with a pair of magnificent branching jagged black antlers, a single pinprick of molten vermilion light from the empty eye socket. Beneath the skull, impenetrably black hood. On his massive shoulders, fantastically detailed overlapping worn blackened gothic fluted plate armor, tiny gold votive chains, small old bronze bells, torn luxurious blood red textile mantle blowing to the right. A colossal circular fine tarnished GOLD metal reliquary halo with spiked rays like a medieval monstrance and fine concentric engravings frames his antlers and head. Behind his silhouette at upper right a brilliant burning tangerine sunset tears through smoky silver storm clouds in a cold slate blue sky. Floating flecks of orange cinder across the lower image. Strong wind, epic, resolute, mysterious, dark. Crisp silver edge-light glancing off metal. The head and its halo fill most of the right half of the frame, skull centred at 71% width and 41% height, black chest armor all the way to bottom. Left half still remains very quiet and shadowed. No weapons in front of his face. No other characters. No text, no border, no game UI, no logos, no watermark, no existing characters. Cinematic wide 16:9.
```

### [Sky panorama](../../public/vespers/sky.webp)

```text
Use case: stylized-concept. Asset type: true seamless 360 degree equirectangular environment map for sky dome in a 3D dark fantasy game, landscape ultra-wide 2:1 panorama, no frame or text. FULL 360 degree environment seen from the top of an impossibly tall ruined tower in the middle of a medieval alpine abyss. No tower, objects or ground near the camera. All surfaces are very far away. The whole bottom half is lost in pale, silvery slate blue volumetric mist, distant hints of hundred gothic cathedral spires, bridges, receding razor mountains, no visible ground. A distant skyline across the equator, very faint, high atmospheric perspective. Whole upper half dramatic ominous smoky navy and steel grey turbulent storm clouds torn open at the center, a broken radiant strip of honey gold and vermilion light slashing diagonally through the thunderheads, backlit cinders of a dying sun above the center skyline. God rays through the clouds, immense scale, haunting beautiful chiaroscuro. Painterly yet semiphotorealistic atmospheric 3D game matte painting, serious and restrained detail. The LEFT and RIGHT edges meet in continuous thick blue grey mist. The horizon is at 50% height. No sun disk, no bridges in foreground, no ground or ledges anywhere, no cliffs near the camera, NO PERSON OR SUBJECT. No lettering or watermark. Realistically lit clouds with delicate light shafts. High dynamic range.
```

### [Terrace paving](../../public/vespers/stone.webp)

```text
Square 1:1 texture map for the floor of an original detailed AAA dark fantasy game in full 3D. Orthographic, exactly overhead view looking vertically DOWN, flat albedo basecolor texture for PBR. Every pixel is worn bluish dark slate stone flagstones with rough irregular tile edges and beautiful subtle pitting. Fine scattered cracks. A SINGLE colossal faint antique tarnished brass and off-white carved circular inlay on the paving, like a gothic cathedral rose window / compass rose / medieval astronomical clock, centered precisely in the square. Its outer ring comes just barely inside all four edges. Concentric engraved gold rings with many fine gothic pointed arch ornaments set into the stone, geometric delicate spokes within the central medallion, little starbursts and arcs, worn away, medieval etching details. Rings hold about 10% of the total surface area and the majority of area should be bare large stone slabs, for a player to stand on. NO shadows, no perspective, no walls rising, no light sources, no objects or figures anywhere. EVEN LIGHTING. All the way to the very corners of the square should be more stone paving, no blank background and no frame. Dignified, desaturated, deep slate blue grey, cracked pewter grey, worn ochre brass. No letters, no numbers.
```

### [Carved halo](../../public/vespers/choir.webp)

```text
Use case: texture-material. Asset type: a SQUARE ultra-detailed PBR albedo texture to map onto a 3D annular reliquary in an original dark fantasy game. A perfect thin circular annulus of intensely elaborate tarnished bronze-gold liturgical repoussé viewed orthographically from precisely the front on matt black. The center is a pure empty black circular HOLE, diam 70 percent of the square. The outer diameter of the gold ring fills 96% of width and height of square. Equal empty margins around the four edges, centered precisely at middle of square. No perspective, no angle, no floor. Ornament covers the full annulus, no extrusions outside the circle. Historical medieval funerary metalwork. Radiating repeating pattern of TWENTY FOUR exquisitely modeled tiny Gothic lancet arches, each containing the bas relief of a different anonymous medieval figure in a hooded robe with hands raised in lament, like a medieval reliquary. They are all standing with their feet pointing inward toward the empty center and heads pointing radially outwards. Blackened recessed shadows, worn chipped warm pale antique gold highlights, fine engraved micro-detail, aged metal, dense filigree, beaded chain trim. Desaturated antique brass, tarnished gold, deep sooty oxidized bronze recesses, subtle centuries of wear. Extremely crisp miniature craftsmanship, somber majestic, ornate, real, highly tactile. Flat even diffuse lighting for game use with fine shading visible inside relief, no cast shadow, no glow, no large reflections. No large symbols, NO LETTERS, no numbers, no lettering of any kind, no logo, no scale, no decorative frame, no body parts beyond the tiny relief. All artwork confined to a single precise circular ring in the EXACT center of square with empty middle.
```

### [Embroidered fabric](../../public/vespers/brocade.webp)

```text
Use case: texture-material. Asset type: PORTRAIT albedo map of a medieval brocade for a moving cloak in an original 3D dark fantasy game. 2:3 ratio. High-end AAA photoreal scanned fabric texture. The ENTIRE rectangle is flat red fabric from edge to edge. No margins. No human or hanger. Orthographic view perpendicular to flat surface, even cloudy daylight, no deep shadows. Deep oxblood and faded crimson velvet with very subtle vertical folds and worn, torn, mottled, soot-stained hem. Dark wine red damask with aged gold embroidery. Down the exact center of the fabric, a single striking heraldic emblem embroidered in pale antique gold silk, a very long straight cruciform BROADSWORD pointing downwards, pierced through a gilded gothic rose window solar halo emitting sharp golden rays, two delicate laurel thorns climbing the blade. The center motif is in the UPPER HALF of the page, the center circle is about 40 percent fabric width. Very top has fabric, emblem starts 10% from top. Faded antique gold thread needlework. The two vertical edges, far right and far left, are framed in VERY thin delicate ornate spiral vine and leaf medieval gold filigree trim, down each long side from very top to bottom. LOWER THIRD fraying into hanging soot stained embroidery and grime, part of red linen, do not draw actual holes. No floor, no framed composition, no black spaces, no empty space beyond fabric. High contrast against blood red yet worn, tangible material threads. Painterly chiaroscuro, finely etched dark fantasy deluxe visual quality. No writing, no symbols of specific properties, no letters, no numbers, no text.
```
