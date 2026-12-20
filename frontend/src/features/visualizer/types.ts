export type Language = 'python' | 'java' | 'cpp';
export type Category = 'Sorting' | 'Searching' | 'Trees' | 'Graphs' | 'Dynamic programming' | 'Backtracking' | 'Array patterns' | 'Data structures';
export type Tone = 'idle' | 'active' | 'compare' | 'done' | 'muted' | 'danger';
export type CodeLine = { text: string; tag?: string };
export type InputField = { id: string; label: string; defaultValue: string; kind: 'numbers' | 'number' | 'text' | 'select'; hint?: string; options?: { value: string; label: string }[]; min?: number; max?: number };
export type VisualItem = { id: string; value: number; label?: string; tone?: Tone };
export type VisualNode = { id: string; label: string; x: number; y: number; tone?: Tone };
export type VisualEdge = { from: string; to: string; label?: string; active?: boolean; directed?: boolean };
export type GridState = { values: (number | string | null)[][]; rowLabels?: string[]; colLabels?: string[]; active?: string[]; dependencies?: string[]; visited?: string[] };
export type TraceFrame = {
  title: string; description: string; codeTag: string;
  items?: VisualItem[]; pointers?: { index: number; label: string }[];
  nodes?: VisualNode[]; edges?: VisualEdge[]; grid?: GridState;
  output?: (string | number)[]; auxiliary?: { label: string; values: (string | number)[] };
  metrics?: Record<string, number>; result?: string; complete?: boolean;
};
export type Algorithm = {
  id: string; title: string; category: Category; description: string;
  complexity: { time: string; space: string }; inputs: InputField[];
  view: 'bars' | 'array' | 'tree' | 'graph' | 'grid' | 'board' | 'stack' | 'queue' | 'linked-list';
  code: Record<Language, CodeLine[]>;
  generate: (values: Record<string, string>) => TraceFrame[];
};

export function numbers(value: string, { minLength = 1, maxLength = 12, min = -99, max = 99 } = {}): number[] {
  const parts = value.trim().split(/[\s,]+/);
  if (!value.trim() || /,\s*,|^\s*,|,\s*$/.test(value) || parts.some(part => !/^-?\d+$/.test(part))) throw new Error('Enter whole numbers separated by commas or spaces.');
  const result = parts.map(Number);
  if (result.length < minLength || result.length > maxLength || result.some(n => !Number.isSafeInteger(n) || n < min || n > max)) throw new Error(`Use ${minLength}–${maxLength} whole numbers between ${min} and ${max}.`);
  return result;
}
export function integer(value: string, min: number, max: number, label = 'Value'): number {
  if (!/^-?\d+$/.test(value.trim())) throw new Error(`${label} must be a whole number.`);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${label} must be between ${min} and ${max}.`);
  return n;
}
export function snapshot(frame: TraceFrame): TraceFrame { return JSON.parse(JSON.stringify(frame)) as TraceFrame; }
export const defaultInputs = (algorithm: Algorithm): Record<string, string> => Object.fromEntries(algorithm.inputs.map(field => [field.id, field.defaultValue]));
