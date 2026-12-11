export interface NodeSource { recipe: string; label: string }
export type NodeAssignments = Readonly<Record<number, NodeSource>>;

export function assignNodeSource(current: NodeAssignments, index: number, source: NodeSource): NodeAssignments {
  return { ...current, [index]: { ...source } };
}

export function nodeSource(index: number, defaults: readonly NodeSource[], assigned: NodeAssignments): NodeSource {
  return assigned[index] ?? defaults[index % defaults.length];
}
