import { useContext } from 'react';
import { DelaywareContext } from '@/contexts/delayware-context';

// Delayware is intentionally not mounted by the suite. Keep pages that still
// call this hook functional without re-enabling the removed 15-minute lock.
const UNLIMITED_DELAYWARE = {
  timeRemaining: Number.POSITIVE_INFINITY,
  isLocked: false,
  lockTimeRemaining: 0,
  shouldBuzz: false,
  registerInteraction: () => {},
  unlockPermanently: () => {},
  grantBonusTime: (_minutes: number) => {},
  isTimeUnlimited: true,
  grantSessionUnlimited: () => {},
};

export function useDelayware() {
  const context = useContext(DelaywareContext);
  return context ?? UNLIMITED_DELAYWARE;
}
