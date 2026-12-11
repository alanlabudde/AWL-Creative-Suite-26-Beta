import { useEffect, useState } from "react";
import { thermalMonitor, type ThermalMetrics } from "@/lib/thermalMonitor";
import { globalThermalMemory } from "@/lib/globalThermalMemory";
import { Thermometer } from "lucide-react";

interface ThermalIndicatorProps {
  isPaused?: boolean;
  isExporting?: boolean;
  onClick?: () => void;
  positioning?: 'fixed' | 'inline';
}

export function ThermalIndicator({ isPaused = false, isExporting = false, onClick, positioning = 'fixed' }: ThermalIndicatorProps) {
  const [metrics, setMetrics] = useState<ThermalMetrics | null>(null);

  useEffect(() => {
    // When paused, show 0% but keep displaying (reset thermal monitor)
    if (isPaused) {
      thermalMonitor.reset();
      setMetrics({
        currentFps: 0,
        averageFps: 0,
        frameTime: 0,
        isThrottling: false,
        thermalLevel: 'cool',
        cpuPressure: 0,
      });
      return;
    }

    // Update every 500ms to avoid constant re-renders
    const interval = setInterval(() => {
      const current = thermalMonitor.update();
      // Feed current metrics into global thermal memory
      globalThermalMemory.updateWithMetrics(current.thermalLevel, current.cpuPressure);
      setMetrics(current);
    }, 500);

    return () => clearInterval(interval);
  }, [isPaused]);

  // Hide indicator only during export
  if (isExporting) return null;

  // Always show, even when paused (showing 0%)
  if (!metrics) return null;

  // Determine color based on thermal level
  let bgColor = "bg-blue-500";
  let textColor = "text-blue-100";
  let borderColor = "border-blue-400";

  if (metrics.thermalLevel === "cool") {
    bgColor = "bg-blue-600";
    textColor = "text-blue-100";
    borderColor = "border-blue-500";
  } else if (metrics.thermalLevel === "warm") {
    bgColor = "bg-yellow-500";
    textColor = "text-yellow-100";
    borderColor = "border-yellow-400";
  } else {
    // hot
    bgColor = "bg-red-600";
    textColor = "text-red-100";
    borderColor = "border-red-500";
  }

  const percentage = Math.round(metrics.cpuPressure * 100);

  const positioningClass = positioning === 'inline' ? '' : 'fixed top-3 left-3';
  const positioningStyle = positioning === 'inline' ? {} : {
    top: 'max(0.75rem, env(safe-area-inset-top))',
    left: 'max(0.75rem, env(safe-area-inset-left))',
  };

  return (
    <div
      onClick={() => {
        onClick?.();
      }}
      className={`${positioningClass} z-50 px-2 py-1 rounded border ${bgColor} ${borderColor} border ${textColor} text-xs font-mono flex items-center gap-1 backdrop-blur-sm bg-opacity-90 animate-pulse cursor-pointer hover:opacity-80 transition-opacity`}
      style={positioningStyle}
      data-testid="thermal-indicator"
      title="Click to see detailed thermal stats"
    >
      <Thermometer className="w-3 h-3" />
      <span>{percentage}%</span>
      <span className="text-xs opacity-75">
        {metrics.thermalLevel === "cool" && "🧊"}
        {metrics.thermalLevel === "warm" && "🌡"}
        {metrics.thermalLevel === "hot" && "🔥"}
      </span>
    </div>
  );
}
