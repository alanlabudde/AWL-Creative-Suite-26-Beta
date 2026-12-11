export const TETRA_OCTA_HONEYCOMB_RECIPE = '@spacefill/tetra-octa';
export const STATIC_SPACE_TILING_RECIPES = ['C', 'daC', 'tO'] as const;
export const FACE_SHARED_CLUSTER_RECIPES = ['D'] as const;

export type StaticSpaceTilingRecipe = (typeof STATIC_SPACE_TILING_RECIPES)[number];
export type FaceSharedClusterRecipe = (typeof FACE_SHARED_CLUSTER_RECIPES)[number];

export function isStaticSpaceTilingRecipe(recipe: string): recipe is StaticSpaceTilingRecipe {
  return (STATIC_SPACE_TILING_RECIPES as readonly string[]).includes(recipe.replace(/\s+/g, ''));
}

export function isFaceSharedClusterRecipe(recipe: string): recipe is FaceSharedClusterRecipe {
  return (FACE_SHARED_CLUSTER_RECIPES as readonly string[]).includes(recipe.replace(/\s+/g, ''));
}

export function isSpaceFillingAssemblyRecipe(recipe: string): boolean {
  return recipe.replace(/\s+/g, '') === TETRA_OCTA_HONEYCOMB_RECIPE;
}
