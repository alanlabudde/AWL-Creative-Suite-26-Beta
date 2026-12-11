import type { FieldAspect, FieldBoundary, FieldSource } from "./field-model";
import type { BodySceneSnapshot } from "./body-physics";
import type { BodyKind, BodyRandomizationState, PhysicsSettings } from "./body-controls";
import type { TrailMark, TrailOptions } from "./field-trails";
import type { BodySelection } from "./body-shape-curves";

export type PlaygroundScene = {
  sources: FieldSource[];
  bodies: BodySceneSnapshot;
  aspect: FieldAspect;
  boundary: FieldBoundary;
  selectedSourceId: number | null;
  controls?: {
    physics: PhysicsSettings;
    trails: TrailOptions;
    randomization: BodyRandomizationState;
    bodyKind: BodySelection;
    universalBodyKind: BodySelection;
    universalBodyKinds?: BodySelection[];
    showBodies: boolean;
    showSceneObjects: boolean;
    showFieldAndGrid: boolean;
    selectedOnly?: boolean;
  };
  trailMarks?: TrailMark[];
};

/** Keeps only the last two explicit scene edits; simulation frames are not edits. */
export class SceneHistory {
  private past: PlaygroundScene[] = [];
  private future: PlaygroundScene[] = [];

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  commit(before: PlaygroundScene, after: PlaygroundScene) {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.past.push(before);
    if (this.past.length > 2) this.past.shift();
    this.future = [];
  }

  undo(current: PlaygroundScene): PlaygroundScene | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(current);
    if (this.future.length > 2) this.future.shift();
    return previous;
  }

  redo(current: PlaygroundScene): PlaygroundScene | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    if (this.past.length > 2) this.past.shift();
    return next;
  }
}
