/**
 * Thermal Monitor - Detects processor heat/overuse based on frame timing and rendering performance
 * Uses FPS drops and frame time spikes to infer thermal stress
 */

interface ThermalMetrics {
  currentFps: number;
  averageFps: number;
  frameTime: number; // ms per frame
  isThrottling: boolean; // True if FPS dropping below threshold
  thermalLevel: 'cool' | 'warm' | 'hot'; // Cool (60fps), Warm (40-50fps), Hot (<40fps)
  cpuPressure: number; // 0-1 scale, 1 = max pressure
}

class ThermalMonitor {
  private fpsSamples: number[] = [];
  private frameTimeSamples: number[] = [];
  private maxSamples = 60; // Track last 60 frames (~1 second at 60fps)
  private lastFrameTime = performance.now();
  private throttledFramesCount = 0;

  /**
   * Update thermal metrics based on current frame
   */
  public update(): ThermalMetrics {
    const now = performance.now();
    const frameTime = now - this.lastFrameTime;
    this.lastFrameTime = now;

    // Track frame time (clamp to reasonable range)
    const clampedFrameTime = Math.min(frameTime, 100); // Cap at 100ms
    this.frameTimeSamples.push(clampedFrameTime);
    if (this.frameTimeSamples.length > this.maxSamples) {
      this.frameTimeSamples.shift();
    }

    // Calculate current FPS from frame time
    const currentFps = frameTime > 0 ? Math.round(1000 / frameTime) : 60;
    this.fpsSamples.push(currentFps);
    if (this.fpsSamples.length > this.maxSamples) {
      this.fpsSamples.shift();
    }

    // Calculate averages
    const averageFps = this.fpsSamples.length > 0
      ? Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length)
      : 60;

    const averageFrameTime = this.frameTimeSamples.length > 0
      ? this.frameTimeSamples.reduce((a, b) => a + b, 0) / this.frameTimeSamples.length
      : 16.67; // 60fps baseline

    // Detect throttling (FPS drops significantly)
    const isThrottling = averageFps < 45; // Below 45fps = throttling
    if (isThrottling) {
      this.throttledFramesCount++;
    } else {
      this.throttledFramesCount = Math.max(0, this.throttledFramesCount - 1);
    }

    // Determine thermal level
    let thermalLevel: 'cool' | 'warm' | 'hot';
    if (averageFps >= 55) {
      thermalLevel = 'cool'; // Running at 55+fps = cool
    } else if (averageFps >= 40) {
      thermalLevel = 'warm'; // 40-55fps = warm
    } else {
      thermalLevel = 'hot'; // Below 40fps = hot
    }

    // CPU Pressure: 0 = idle, 1 = max stress
    // Based on frame time (ideal = 16.67ms for 60fps)
    const cpuPressure = Math.min(1, Math.max(0, (averageFrameTime - 16.67) / 16.67));

    return {
      currentFps,
      averageFps,
      frameTime,
      isThrottling,
      thermalLevel,
      cpuPressure,
    };
  }

  /**
   * Check if processor is under serious heat stress
   */
  public isCritical(): boolean {
    return this.throttledFramesCount > 30; // Throttling for >0.5 seconds
  }

  /**
   * Get thermal status as human-readable string
   */
  public getStatus(): string {
    const metrics = this.update();
    return `FPS: ${metrics.currentFps} | Avg: ${metrics.averageFps} | Heat: ${metrics.thermalLevel}`;
  }

  /**
   * Reset monitor
   */
  public reset(): void {
    this.fpsSamples = [];
    this.frameTimeSamples = [];
    this.throttledFramesCount = 0;
    this.lastFrameTime = performance.now();
  }
}

// Export singleton instance
export const thermalMonitor = new ThermalMonitor();
export type { ThermalMetrics };
export { ThermalMonitor };
