import { describe, expect, it } from 'vitest';
import { customTextSize, emptyCustomQuestion, normalizeCustomQuestion, validateCustomQuestion, type CustomQuestion } from './customQuestion';

function mcq(): CustomQuestion { return { ...emptyCustomQuestion('MCQ'), title: 'Stable sort', prompt: 'Which approach preserves equal-key order?', topic: 'Sorting', options: ['Merge sort', 'Heap sort', 'Selection sort', 'Quicksort'], correctIndex: 0, explanation: 'Stable merge sorting retains the original order of equal keys.' }; }
function code(): CustomQuestion { return { ...emptyCustomQuestion('CODE'), title: 'Print the total', prompt: 'Add the input integers.', topic: 'Arithmetic', input: 'Two integers a and b.', output: 'Print their sum.', tests: [{ sample: true, input: '2 3', expected: '5' }, { sample: false, input: '-4 7', expected: '3' }] }; }

describe('custom question authoring', () => {
  it('accepts a complete MCQ and rejects ambiguous options or a missing explanation', () => {
    expect(validateCustomQuestion('MCQ', mcq())).toEqual([]);
    expect(validateCustomQuestion('MCQ', { ...mcq(), topic: '' })).toContain('Topic is required.');
    expect(validateCustomQuestion('MCQ', { ...mcq(), options: ['A B', ' a   b ', 'C', 'D'] }).some(error => error.includes('different'))).toBe(true);
    expect(validateCustomQuestion('MCQ', { ...mcq(), explanation: '', correctIndex: 4 }).length).toBe(2);
  });
  it('requires sample and hidden cases and enforces per-case limits', () => {
    expect(validateCustomQuestion('CODE', code())).toEqual([]);
    expect(validateCustomQuestion('CODE', { ...code(), tests: [{ sample: true, input: '', expected: '' }, { sample: true, input: '1', expected: '1' }] })).toContain('Add at least one hidden test case.');
    expect(validateCustomQuestion('CODE', { ...code(), tests: [{ sample: true, input: 'x'.repeat(8001), expected: '' }, { sample: false, input: '', expected: '' }] }).some(error => error.includes('8,000'))).toBe(true);
  });
  it('allows deliberate empty input/output but rejects too many tests and oversized combined content', () => {
    expect(validateCustomQuestion('CODE', { ...code(), tests: [{ sample: true, input: '', expected: '' }, { sample: false, input: '', expected: '' }] })).toEqual([]);
    expect(validateCustomQuestion('CODE', { ...code(), tests: Array.from({ length: 21 }, (_, index) => ({ sample: index === 0, input: '', expected: '' })) })).toContain('Add between 2 and 20 test cases.');
    expect(validateCustomQuestion('CODE', { ...code(), tests: Array.from({ length: 5 }, (_, index) => ({ sample: index === 0, input: 'a'.repeat(8000), expected: 'b'.repeat(8000) })) }).some(error => error.includes('combined'))).toBe(true);
  });
  it('omits unrelated fields and blank starter overrides while preserving test whitespace', () => {
    const normalized = normalizeCustomQuestion('CODE', { ...code(), options: ['A', 'B', 'C', 'D'], explanation: 'Not coding data', starters: { java: '', python: 'print(input())' }, tests: [{ sample: true, input: ' 2 3\n', expected: '5\n' }, { sample: false, input: '', expected: '' }] });
    expect(normalized).not.toHaveProperty('options'); expect(normalized).not.toHaveProperty('explanation');
    expect(normalized.starters).toEqual({ python: 'print(input())' }); expect(normalized.tests?.[0].input).toBe(' 2 3\n');
    expect(normalizeCustomQuestion('MCQ', { ...mcq(), tests: code().tests })).not.toHaveProperty('tests');
  });
  it('provides valid entry-point scaffolds for the three supported languages', () => {
    const value = emptyCustomQuestion('CODE');
    expect(value.starters?.java).toContain('public class Main'); expect(value.starters?.cpp).toContain('int main()'); expect(value.starters?.python).toContain('sys.stdin.read()');
    expect(customTextSize({ a: 'abc', b: ['de', 'f'], number: 99 })).toBe(6);
  });
});
