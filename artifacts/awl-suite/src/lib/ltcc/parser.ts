export type OpCode =
  | 'd' | 'a' | 'k' | 't' | 'b' | 'g' | 'e' | 'r'
  | 's' | 'j' | 'o' | 'm' | 'p' | 'n' | 'H' | 'c' | 'w' | 'l' | 'q'
  | 'L' | 'I' | 'K' | 'P';

export interface CurvatureMods {
  tensionDelta: number;
  inflect: boolean;
}

export interface OpNode {
  op: OpCode;
  param?: number;
  mods: CurvatureMods;
}

export interface ParsedNotation {
  seed: string | null;
  /** Reversed into execution order: pipeline[0] runs first. */
  pipeline: OpNode[];
}

const VALID_OPS = new Set<string>([
  'd', 'a', 'k', 't', 'b', 'g', 'e', 'r', 's', 'j', 'o', 'm',
  'p', 'n', 'H', 'c', 'w', 'l', 'q', 'L', 'I', 'K', 'P',
]);
const COMPOSITE_OPS: Partial<Record<OpCode, OpCode[]>> = {
  j: ['d', 'a'],
  o: ['d', 'a', 'd', 'a'],
  m: ['k', 'd', 'a'],
};
const MAX_INPUT_LENGTH = 512;
const MAX_REPEAT = 32;
const MAX_PIPELINE = 256;

export function parseNotation(input: string, options: { allowSeed?: boolean } = {}): ParsedNotation {
  const src = input.replace(/\s+/g, '');
  const allowSeed = options.allowSeed ?? true;
  if (src.length > MAX_INPUT_LENGTH) throw new Error(`Notation is too long (maximum ${MAX_INPUT_LENGTH} characters).`);
  let body = src, seed: string | null = null;
  if (allowSeed) {
    const seedMatch = src.match(/(S|H|O|P\d+|P)$/);
    if (seedMatch) {
      seed = seedMatch[1];
      body = src.slice(0, -seed.length);
    }
  }
  let pos = 0;

  const isDigit = (ch: string | undefined) => !!ch && ch >= '0' && ch <= '9';
  function parseNumber(label: string): number {
    const start = pos;
    while (isDigit(body[pos])) pos++;
    if (start === pos) throw new Error(`Expected ${label} at index ${pos}.`);
    const value = Number.parseInt(body.slice(start, pos), 10);
    if (!Number.isSafeInteger(value)) throw new Error(`${label} is outside the supported range.`);
    return value;
  }

  function parseOperator(): OpNode {
    const op = body[pos++] as OpCode;
    let param: number | undefined;
    if (isDigit(body[pos])) {
      param = parseNumber('an operator parameter');
      if (param < 1 || param > 256) throw new Error('Operator parameters must be between 1 and 256.');
    }
    const mods: CurvatureMods = { tensionDelta: 0, inflect: false };
    while (pos < body.length) {
      if (body[pos] === '+') { mods.tensionDelta++; pos++; }
      else if (body[pos] === '-') { mods.tensionDelta--; pos++; }
      else if (body[pos] === '~') { mods.inflect = !mods.inflect; pos++; }
      else break;
    }
    return { op, ...(param === undefined ? {} : { param }), mods };
  }

  function parseSequence(inGroup: boolean): OpNode[] {
    const nodes: OpNode[] = [];
    while (pos < body.length && body[pos] !== ')') {
      let chunk: OpNode[];
      if (body[pos] === '(') {
        pos++;
        chunk = parseSequence(true);
        if (body[pos] !== ')') throw new Error(`Unclosed '(' at index ${pos}.`);
        pos++;
        if (chunk.length === 0) throw new Error('Empty operator groups are not allowed.');
      } else if (VALID_OPS.has(body[pos])) {
        chunk = [parseOperator()];
      } else {
        throw new Error(`Unexpected token '${body[pos]}' at index ${pos}.`);
      }

      let repeat = 1;
      if (body[pos] === '^') {
        pos++;
        repeat = parseNumber('a repetition count');
        if (repeat < 1 || repeat > MAX_REPEAT) throw new Error(`Repetition must be between 1 and ${MAX_REPEAT}.`);
      }
      if (nodes.length + chunk.length * repeat > MAX_PIPELINE) {
        throw new Error(`Notation expands beyond ${MAX_PIPELINE} operator steps.`);
      }
      for (let i = 0; i < repeat; i++) {
        nodes.push(...chunk.map(node => ({ ...node, mods: { ...node.mods } })));
      }
    }
    if (inGroup && pos >= body.length) throw new Error("Unclosed '(' in notation.");
    return nodes;
  }

  const rawPipeline = parseSequence(false);
  if (pos !== body.length) throw new Error(`Unexpected trailing characters '${body.slice(pos)}' at index ${pos}.`);
  const expanded = rawPipeline.flatMap(node => (COMPOSITE_OPS[node.op] ?? [node.op]).map(op => ({
    ...node, op, mods: { ...node.mods },
  })));
  if (expanded.length > MAX_PIPELINE) throw new Error(`Notation expands beyond ${MAX_PIPELINE} operator steps.`);
  return { seed, pipeline: expanded.reverse() };
}

export function prependNotationToken(notation: string, token: string): string {
  return `${token}${notation}`;
}

export function modifyLatestNotationOperator(notation: string, modifier: '+' | '-' | '~'): string {
  const match = notation.match(/^(\(*)([a-zA-Z])(\d*)((?:[+\-~])*)/);
  if (!match) return notation;
  const [whole, groups, operator, parameter, modifiers] = match;
  const nextModifiers = modifier === '~'
    ? modifiers.includes('~') ? modifiers.replace('~', '') : `${modifiers}~`
    : `${modifiers}${modifier}`;
  return `${groups}${operator}${parameter}${nextModifiers}${notation.slice(whole.length)}`;
}

export function groupNotation(notation: string, repeat = 1): string {
  const value = notation.trim();
  if (!value) return value;
  return repeat > 1 ? `(${value})^${Math.min(32, Math.max(1, Math.floor(repeat)))}` : `(${value})`;
}

export function removeLatestNotationStep(notation: string): string {
  const value = notation.trimStart();
  if (!value) return '';
  let end = 0;
  if (value[0] === '(') {
    let depth = 0;
    for (; end < value.length; end++) {
      if (value[end] === '(') depth++;
      if (value[end] === ')') {
        depth--;
        if (depth === 0) { end++; break; }
      }
    }
    if (value[end] === '^') {
      end++;
      while (/\d/.test(value[end] ?? '')) end++;
    }
    while (/\d/.test(value[end] ?? '')) end++;
  } else {
    end = 1;
    while (/\d/.test(value[end] ?? '')) end++;
    while (/[+\-~]/.test(value[end] ?? '')) end++;
  }
  return value.slice(end).trimStart();
}
