import { useEffect, useRef } from 'react';

interface TimeClockMiniProps {
  isPanelOpen: boolean;
  panelOpenTimeRef: React.MutableRefObject<number | null>;
}

export function TimeClockMini({ isPanelOpen, panelOpenTimeRef }: TimeClockMiniProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const secondTrailRef = useRef<Array<{ x: number; y: number; age: number }>>([]);
  const minuteTrailRef = useRef<Array<{ x: number; y: number; age: number }>>([]);
  const hourTrailRef = useRef<Array<{ x: number; y: number; age: number }>>([]);
  const panelOpenTimeStartRef = useRef<number | null>(null);
  const totalElapsedRef = useRef<number>(0);

  useEffect(() => {
    // Track panel open/close for elapsed time
    if (isPanelOpen && !panelOpenTimeStartRef.current) {
      panelOpenTimeStartRef.current = Date.now();
    } else if (!isPanelOpen && panelOpenTimeStartRef.current) {
      // Panel just closed - add elapsed time to total
      const currentSessionTime = Date.now() - panelOpenTimeStartRef.current;
      totalElapsedRef.current += currentSessionTime;
      panelOpenTimeStartRef.current = null;
      secondTrailRef.current = [];
      minuteTrailRef.current = [];
      hourTrailRef.current = [];
    }
  }, [isPanelOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 60;
    canvas.height = 60;
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = 25;

    const drawClock = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Calculate elapsed time
      let elapsedMs = totalElapsedRef.current;
      if (isPanelOpen && panelOpenTimeStartRef.current) {
        elapsedMs += Date.now() - panelOpenTimeStartRef.current;
      }
      const totalSeconds = Math.floor(elapsedMs / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      const now = new Date();
      const clockHours = now.getHours() % 12;
      const clockMinutes = now.getMinutes();
      const clockSeconds = now.getSeconds();
      const milliseconds = now.getMilliseconds();

      const clockTotalSeconds = clockSeconds + milliseconds / 1000;
      const secondAngle = (clockTotalSeconds / 60) * Math.PI * 2 - Math.PI / 2;
      const minuteAngle = (clockMinutes / 60 + clockTotalSeconds / 3600) * Math.PI * 2 - Math.PI / 2;
      const hourAngle = (clockHours / 12 + clockMinutes / 720) * Math.PI * 2 - Math.PI / 2;

      // Outer circle
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Hour markers - tiny dots
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const x = centerX + Math.cos(angle) * (radius - 4);
        const y = centerY + Math.sin(angle) * (radius - 4);
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hour hand
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(hourAngle) * (radius * 0.5),
        centerY + Math.sin(hourAngle) * (radius * 0.5)
      );
      ctx.stroke();

      // Minute hand
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(minuteAngle) * (radius * 0.75),
        centerY + Math.sin(minuteAngle) * (radius * 0.75)
      );
      ctx.stroke();

      // Calculate hand positions
      const secondHandX = centerX + Math.cos(secondAngle) * (radius * 0.85);
      const secondHandY = centerY + Math.sin(secondAngle) * (radius * 0.85);
      const minuteHandX = centerX + Math.cos(minuteAngle) * (radius * 0.75);
      const minuteHandY = centerY + Math.sin(minuteAngle) * (radius * 0.75);
      const hourHandX = centerX + Math.cos(hourAngle) * (radius * 0.5);
      const hourHandY = centerY + Math.sin(hourAngle) * (radius * 0.5);

      // Add to trails if audio is open
      if (isPanelOpen) {
        secondTrailRef.current.push({ x: secondHandX, y: secondHandY, age: 0 });
        minuteTrailRef.current.push({ x: minuteHandX, y: minuteHandY, age: 0 });
        hourTrailRef.current.push({ x: hourHandX, y: hourHandY, age: 0 });
        
        // Keep trails limited to last 120 positions
        if (secondTrailRef.current.length > 120) secondTrailRef.current.shift();
        if (minuteTrailRef.current.length > 120) minuteTrailRef.current.shift();
        if (hourTrailRef.current.length > 120) hourTrailRef.current.shift();
      } else {
        // Clear trails when panel closes
        secondTrailRef.current = [];
        minuteTrailRef.current = [];
        hourTrailRef.current = [];
      }

      // Draw second trail (blue) - skip trails for compact size
      // (trails don't show well at this small size)

      // Second hand on top (bright blue)
      ctx.strokeStyle = 'rgba(100, 200, 255, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(secondHandX, secondHandY);
      ctx.stroke();

      // Minute hand (bright orange)
      ctx.strokeStyle = 'rgba(255, 165, 0, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(minuteHandX, minuteHandY);
      ctx.stroke();

      // Hour hand (bright red)
      ctx.strokeStyle = 'rgba(255, 0, 0, 0.8)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(hourHandX, hourHandY);
      ctx.stroke();

      // Center dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(centerX, centerY, 1.5, 0, Math.PI * 2);
      ctx.fill();

      animationFrameRef.current = requestAnimationFrame(drawClock);
    };

    drawClock();

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPanelOpen, panelOpenTimeRef]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        opacity: 0.8,
      }}
      data-testid="canvas-time-clock-mini"
    />
  );
}
