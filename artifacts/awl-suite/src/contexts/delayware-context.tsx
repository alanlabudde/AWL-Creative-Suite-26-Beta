import React, { createContext, useState, useEffect, useCallback, useRef } from 'react';
import { useInsider } from '@/hooks/useInsider';

interface DelaywareContextType {
  timeRemaining: number;
  isLocked: boolean;
  lockTimeRemaining: number;
  shouldBuzz: boolean;
  registerInteraction: () => void;
  unlockPermanently: () => void;
  grantBonusTime: (minutes: number) => void;
  isTimeUnlimited: boolean;
  grantSessionUnlimited: () => void;
}

export const DelaywareContext = createContext<DelaywareContextType | undefined>(undefined);

const SESSION_TIME_KEY = 'awl-unlimited-time-session';

export function DelaywareProvider({ children }: { children: React.ReactNode }) {
  const { isInsider } = useInsider();
  const [sessionUnlimited, setSessionUnlimited] = useState(() => {
    try { return sessionStorage.getItem(SESSION_TIME_KEY) === '1'; } catch { return false; }
  });
  const isTimeUnlimited = sessionUnlimited || isInsider;
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [lockTimeRemaining, setLockTimeRemaining] = useState(0);
  const [shouldBuzz, setShouldBuzz] = useState(false);
  
  const sessionStartRef = useRef<number>(Date.now());
  const lastInteractionRef = useRef<number>(Date.now());
  const lockStartRef = useRef<number | null>(null);
  const buzzTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  const TIMER_DURATION = 15 * 60 * 1000;
  const LOCK_DURATION = 15 * 60 * 1000;

  useEffect(() => {
    if (isTimeUnlimited) {
      setIsLocked(false);
      setLockTimeRemaining(0);
      setShouldBuzz(false);
      lockStartRef.current = null;
      if (buzzTimeoutRef.current) clearTimeout(buzzTimeoutRef.current);
      return;
    }
    const timerInterval = setInterval(() => {
      if (isLocked && lockStartRef.current) {
        const lockElapsed = Date.now() - lockStartRef.current;
        const remaining = Math.max(0, LOCK_DURATION - lockElapsed);
        setLockTimeRemaining(remaining);
        
        if (remaining === 0) {
          setIsLocked(false);
          lockStartRef.current = null;
          sessionStartRef.current = Date.now();
          lastInteractionRef.current = Date.now();
        }
      } else {
        const elapsed = Date.now() - lastInteractionRef.current;
        setTimeElapsed(elapsed);
        
        if (elapsed >= TIMER_DURATION && !isLocked) {
          setIsLocked(true);
          setShouldBuzz(true);
          lockStartRef.current = Date.now();
          setLockTimeRemaining(TIMER_DURATION);
          
          if (buzzTimeoutRef.current) clearTimeout(buzzTimeoutRef.current);
          buzzTimeoutRef.current = setTimeout(() => {
            setShouldBuzz(false);
          }, 3000);
        }
      }
    }, 100);

    return () => clearInterval(timerInterval);
  }, [isLocked, isTimeUnlimited]);

  const registerInteraction = useCallback(() => {
    if (!isLocked) {
      lastInteractionRef.current = Date.now();
      setTimeElapsed(0);
    }
  }, [isLocked]);

  const unlockPermanently = useCallback(() => {
    setIsLocked(false);
    lockStartRef.current = null;
    sessionStartRef.current = Date.now();
    lastInteractionRef.current = Date.now();
    setTimeElapsed(0);
    setLockTimeRemaining(0);
    setShouldBuzz(false);
    if (buzzTimeoutRef.current) clearTimeout(buzzTimeoutRef.current);
  }, []);

  const grantSessionUnlimited = useCallback(() => {
    try { sessionStorage.setItem(SESSION_TIME_KEY, '1'); } catch { /* In-memory unlock still works for this visit. */ }
    setSessionUnlimited(true);
    unlockPermanently();
  }, [unlockPermanently]);

  // Grant bonus time - ADDS to existing remaining time (cumulative)
  const grantBonusTime = useCallback((minutes: number) => {
    // Unlock if locked
    if (isLocked) {
      setIsLocked(false);
      lockStartRef.current = null;
    }
    
    // Calculate current remaining time
    const currentElapsed = Date.now() - lastInteractionRef.current;
    const currentRemaining = Math.max(0, TIMER_DURATION - currentElapsed);
    
    // Add bonus to existing remaining time
    const bonusMs = minutes * 60 * 1000;
    const newTotalRemaining = currentRemaining + bonusMs;
    
    // Set lastInteraction so that timeRemaining = newTotalRemaining
    // timeRemaining = TIMER_DURATION - (Date.now() - lastInteractionRef)
    // newTotalRemaining = TIMER_DURATION - (Date.now() - lastInteractionRef)
    // lastInteractionRef = Date.now() - (TIMER_DURATION - newTotalRemaining)
    lastInteractionRef.current = Date.now() - (TIMER_DURATION - newTotalRemaining);
    
    setTimeElapsed(0);
    setLockTimeRemaining(0);
  }, [isLocked, TIMER_DURATION]);

  const timeRemaining = Math.max(0, TIMER_DURATION - timeElapsed);

  return (
    <DelaywareContext.Provider value={{ timeRemaining, isLocked, lockTimeRemaining, shouldBuzz, registerInteraction, unlockPermanently, grantBonusTime, isTimeUnlimited, grantSessionUnlimited }}>
      {children}
    </DelaywareContext.Provider>
  );
}
