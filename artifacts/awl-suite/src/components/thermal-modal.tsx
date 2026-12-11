import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { thermalMonitor, type ThermalMetrics } from "@/lib/thermalMonitor";

interface ThermalModalProps {
  isOpen: boolean;
  onClose: () => void;
  hotDuration: number;
}

export function ThermalModal({ isOpen, onClose, hotDuration }: ThermalModalProps) {
  const [metrics, setMetrics] = useState(thermalMonitor.update());

  useEffect(() => {
    if (!isOpen) return;

    // Update metrics every 100ms for smooth display
    const interval = setInterval(() => {
      setMetrics(thermalMonitor.update());
    }, 100);

    return () => clearInterval(interval);
  }, [isOpen]);

  if (!isOpen) return null;

  const isCritical = thermalMonitor.isCritical();

  const getThermalColor = () => {
    switch (metrics.thermalLevel) {
      case "cool":
        return "text-green-500";
      case "warm":
        return "text-yellow-500";
      case "hot":
        return "text-red-500";
    }
  };

  const getWarnings = () => {
    const warnings = [];
    if (metrics.thermalLevel === "hot") {
      warnings.push("Device is overheating - Consider reducing density or animation complexity");
    }
    if (metrics.isThrottling) {
      warnings.push("Performance throttling detected - Frame rate is dropping");
    }
    if (isCritical) {
      warnings.push("CRITICAL: Sustained thermal stress detected - Please reduce settings");
    }
    return warnings;
  };

  const warnings = getWarnings();

  const formatHotDuration = (ms: number) => {
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / 1000 / 60) % 60);
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
      <div className="fixed inset-0 bg-black/50 z-40 pointer-events-auto" onClick={onClose} />
      <div className="relative z-50 bg-card rounded-lg shadow-xl w-96 max-w-[90vw] p-6 max-h-[80vh] overflow-y-auto pointer-events-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-foreground">Thermal Readings</h2>
          <Button
            size="icon"
            variant="ghost"
            onClick={onClose}
            className="h-6 w-6"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-4">
          {/* Thermal Level */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">THERMAL STATUS</p>
            <p className={`text-2xl font-bold ${getThermalColor()}`}>
              {metrics.thermalLevel.toUpperCase()}
            </p>
          </div>

          {/* Metrics */}
          <div className="grid grid-cols-2 gap-4 bg-background/50 p-3 rounded-md">
            <div>
              <p className="text-xs text-muted-foreground">Current FPS</p>
              <p className="text-lg font-mono font-bold text-foreground">{metrics.currentFps}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Average FPS</p>
              <p className="text-lg font-mono font-bold text-foreground">{metrics.averageFps}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Frame Time</p>
              <p className="text-lg font-mono font-bold text-foreground">{metrics.frameTime.toFixed(1)}ms</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">CPU Pressure</p>
              <p className="text-lg font-mono font-bold text-foreground">{(metrics.cpuPressure * 100).toFixed(0)}%</p>
            </div>
          </div>

          {/* Throttling Status */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">THROTTLING</p>
            <p className={metrics.isThrottling ? "text-sm text-red-500" : "text-sm text-green-500"}>
              {metrics.isThrottling ? "Active - Performance is being reduced" : "Inactive - Normal performance"}
            </p>
          </div>

          {/* Hot Duration */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">HOT DURATION</p>
            <p className={`text-sm font-mono ${hotDuration > 0 ? "text-red-500" : "text-green-500"}`}>
              {hotDuration > 0 ? formatHotDuration(hotDuration) : "Not currently hot"}
            </p>
          </div>

          {/* Warnings */}
          {warnings.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">WARNINGS</p>
              <div className="space-y-2">
                {warnings.map((warning, idx) => (
                  <div key={idx} className="bg-red-500/10 border border-red-500/30 rounded p-2">
                    <p className="text-xs text-red-500">{warning}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {warnings.length === 0 && (
            <div className="bg-green-500/10 border border-green-500/30 rounded p-2">
              <p className="text-xs text-green-500">All systems nominal - Keep creating!</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
