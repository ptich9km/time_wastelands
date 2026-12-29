# art.ts

Zod schemas for the declarative location art block embedded in
world.json (imported by world.ts). Describes how the client paints
a location background: gradient, ground, silhouettes, weather.

Exports:
- `SilhouetteTypeSchema` — ruin, pipe, tree, tower, rubble, cave,
  cover_box, fence, factory, rock, mushroom, anomaly_glow.
- `SilhouetteSchema` — type, normalized x/y (0..1 fractions of the
  view), scale, hex color, optional flip.
- `ArtSchema` — sky as a `[top, bottom]` hex color tuple, ground
  color, up to 8 silhouettes, optional weather
  (`clear/fog/rain/spore_mist`) and fog flag.

Types: `Art`, `Silhouette`.
