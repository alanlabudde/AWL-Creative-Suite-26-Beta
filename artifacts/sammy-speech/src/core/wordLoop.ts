export function resolveKeyboardUnitIndex(
  cursorIndex: number,
  loopTargetIndex: number | null,
  isAutomaticRepeat: boolean,
): number {
  return isAutomaticRepeat && loopTargetIndex !== null ? loopTargetIndex : cursorIndex;
}

export function shouldRepeatKeyboardUnit(
  loopEnabled: boolean,
  loopTargetIndex: number | null,
  completedIndex: number,
): boolean {
  return loopEnabled && loopTargetIndex === completedIndex;
}
