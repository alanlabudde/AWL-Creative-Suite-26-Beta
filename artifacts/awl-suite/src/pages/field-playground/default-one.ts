import { buildObjectPalette, type BodyRandomizationState, type PhysicsSettings } from "./body-controls";
import type { BodyPhysics } from "./body-physics";
import type { FieldSource } from "./field-model";
import type { TrailOptions } from "./field-trails";

export const DEFAULT_ONE_RANDOMIZATION: BodyRandomizationState = {
  randomizeShapes: false, allowedKinds: ["circle"], varyRandomSizes: true,
  minimumSizePercent: 20, maximumSizePercent: 300, reduceCountToFit: true,
};

export function defaultOneSettings(physics: PhysicsSettings, trails: TrailOptions, random = Math.random) {
  const attractorCount = 3 + Math.floor(random() * 3);
  const sources: FieldSource[] = Array.from({ length: attractorCount + 1 }, (_, index) => ({
    id: index + 1, x: .08 + random() * .84, y: .08 + random() * .84,
    strength: index < attractorCount ? .65 : -.65, radius: .24,
  }));
  return {
    physics: {
      ...physics, objectLimit: 8, objectOpacity: 85,
      objectColorMode: "palette" as const, palettePreset: "monochromatic" as const, paletteSize: 16,
      paletteColors: buildObjectPalette("monochromatic", 16, physics.universalColor),
      universalColorOverride: false, rocketThrust: 7, mutualGravityStrength: 0, directionRandomization: 55,
      attractorsEnabled: false, repellersEnabled: false,
    },
    trails: {
      ...trails, enabled: true, visible: true, mode: "line" as const,
      useObjectColors: true, colorMode: "speed" as const,
      widthByMotion: true, widthMode: "speed" as const, widthByObjectSize: true,
    },
    randomization: structuredClone(DEFAULT_ONE_RANDOMIZATION),
    sources,
    attractorCount,
  };
}

export function populateDefaultOne(physics: BodyPhysics, random = Math.random) {
  physics.clear();
  for (let index = 0; index < 8; index++) {
    physics.add("circle", .08 + random() * .84, .08 + random() * .84);
  }
  physics.randomizeExisting({
    kinds: ["circle"], varySize: true, minimumSizePercent: 20, maximumSizePercent: 300,
  }, random);
  physics.selectedId = null;
}
