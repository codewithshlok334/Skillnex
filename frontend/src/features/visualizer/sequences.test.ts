import { describe, expect, it } from 'vitest';
import { sequenceAlgorithms } from './sequences';
import { defaultInputs, type Algorithm } from './types';

const algorithm = (id: string): Algorithm => {
  const found = sequenceAlgorithms.find(item => item.id === id);
  if (!found) throw new Error(`Missing algorithm: ${id}`);
  return found;
};
const trace = (id: string, values: Record<string, string>) => {
  const entry = algorithm(id);
  return entry.generate({ ...defaultInputs(entry), ...values });
};
const last = <T,>(values: T[]): T => values[values.length - 1];
const sorts = ['bubble-sort', 'selection-sort', 'insertion-sort', 'merge-sort', 'quick-sort'];

describe('array sorting traces', () => {
  const cases = [
    [1], [4, 4, 4], [-99, 99, 0, -99], [1, 2, 3, 4], [4, 3, 2, 1],
    [3, 1, 3, 2, 1, 3], [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  ];
  for (const id of sorts) {
    it(`${id} sorts edge cases and preserves every input identity`, () => {
      for (const input of cases) {
        const frames = trace(id, { array: input.join(',') });
        expect(last(frames).output).toEqual([...input].sort((a, b) => a - b));
        expect(last(frames).complete).toBe(true);
        expect(frames.length).toBeLessThan(600);
        for (const frame of frames) {
          expect(frame.items).toHaveLength(input.length);
          expect(new Set(frame.items!.map(item => item.id)).size).toBe(input.length);
          for (const item of frame.items!) expect(item.value).toBe(input[Number(item.id.slice(5))]);
        }
        expect(frames[0].items!.map(item => item.value)).toEqual(input);
      }
    });
  }

  it.each(['bubble-sort', 'insertion-sort', 'merge-sort'])('%s preserves the order of equal values', id => {
    const frame = last(trace(id, { array: '3,1,3,1,3,1' }));
    expect(frame.items!.filter(item => item.value === 1).map(item => item.id)).toEqual(['item-1', 'item-3', 'item-5']);
    expect(frame.items!.filter(item => item.value === 3).map(item => item.id)).toEqual(['item-0', 'item-2', 'item-4']);
  });

  it('counts real comparisons and swaps for Bubble Sort', () => {
    expect(last(trace('bubble-sort', { array: '1,2,3,4' })).metrics).toEqual({ Comparisons: 3, Swaps: 0 });
    expect(last(trace('bubble-sort', { array: '4,3,2,1' })).metrics).toEqual({ Comparisons: 6, Swaps: 6 });
    expect(last(trace('selection-sort', { array: '1,2,3,4' })).metrics).toEqual({ Comparisons: 6, Swaps: 0 });
  });

  it('merges in a separate buffer before copying back', () => {
    const frames = trace('merge-sort', { array: '4,3,2,1' });
    const firstTake = frames.findIndex(frame => frame.codeTag === 'take');
    expect(frames[firstTake].auxiliary!.values).toEqual([3]);
    expect(frames[firstTake].items!.map(item => item.value)).toEqual([4, 3, 2, 1]);
    const firstMerge = frames.find(frame => frame.codeTag === 'merge')!;
    expect(firstMerge.items!.map(item => item.value)).toEqual([3, 4, 2, 1]);
  });
});

describe('search and array patterns', () => {
  it('linear search returns the first occurrence, including endpoints', () => {
    expect(last(trace('linear-search', { array: '8,2,8', target: '8' })).output).toEqual([0]);
    expect(last(trace('linear-search', { array: '8,2,9', target: '9' })).output).toEqual([2]);
    expect(last(trace('linear-search', { array: '8,2,9', target: '-1' })).output).toEqual([-1]);
  });

  it('binary search finds endpoints and handles absent targets and duplicates', () => {
    for (const target of [-99, -2, 0, 5, 99]) {
      const input = [-99, -2, 0, 5, 5, 99];
      const frames = trace('binary-search', { array: input.join(','), target: String(target) });
      expect(input[Number(last(frames).output![0])]).toBe(target);
      expect(last(frames).metrics!.Probes).toBeLessThanOrEqual(3);
    }
    expect(last(trace('binary-search', { array: '1', target: '2' })).output).toEqual([-1]);
    expect(last(trace('binary-search', { array: '1,3,5', target: '4' })).output).toEqual([-1]);
  });

  it('two pointers finds distinct indices and reports impossible sums', () => {
    const pair = last(trace('two-pointers', { array: '-5,-2,0,3,8', target: '6' })).output;
    expect(pair).toEqual([1, 4]);
    expect(last(trace('two-pointers', { array: '3,3', target: '6' })).output).toEqual([0, 1]);
    expect(last(trace('two-pointers', { array: '3', target: '6' })).output).toEqual([]);
    expect(last(trace('two-pointers', { array: '1,3,5', target: '7' })).output).toEqual([]);
  });

  it('sliding window handles negative arrays, ties, and boundary window sizes', () => {
    expect(last(trace('sliding-window', { array: '-8,-2,-5,-1', size: '2' })).output).toEqual([-6]);
    expect(last(trace('sliding-window', { array: '4,-2,8', size: '1' })).output).toEqual([8]);
    expect(last(trace('sliding-window', { array: '4,-2,8', size: '3' })).output).toEqual([10]);
    const tied = last(trace('sliding-window', { array: '1,1,1', size: '2' }));
    expect(tied.output).toEqual([2]);
    expect(tied.pointers![0].index).toBe(0);
    expect(tied.metrics).toEqual({ 'Windows evaluated': 2 });
  });

  it('sliding sums agree with independently enumerated windows', () => {
    const input = [7, -3, 0, 9, -12, 5, 4, -1];
    for (let size = 1; size <= input.length; size++) {
      const expected = Math.max(...input.slice(0, input.length - size + 1).map((_, start) => input.slice(start, start + size).reduce((a, b) => a + b, 0)));
      expect(last(trace('sliding-window', { array: input.join(','), size: String(size) })).output).toEqual([expected]);
    }
  });
});

describe('trace safety and code correspondence', () => {
  it.each(sequenceAlgorithms.map(entry => [entry.id]))('%s provides independent frames and matching language tags', id => {
    const entry = algorithm(id), frames = entry.generate(defaultInputs(entry));
    for (const language of ['python', 'java', 'cpp'] as const) {
      const tags = new Set(entry.code[language].map(line => line.tag));
      for (const frame of frames) expect(tags.has(frame.codeTag), `${id}: ${language} lacks ${frame.codeTag}`).toBe(true);
      expect(entry.code[language].every(line => !line.text.includes('§'))).toBe(true);
    }
    const rest = JSON.stringify(frames.slice(1));
    frames[0].items![0].value = 10000;
    expect(JSON.stringify(frames.slice(1))).toBe(rest);
    expect(entry.generate(defaultInputs(entry))[0].items![0].value).not.toBe(10000);
  });

  it('rejects malformed, oversized, nonintegral, and out-of-range arrays', () => {
    for (const entry of sequenceAlgorithms) {
      for (const array of ['', '1,,2', '1.5,2', '100,0', '1,'.repeat(13) + '1', 'NaN', 'Infinity']) {
        expect(() => entry.generate({ ...defaultInputs(entry), array })).toThrow();
      }
    }
  });

  it('enforces sorted preconditions and valid window sizes', () => {
    expect(() => trace('binary-search', { array: '3,1,2' })).toThrow(/ascending/);
    expect(() => trace('two-pointers', { array: '3,1,2' })).toThrow(/ascending/);
    for (const size of ['0', '4', '1.2', 'Infinity']) expect(() => trace('sliding-window', { array: '1,2,3', size })).toThrow();
    expect(() => trace('linear-search', { target: '199' })).toThrow();
  });
});
