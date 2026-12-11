export interface CubeFspOpacityState {
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  depthFadeActive: boolean;
}

export function getCubeFspOpacityState(
  modelOpacity: number,
  depthOpacityEnabled: boolean,
  nearOpacity: number,
  farOpacity: number,
): CubeFspOpacityState {
  const opacity = Math.max(0, Math.min(100, modelOpacity)) / 100;
  const depthFadeActive = depthOpacityEnabled && (nearOpacity < 100 || farOpacity < 100);
  return {
    opacity,
    transparent: opacity < 1 || depthFadeActive,
    // Global opacity alone should not reveal a cube's rear faces. The depth
    // fade intentionally disables writes so farther cubes remain visible.
    depthWrite: !depthFadeActive,
    depthFadeActive,
  };
}
