/** A cancelled/replaced canvas preparation must never start old audio later. */
export class TakeReadiness {
  private pending: { takeId: number; resolve: (ready: boolean) => void; timeout: ReturnType<typeof setTimeout> } | null = null;
  wait(takeId: number): Promise<boolean> {
    this.cancel();
    return new Promise(resolve => {
      const timeout = setTimeout(() => {
        if (this.pending?.takeId !== takeId) return;
        this.pending = null;
        resolve(false);
      }, 10000);
      this.pending = { takeId, resolve, timeout };
    });
  }
  ready(takeId: number): void {
    if (this.pending?.takeId !== takeId) return;
    const pending = this.pending;
    this.pending = null;
    clearTimeout(pending.timeout);
    pending.resolve(true);
  }
  cancel(): void {
    if (!this.pending) return;
    const pending = this.pending;
    this.pending = null;
    clearTimeout(pending.timeout);
    pending.resolve(false);
  }
}
