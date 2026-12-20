import { describe, expect, it } from 'vitest';
import { advancedAlgorithms } from './advanced';
import { defaultInputs } from './types';
import type { TraceFrame } from './types';

const algorithm = (id: string) => advancedAlgorithms.find(item => item.id === id)!;
const trace = (id: string, input: Record<string, string> = {}) => {
  const item = algorithm(id);
  return item.generate({ ...defaultInputs(item), ...input });
};
const last = (frames: TraceFrame[]) => frames[frames.length - 1];

describe('advanced algorithm catalogue', () => {
  it('has 15 distinct algorithms, complete finite traces and linked code in all languages', () => {
    expect(advancedAlgorithms).toHaveLength(15);
    expect(new Set(advancedAlgorithms.map(a => a.id)).size).toBe(15);
    for (const item of advancedAlgorithms) {
      const frames = item.generate(defaultInputs(item));
      expect(frames.length, item.id).toBeGreaterThan(1);
      expect(frames.length, item.id).toBeLessThanOrEqual(3000);
      expect(last(frames).complete, item.id).toBe(true);
      expect(last(frames).result, item.id).toBeTruthy();
      expect(frames.slice(0, -1).some(frame => frame.complete), item.id).toBe(false);
      for (const frame of frames) {
        for (const language of ['python', 'java', 'cpp'] as const) {
          expect(item.code[language].some(line => line.tag === frame.codeTag), `${item.id}: ${frame.codeTag} in ${language}`).toBe(true);
        }
        if (frame.grid) {
          for (const key of [...frame.grid.active ?? [], ...frame.grid.dependencies ?? [], ...frame.grid.visited ?? []]) {
            expect(key).toMatch(/^\d+:\d+$/);
            const [r, c] = key.split(':').map(Number);
            expect(r).toBeLessThan(frame.grid.values.length);
            expect(c).toBeLessThan(frame.grid.values[r].length);
          }
        }
      }
    }
  });

  it('keeps previously generated snapshots independent', () => {
    const frames = trace('dp-knapsack');
    expect(frames[0].grid!.values[1][1]).toBeNull();
    last(frames).grid!.values[1][1] = 999;
    expect(frames[0].grid!.values[1][1]).toBeNull();
    expect(last(trace('dp-knapsack')).grid!.values[1][1]).toBe(0);
    const tree = trace('tree-inorder');
    expect(tree[0].output).toEqual([]);
    last(tree).output!.push(999);
    expect(tree[0].output).toEqual([]);
  });
});

describe('tree traversals', () => {
  it.each([
    ['tree-inorder', [2, 4, 6, 8, 10, 12, 14]],
    ['tree-preorder', [8, 4, 2, 6, 12, 10, 14]],
    ['tree-postorder', [2, 6, 4, 10, 14, 12, 8]],
    ['tree-level-order', [8, 4, 12, 2, 6, 10, 14]],
  ])('%s visits nodes in the correct order', (id, expected) => {
    const frames = trace(id as string);
    expect(last(frames).output).toEqual(expected);
    expect(last(frames).nodes?.every(node => node.tone === 'done')).toBe(true);
    expect(last(frames).edges).toHaveLength(6);
  });

  it('keeps separate identities for duplicate values and stable positions for 15 nodes', () => {
    const frames = trace('tree-inorder', { values: '5, 5, 5' });
    expect(last(frames).output).toEqual([5, 5, 5]);
    expect(new Set(last(frames).nodes?.map(n => n.id)).size).toBe(3);
    expect(last(trace('tree-inorder', { values: '42' })).output).toEqual([42]);
    const larger = trace('tree-preorder', { values: Array.from({ length: 15 }, (_, i) => i).join(',') });
    for (const frame of larger) {
      expect(frame.nodes?.map(({ x, y }) => [x, y])).toEqual(larger[0].nodes?.map(({ x, y }) => [x, y]));
      expect(frame.nodes?.every(n => n.x >= 5 && n.x <= 95 && n.y >= 0 && n.y <= 100)).toBe(true);
    }
  });
});

describe('graph algorithms', () => {
  it('uses queue order for BFS and recursive branch order for DFS', () => {
    expect(last(trace('graph-bfs')).output).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(last(trace('graph-dfs')).output).toEqual(['A', 'B', 'D', 'E', 'F', 'C']);
    for (const source of ['A', 'B', 'C', 'D', 'E', 'F']) for (const id of ['graph-bfs', 'graph-dfs']) {
      const output = last(trace(id, { source })).output!;
      expect(output[0]).toBe(source); expect(new Set(output).size).toBe(6);
    }
  });

  it('finds shortest distances and preserves unreachable nodes on directed edges', () => {
    expect(last(trace('graph-dijkstra')).output).toEqual(['A: 0', 'B: 3', 'C: 1', 'D: 4', 'E: 7', 'F: 8']);
    const fromF = last(trace('graph-dijkstra', { source: 'F' }));
    expect(fromF.output).toEqual(['A: ∞', 'B: ∞', 'C: ∞', 'D: ∞', 'E: ∞', 'F: 0']);
    expect(fromF.metrics?.Settled).toBe(1);
    expect(fromF.edges?.every(edge => edge.directed && edge.label)).toBe(true);
  });

  it('orders every topological edge from earlier to later', () => {
    const result = last(trace('graph-topological')), output = result.output!;
    expect(new Set(output).size).toBe(6);
    for (const edge of result.edges!) {
      expect(edge.directed).toBe(true);
      expect(output.indexOf(edge.from)).toBeLessThan(output.indexOf(edge.to));
    }
  });
});

describe('dynamic programming results', () => {
  it('handles recurrence base cases and the maximum supported index', () => {
    for (const [n, fib, stairs] of [[0, 0, 1], [1, 1, 1], [2, 1, 2], [8, 21, 34], [20, 6765, 10946]]) {
      expect(last(trace('dp-fibonacci', { n: String(n) })).output).toEqual([fib]);
      expect(last(trace('dp-climbing-stairs', { n: String(n) })).output).toEqual([stairs]);
    }
  });

  it('finds minimum coin counts, including impossible and zero amounts', () => {
    expect(last(trace('dp-coin-change')).output).toEqual([2]);
    expect(last(trace('dp-coin-change', { coins: '2,4', amount: '3' })).output).toEqual([-1]);
    expect(last(trace('dp-coin-change', { coins: '2,4', amount: '0' })).output).toEqual([0]);
    expect(last(trace('dp-coin-change', { coins: '1,1,3', amount: '6' })).output).toEqual([2]);
    expect(trace('dp-coin-change', { coins: '1,2,3,4,5,6,7,8', amount: '24' }).length).toBeLessThan(3000);
  });

  it('matches exhaustive 0–1 item selection without reusing an item', () => {
    expect(last(trace('dp-knapsack')).output).toEqual([11]);
    expect(last(trace('dp-knapsack', { weights: '2', values: '5', capacity: '4' })).output).toEqual([5]);
    const weights = [1, 2, 4, 5], values = [2, 7, 8, 12];
    for (let capacity = 0; capacity <= 15; capacity++) {
      let optimum = 0;
      for (let mask = 0; mask < 1 << weights.length; mask++) {
        let weight = 0, value = 0;
        weights.forEach((w, i) => { if (mask & 1 << i) { weight += w; value += values[i]; } });
        if (weight <= capacity) optimum = Math.max(optimum, value);
      }
      expect(last(trace('dp-knapsack', { weights: weights.join(','), values: values.join(','), capacity: String(capacity) })).output).toEqual([optimum]);
    }
  });

  it('recovers a subsequence of both strings with the optimal length', () => {
    const isSubsequence = (sub: string, value: string) => { let i = 0; for (const c of value) if (sub[i] === c) i++; return i === sub.length; };
    for (const [first, second, length] of [['ABCBDAB', 'BDCABA', 4], ['AAAA', 'AA', 2], ['', 'abc', 0], ['ABC', 'xyz', 0], ['AGGTAB', 'GXTXAYB', 4]] as const) {
      const result = last(trace('dp-lcs', { first, second })), sub = result.output![0] as string;
      expect(sub.length).toBe(length); expect(result.metrics?.Length).toBe(length);
      expect(isSubsequence(sub, first)).toBe(true); expect(isSubsequence(sub, second)).toBe(true);
    }
  });
});

describe('backtracking', () => {
  it.each([4, 5, 6])('places %i queens without row, column or diagonal conflicts', n => {
    const frames = trace('backtracking-n-queens', { n: String(n) }), grid = last(frames).grid!.values;
    expect(frames.length).toBeLessThanOrEqual(3000);
    const cols = grid.map(row => { expect(row.filter(v => v === '♛')).toHaveLength(1); return row.indexOf('♛'); });
    expect(new Set(cols).size).toBe(n);
    for (let r = 0; r < n; r++) for (let s = r + 1; s < n; s++) expect(Math.abs(cols[r] - cols[s])).not.toBe(s - r);
    expect(frames[0].grid!.values.flat().every(v => v === '')).toBe(true);
    if (n === 4) expect(last(frames).metrics!.Backtracks).toBeGreaterThan(0);
  });

  it('solves the 4×4 Sudoku while preserving every clue', () => {
    const frames = trace('backtracking-sudoku'), start = frames[0].grid!.values, grid = last(frames).grid!.values;
    const valid = (values: (string | number | null)[]) => expect([...values].sort()).toEqual([1, 2, 3, 4]);
    for (let r = 0; r < 4; r++) { valid(grid[r]); valid(grid.map(row => row[r])); for (let c = 0; c < 4; c++) if (start[r][c] !== null) expect(grid[r][c]).toBe(start[r][c]); }
    for (const r of [0, 2]) for (const c of [0, 2]) valid([grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1]]);
    expect(start.flat().filter(v => v === null)).toHaveLength(8);
    expect(last(frames).metrics!.Backtracks).toBeGreaterThan(0);
  });
});

describe('input bounds', () => {
  it.each([
    ['tree-inorder', { values: '' }],
    ['tree-inorder', { values: Array(16).fill('1').join(',') }],
    ['graph-bfs', { source: 'Z' }],
    ['graph-dijkstra', { source: 'Z' }],
    ['dp-fibonacci', { n: '21' }],
    ['dp-climbing-stairs', { n: '-1' }],
    ['dp-coin-change', { coins: '0,2' }],
    ['dp-knapsack', { weights: '2,3', values: '4' }],
    ['dp-lcs', { first: 'abcdefghijk' }],
    ['backtracking-n-queens', { n: '7' }],
  ])('%s rejects unsupported input', (id, input) => {
    expect(() => trace(id as string, input as Record<string, string>)).toThrow();
  });
});
