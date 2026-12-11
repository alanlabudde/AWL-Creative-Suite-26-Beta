import { buildObjectPalette, type PhysicsSettings } from "./body-controls";

export function tibetanLoveSettings(current: PhysicsSettings): PhysicsSettings {
  const palettePreset = "tibetan-tapestry" as const;
  const paletteSize = 16;
  return {
    ...current,
    objectLimit: 184,
    sizeScale: 2.9,
    bodyOutlineWidth: 0,
    objectOpacity: 80,
    universalObjectGravity: -95,
    allowVisualOverlap: true,
    collisionFootprint: 50,
    showCollisionFill: true,
    collisionFillMode: "complementary",
    showDecorativeInnerFill: true,
    decorativeInnerSize: 50,
    decorativeInnerOpacity: 50,
    decorativeInnerFillMode: "complementary-light",
    objectColorMode: "palette",
    palettePreset,
    paletteSize,
    paletteColors: buildObjectPalette(palettePreset, paletteSize, current.universalColor),
    universalColorOverride: false,
    directionalGradient: true,
    showHeadingMarkers: false,
  };
}
