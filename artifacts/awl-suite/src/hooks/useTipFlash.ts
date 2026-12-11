import { useState, useEffect } from 'react';

export function useTipFlash() {
  const [isFlashing, setIsFlashing] = useState(false);
  const [isQuestionVisible, setIsQuestionVisible] = useState(false);

  useEffect(() => {
    let timeoutIds: ReturnType<typeof setTimeout>[] = [];

    const scheduleFlashClump = () => {
      const clumpSize = Math.floor(Math.random() * 4) + 2; // 2-5 flashes
      const timeBeforeClump = Math.random() * 119000 + 1000; // 1s to 2min

      const mainTimeout = setTimeout(() => {
        let flashCount = 0;

        const flashLoop = () => {
          if (flashCount >= clumpSize) {
            setIsFlashing(false);
            scheduleFlashClump();
            return;
          }

          setIsFlashing(true);
          const flashDuration = Math.random() * 200 + 100;

          const hideTimeout = setTimeout(() => {
            setIsFlashing(false);
            flashCount++;
            const pauseDuration = Math.random() * 300 + 150;
            const nextFlashTimeout = setTimeout(flashLoop, pauseDuration);
            timeoutIds.push(nextFlashTimeout);
          }, flashDuration);

          timeoutIds.push(hideTimeout);
        };

        flashLoop();
      }, timeBeforeClump);

      timeoutIds.push(mainTimeout);
    };

    scheduleFlashClump();

    return () => {
      timeoutIds.forEach(id => clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    let timeoutIds: ReturnType<typeof setTimeout>[] = [];

    const scheduleQuestion = () => {
      const timeBeforeQuestion = Math.random() * 180000 + 2000;

      const questionTimeout = setTimeout(() => {
        setIsQuestionVisible(true);

        const hideTimeout = setTimeout(() => {
          setIsQuestionVisible(false);
          scheduleQuestion();
        }, 3000);

        timeoutIds.push(hideTimeout);
      }, timeBeforeQuestion);

      timeoutIds.push(questionTimeout);
    };

    scheduleQuestion();

    return () => {
      timeoutIds.forEach(id => clearTimeout(id));
    };
  }, []);

  return { isFlashing, isQuestionVisible };
}
