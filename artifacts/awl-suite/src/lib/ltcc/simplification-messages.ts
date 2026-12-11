export const LTCC_SIMPLIFICATION_MESSAGE_SOURCE = 'awl-ltcc-simplification';

export type HostToLtccSimplificationMessage =
  | { source: typeof LTCC_SIMPLIFICATION_MESSAGE_SOURCE; type: 'detail-profile'; reduction: number }
  | { source: typeof LTCC_SIMPLIFICATION_MESSAGE_SOURCE; type: 'prepared-update'; revision: number };

export type LtccToHostSimplificationMessage =
  | {
      source: typeof LTCC_SIMPLIFICATION_MESSAGE_SOURCE;
      type: 'detail-change';
      reduction: number;
      commit: boolean;
    }
  | {
      source: typeof LTCC_SIMPLIFICATION_MESSAGE_SOURCE;
      type: 'stage-status';
      status: 'ready' | 'updating' | 'pending' | 'error';
      pointCount?: number;
      segmentCount?: number;
      faceCount?: number;
      note?: string;
    };

export function isHostToLtccSimplificationMessage(value: unknown): value is HostToLtccSimplificationMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  if (message.source !== LTCC_SIMPLIFICATION_MESSAGE_SOURCE) return false;
  if (message.type === 'detail-profile') {
    return typeof message.reduction === 'number' && Number.isFinite(message.reduction);
  }
  return message.type === 'prepared-update' &&
    typeof message.revision === 'number' && Number.isFinite(message.revision);
}

export function isLtccToHostSimplificationMessage(value: unknown): value is LtccToHostSimplificationMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  if (message.source !== LTCC_SIMPLIFICATION_MESSAGE_SOURCE) return false;
  if (message.type === 'detail-change') {
    return typeof message.reduction === 'number' && Number.isFinite(message.reduction) &&
      typeof message.commit === 'boolean';
  }
  if (message.type !== 'stage-status' ||
      !['ready', 'updating', 'pending', 'error'].includes(String(message.status))) return false;
  return ['pointCount', 'segmentCount', 'faceCount'].every(key =>
    message[key] === undefined || (typeof message[key] === 'number' && Number.isFinite(message[key])));
}
