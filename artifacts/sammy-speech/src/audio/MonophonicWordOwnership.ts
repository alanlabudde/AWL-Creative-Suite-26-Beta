export type InstrumentRelease = () => void;

/**
 * Owns the single instrument voice paired with SAMMY's currently active word.
 * Tokens keep late async callbacks from an interrupted word away from its
 * replacement.
 */
export class MonophonicWordOwnership {
  private activeWordToken = 0;
  private activeInstrumentRelease: InstrumentRelease | null = null;

  beginWord(): number {
    const previousRelease = this.activeInstrumentRelease;
    this.activeInstrumentRelease = null;
    const token = ++this.activeWordToken;
    previousRelease?.();
    return token;
  }

  isCurrent(token: number): boolean {
    return token === this.activeWordToken;
  }

  setInstrumentRelease(token: number, release: InstrumentRelease): boolean {
    if (!this.isCurrent(token)) {
      release();
      return false;
    }
    this.activeInstrumentRelease = release;
    return true;
  }

  releaseInstrument(token: number): void {
    if (!this.isCurrent(token)) return;
    const release = this.activeInstrumentRelease;
    this.activeInstrumentRelease = null;
    release?.();
  }

  clearInstrumentRelease(token: number): void {
    if (this.isCurrent(token)) this.activeInstrumentRelease = null;
  }

  cancel(): void {
    const release = this.activeInstrumentRelease;
    this.activeInstrumentRelease = null;
    this.activeWordToken += 1;
    release?.();
  }
}
