import { describe, expect, it } from 'vitest';
import { structureAlgorithms } from './structures';
import { defaultInputs } from './types';
import type { TraceFrame } from './types';

const algorithm = (id: string) => structureAlgorithms.find(a => a.id === id)!;
function trace(id: string, inputs: Record<string, string> = {}) {
  const a = algorithm(id); return a.generate({ ...defaultInputs(a), ...inputs });
}
const last = (frames: TraceFrame[]) => frames[frames.length - 1];

describe('data structure catalogue', () => {
  it('provides five bounded, completed traces with linked code in every language', () => {
    expect(structureAlgorithms).toHaveLength(5);
    expect(new Set(structureAlgorithms.map(a => a.id)).size).toBe(5);
    for (const a of structureAlgorithms) {
      const frames = trace(a.id);
      expect(frames.length).toBeGreaterThan(1);
      expect(frames.length).toBeLessThan(3000);
      expect(last(frames).complete).toBe(true);
      expect(last(frames).result).toBeTruthy();
      expect(frames.slice(0, -1).some(frame => frame.complete)).toBe(false);
      for (const frame of frames) for (const language of ['python', 'java', 'cpp'] as const) {
        expect(a.code[language].some(line => line.tag === frame.codeTag), `${a.id} / ${language} / ${frame.codeTag}`).toBe(true);
      }
    }
  });

  it('keeps historical snapshots independent', () => {
    const frames = trace('structures-stack');
    expect(frames[0].items).toEqual([]);
    expect(frames[1].output).toEqual([3]);
    last(frames).items![0].value = 99;
    expect(frames[1].items![0].value).toBe(3);
    const list = trace('structures-reverse-list');
    expect(list[0].edges).toHaveLength(4);
    expect(list[2].edges).toHaveLength(3);
    last(list).edges!.pop();
    expect(list[0].edges).toHaveLength(4);
  });
});

describe('inclusive prefix sums', () => {
  it('includes the current element and supports zero and negative values', () => {
    expect(last(trace('structures-prefix-sum')).output).toEqual([3, 4, 8, 10]);
    expect(last(trace('structures-prefix-sum', { values: '0, -3, 5, -2' })).output).toEqual([0, -3, 2, 0]);
    expect(last(trace('structures-prefix-sum', { values: '7' })).output).toEqual([7]);
  });
});

describe('stack and queue operations', () => {
  it('removes stack values in last-in-first-out order', () => {
    const result = last(trace('structures-stack'));
    expect(result.output).toEqual([3, 1]);
    expect(result.auxiliary?.values).toEqual([2, 4]);
    expect(result.pointers).toEqual([{ index: 1, label: 'top' }]);
  });

  it('removes queue values in first-in-first-out order', () => {
    const result = last(trace('structures-queue'));
    expect(result.output).toEqual([4, 2]);
    expect(result.auxiliary?.values).toEqual([3, 1]);
    expect(result.pointers).toEqual([{ index: 0, label: 'front' }, { index: 1, label: 'back' }]);
  });

  it.each(['structures-stack', 'structures-queue'])('%s handles no removals, complete removal and duplicates', id => {
    expect(last(trace(id, { removeCount: '0' })).output).toEqual([3, 1, 4, 2]);
    const empty = last(trace(id, { removeCount: '4' }));
    expect(empty.output).toEqual([]); expect(empty.items).toEqual([]); expect(empty.pointers).toEqual([]);
    const duplicates = trace(id, { values: '5,5,5', removeCount: '1' });
    expect(last(duplicates).output).toEqual([5, 5]);
    expect(new Set(duplicates[3].items?.map(item => item.id)).size).toBe(3);
  });
});

describe('linked list reversal', () => {
  it('rewires edges while retaining node identities and coordinates', () => {
    const frames = trace('structures-reverse-list'), first = frames[0], result = last(frames);
    expect(result.output).toEqual([5, 4, 3, 2, 1]);
    expect(first.edges?.map(edge => `${edge.from}->${edge.to}`)).toEqual(['0->1', '1->2', '2->3', '3->4']);
    expect(frames[2].edges?.map(edge => `${edge.from}->${edge.to}`)).toEqual(['1->2', '2->3', '3->4']);
    expect(frames[5].edges?.map(edge => `${edge.from}->${edge.to}`)).toEqual(['1->0', '2->3', '3->4']);
    expect(result.edges?.map(edge => `${edge.from}->${edge.to}`)).toEqual(['1->0', '2->1', '3->2', '4->3']);
    for (const frame of frames) {
      expect(frame.nodes?.map(({ id, x, y }) => [id, x, y])).toEqual(first.nodes?.map(({ id, x, y }) => [id, x, y]));
      expect(frame.edges?.every(edge => edge.directed)).toBe(true);
    }
  });

  it('handles a single node and equal values without confusing identity', () => {
    const one = last(trace('structures-reverse-list', { values: '-7' }));
    expect(one.output).toEqual([-7]); expect(one.edges).toEqual([]);
    const equal = last(trace('structures-reverse-list', { values: '2,2,2' }));
    expect(equal.output).toEqual([2, 2, 2]);
    expect(equal.edges?.map(edge => `${edge.from}->${edge.to}`)).toEqual(['1->0', '2->1']);
  });
});

describe('Floyd cycle detection', () => {
  it.each([-1, 0, 1, 2, 3, 4, 5])('detects the configured entry %i and computes its index', entry => {
    const frames = trace('structures-cycle', { cycleEntry: String(entry) }), result = last(frames);
    expect(result.output).toEqual(entry < 0 ? ['No cycle'] : ['Cycle', entry]);
    expect(frames.length).toBeLessThan(100);
    if (entry >= 0) expect(result.edges?.some(edge => edge.from === '5' && edge.to === String(entry))).toBe(true);
    for (const frame of frames) expect(frame.nodes?.every(node => node.x >= 0 && node.x <= 100 && node.y >= 0 && node.y <= 100)).toBe(true);
  });

  it('supports one-node lists, self-loops and duplicate values', () => {
    expect(last(trace('structures-cycle', { values: '5', cycleEntry: '-1' })).output).toEqual(['No cycle']);
    const loop = last(trace('structures-cycle', { values: '5', cycleEntry: '0' }));
    expect(loop.output).toEqual(['Cycle', 0]);
    expect(loop.edges).toEqual([{ from: '0', to: '0', directed: true, active: false }]);
    expect(last(trace('structures-cycle', { values: '5,5,5,5', cycleEntry: '2' })).output).toEqual(['Cycle', 2]);
    expect(last(trace('structures-cycle', { values: '5,5,5,5', cycleEntry: '-1' })).output).toEqual(['No cycle']);
  });
});

describe('bounded inputs', () => {
  it.each([
    ['structures-prefix-sum', { values: '' }],
    ['structures-prefix-sum', { values: '1,2.5' }],
    ['structures-stack', { removeCount: '-1' }],
    ['structures-queue', { removeCount: '5' }],
    ['structures-reverse-list', { values: Array(9).fill('1').join(',') }],
    ['structures-cycle', { cycleEntry: '6' }],
    ['structures-cycle', { cycleEntry: '-2' }],
  ])('%s rejects unsupported input', (id, input) => {
    expect(() => trace(id as string, input as Record<string, string>)).toThrow();
  });
});
