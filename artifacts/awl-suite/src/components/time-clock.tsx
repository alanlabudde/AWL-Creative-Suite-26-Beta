import { useEffect, useRef } from 'react';

interface TimeClockProps {
  isPanelOpen: boolean;
  panelOpenTimeRef: React.MutableRefObject<number | null>;
}

export function TimeClock({ isPanelOpen, panelOpenTimeRef }: TimeClockProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size - GIANT!
    canvas.width = 800;
    canvas.height = 800;
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = 350;

    const drawClock = () => {
      // Clear canvas with transparent background
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const now = new Date();
      const hours = now.getHours() % 12;
      const minutes = now.getMinutes();
      const seconds = now.getSeconds();
      const milliseconds = now.getMilliseconds();

      // Smooth second hand with milliseconds
      const totalSeconds = seconds + milliseconds / 1000;
      const secondAngle = (totalSeconds / 60) * Math.PI * 2 - Math.PI / 2;
      const minuteAngle = (minutes / 60 + totalSeconds / 3600) * Math.PI * 2 - Math.PI / 2;
      const hourAngle = (hours / 12 + minutes / 720) * Math.PI * 2 - Math.PI / 2;

      // Draw outer circle
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Draw hour markers (stick figures with dots) - GIANT SCALE
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const x = centerX + Math.cos(angle) * (radius - 70);
        const y = centerY + Math.sin(angle) * (radius - 70);

        // Draw stick figure
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2); // Head
        ctx.fill();

        // Body line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x, y + 12);
        ctx.lineTo(x, y + 35);
        ctx.stroke();

        // Arms
        ctx.beginPath();
        ctx.moveTo(x - 15, y + 18);
        ctx.lineTo(x + 15, y + 18);
        ctx.stroke();

        // Legs
        ctx.beginPath();
        ctx.moveTo(x - 8, y + 35);
        ctx.lineTo(x - 12, y + 55);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x + 8, y + 35);
        ctx.lineTo(x + 12, y + 55);
        ctx.stroke();
      }

      // Draw hour hand (thick, short) - GIANT SCALE
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 20;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(hourAngle) * (radius * 0.5),
        centerY + Math.sin(hourAngle) * (radius * 0.5)
      );
      ctx.stroke();

      // Draw minute hand (medium, longer)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(minuteAngle) * (radius * 0.75),
        centerY + Math.sin(minuteAngle) * (radius * 0.75)
      );
      ctx.stroke();

      // Draw second hand (thin, sweep hand - bright color)
      ctx.strokeStyle = 'rgba(100, 200, 255, 0.9)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(
        centerX + Math.cos(secondAngle) * (radius * 0.85),
        centerY + Math.sin(secondAngle) * (radius * 0.85)
      );
      ctx.stroke();

      // Draw audio panel open duration arc (outer ring sweep)
      if (isPanelOpen && panelOpenTimeRef.current !== null) {
        const panelOpenDuration = (Date.now() - panelOpenTimeRef.current) / 1000; // in seconds
        const arcDuration = Math.min(panelOpenDuration / 60, 1); // Assume max 60 seconds per full rotation
        const arcAngle = arcDuration * Math.PI * 2 - Math.PI / 2;

        ctx.strokeStyle = 'rgba(200, 100, 255, 0.6)';
        ctx.lineWidth = 20;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius + 40, -Math.PI / 2, arcAngle);
        ctx.stroke();
      }

      // Draw center dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(centerX, centerY, 18, 0, Math.PI * 2);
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
      className="fixed pointer-events-none"
      style={{
        left: '5%',
        top: '5%',
        opacity: 0.5,
        width: '400px',
        height: '400px',
      }}
      data-testid="canvas-time-clock"
    />
  );
}
