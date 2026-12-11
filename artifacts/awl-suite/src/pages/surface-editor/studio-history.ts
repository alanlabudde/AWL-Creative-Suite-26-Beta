export class StudioHistory<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(
    private readonly equals: (left: T, right: T) => boolean,
    private readonly limit = 2,
  ) {}

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  commit(before: T, after: T) {
    if (this.equals(before, after)) return;
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: T): T | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(current);
    if (this.future.length > this.limit) this.future.shift();
    return previous;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    if (this.past.length > this.limit) this.past.shift();
    return next;
  }
}
