/**
 * Global Thermal Memory - Tracks peak CPU heat across pages and gradually cools down
 * This persists thermal state even when navigating away from intensive pages
 */

export interface GlobalThermalState {
  peakThermalLevel: 'cool' | 'warm' | 'hot';
  peakCpuPressure: number; // 0-1 scale
  lastPeakUpdateTime: number; // timestamp
  cooldownRate: number; // how fast thermal level decreases per second
}

class GlobalThermalMemory {
  private state: GlobalThermalState = {
    peakThermalLevel: 'cool',
    peakCpuPressure: 0,
    lastPeakUpdateTime: Date.now(),
    cooldownRate: 0.05, // 5% per second cooldown
  };

  /**
   * Update thermal memory with current metrics
   * If new metrics are hotter than peak, update the peak
   */
  public updateWithMetrics(thermalLevel: 'cool' | 'warm' | 'hot', cpuPressure: number): void {
    const levelValue = this.getThermalValue(thermalLevel);
    const peakLevelValue = this.getThermalValue(this.state.peakThermalLevel);

    // Update peak if current is hotter
    if (levelValue > peakLevelValue || cpuPressure > this.state.peakCpuPressure) {
      this.state.peakThermalLevel = thermalLevel;
      this.state.peakCpuPressure = Math.max(cpuPressure, this.state.peakCpuPressure);
      this.state.lastPeakUpdateTime = Date.now();
    }
  }

  /**
   * Get current thermal state with cooldown applied
   */
  public getState(): GlobalThermalState {
    const now = Date.now();
    const timeSinceLastPeak = (now - this.state.lastPeakUpdateTime) / 1000; // seconds

    // Apply cooldown: reduce pressure over time
    let cooledPressure = this.state.peakCpuPressure - (timeSinceLastPeak * this.state.cooldownRate);
    cooledPressure = Math.max(0, cooledPressure);

    // Determine thermal level based on cooled pressure
    let thermalLevel: 'cool' | 'warm' | 'hot' = 'cool';
    if (cooledPressure > 0.66) {
      thermalLevel = 'hot';
    } else if (cooledPressure > 0.33) {
      thermalLevel = 'warm';
    } else {
      thermalLevel = 'cool';
    }

    return {
      peakThermalLevel: thermalLevel,
      peakCpuPressure: cooledPressure,
      lastPeakUpdateTime: this.state.lastPeakUpdateTime,
      cooldownRate: this.state.cooldownRate,
    };
  }

  /**
   * Convert thermal level to numeric value for comparison
   */
  private getThermalValue(level: 'cool' | 'warm' | 'hot'): number {
    switch (level) {
      case 'cool': return 0;
      case 'warm': return 1;
      case 'hot': return 2;
    }
  }

  /**
   * Reset thermal memory
   */
  public reset(): void {
    this.state = {
      peakThermalLevel: 'cool',
      peakCpuPressure: 0,
      lastPeakUpdateTime: Date.now(),
      cooldownRate: 0.05,
    };
  }
}

// Export singleton instance
export const globalThermalMemory = new GlobalThermalMemory();
