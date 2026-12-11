import type Matter from "matter-js";

export type ConnectorMode = "strut" | "spring";
export type ConnectorAnchor = { x: number; y: number };
export type ConnectorColliderPart = {
  body: Matter.Body;
  tileX: number;
  tileY: number;
  length: number;
  thickness: number;
  segment: number;
};

/** A link in the object assembly graph. Anchors are stored in each body's local coordinates. */
export type BodyConnector = {
  id: number;
  bodyAId: number;
  bodyBId: number;
  anchorA: ConnectorAnchor;
  anchorB: ConnectorAnchor;
  mode: ConnectorMode;
  restLength: number;
  stiffness: number;
  damping: number;
  constraints: Matter.Constraint[];
  solidParts: ConnectorColliderPart[];
  solidConstraints: Matter.Constraint[];
  wrapX: number;
  wrapY: number;
};

export type ConnectorSnapshot = Omit<BodyConnector, "constraints" | "solidParts" | "solidConstraints" | "bodyAId" | "bodyBId"> & {
  bodyAIndex: number;
  bodyBIndex: number;
};

export type ConnectorEdit = Partial<Pick<BodyConnector, "mode" | "restLength" | "stiffness" | "damping">>;
