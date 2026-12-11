import { useState, useCallback, useEffect } from 'react';
import { insiderUnlocked, rememberInsiderUnlock, INSIDER_CHANGE_EVENT } from '@/lib/insiderAccess';

const SECRET = 'insider knowledge';

export function useInsider() {
  const [isInsider, setIsInsider] = useState<boolean>(() => {
    return insiderUnlocked();
  });

  const grantInsider = useCallback(() => {
    rememberInsiderUnlock();
    setIsInsider(insiderUnlocked());
  }, []);

  useEffect(() => {
    const sync = () => setIsInsider(insiderUnlocked());
    window.addEventListener('storage', sync);
    window.addEventListener(INSIDER_CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(INSIDER_CHANGE_EVENT, sync);
    };
  }, []);

  const checkCode = useCallback((input: string): boolean => {
    return input.trim().toLowerCase() === SECRET;
  }, []);

  return { isInsider, grantInsider, checkCode };
}
