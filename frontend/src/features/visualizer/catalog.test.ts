import { describe, expect, it } from 'vitest';
import { algorithms } from './index';
import { defaultInputs } from './types';

describe('registered AlgoTheatre catalogue', () => {
  it('registers 29 unique working algorithms across all eight categories', () => {
    expect(algorithms).toHaveLength(29);
    expect(new Set(algorithms.map(item => item.id)).size).toBe(29);
    expect(new Set(algorithms.map(item => item.category)).size).toBe(8);
    for (const algorithm of algorithms) {
      const frames = algorithm.generate(defaultInputs(algorithm));
      expect(frames.length, algorithm.id).toBeGreaterThan(1);
      expect(frames.length, algorithm.id).toBeLessThanOrEqual(3000);
      expect(frames.at(-1)?.complete, algorithm.id).toBe(true);
      expect(frames.at(-1)?.result, algorithm.id).toBeTruthy();
      for (const frame of frames) {
        for (const language of ['python', 'java', 'cpp'] as const) {
          expect(algorithm.code[language].some(line => line.tag === frame.codeTag), `${algorithm.id}/${language}/${frame.codeTag}`).toBe(true);
        }
        if (frame.items) expect(new Set(frame.items.map(item => item.id)).size, algorithm.id).toBe(frame.items.length);
        if (frame.nodes) {
          const nodeIds = new Set(frame.nodes.map(node => node.id));
          expect(nodeIds.size, algorithm.id).toBe(frame.nodes.length);
          for (const edge of frame.edges ?? []) {
            expect(nodeIds.has(edge.from), algorithm.id).toBe(true);
            expect(nodeIds.has(edge.to), algorithm.id).toBe(true);
          }
        }
      }
    }
  });
});
