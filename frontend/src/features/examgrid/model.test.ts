import { describe, expect, it } from 'vitest';
import { answerChanged, clockText, csvCell, examPhase, hasAnswer, participantCsv, serverClock } from './model';

describe('ExamGrid authoritative clock display', () => {
  const test = { status: 'PUBLISHED', startAt: 1000, endAt: 5000 };
  it('uses inclusive start and exclusive deadline', () => {
    expect(examPhase(test, 999)).toBe('UPCOMING');
    expect(examPhase(test, 1000)).toBe('LIVE');
    expect(examPhase(test, 4999)).toBe('LIVE');
    expect(examPhase(test, 5000)).toBe('ENDED');
  });
  it('respects cancellation and unpublished tests regardless of time', () => {
    expect(examPhase({ ...test, status: 'CANCELLED' }, 3000)).toBe('CANCELLED');
    expect(examPhase({ ...test, status: 'DRAFT' }, 6000)).toBe('DRAFT');
  });
  it('advances using monotonic elapsed time instead of device wall clock', () => {
    expect(serverClock(100_000, 800, 2300)).toBe(101_500);
    expect(serverClock(100_000, 800, 700)).toBe(100_000);
    expect(clockText(-1)).toBe('00:00');
    expect(clockText(3601000)).toBe('01:00:01');
    expect(clockText(500)).toBe('00:01');
  });
});

describe('ExamGrid saved answers and exports', () => {
  const answer = { questionId: 'q', choiceIndex: 0, language: 'python' as const, code: '', marked: false, revision: 1 };
  it('recognizes the first MCQ choice and rejects an empty coding response', () => {
    expect(hasAnswer({ kind: 'MCQ' }, answer)).toBe(true);
    expect(hasAnswer({ kind: 'MCQ' }, { ...answer, choiceIndex: null })).toBe(false);
    expect(hasAnswer({ kind: 'CODE' }, { ...answer, code: '  ' })).toBe(false);
    expect(hasAnswer({ kind: 'CODE' }, { ...answer, code: 'print(1)' })).toBe(true);
  });
  it('treats changing a language or review marker as a pending save', () => {
    expect(answerChanged(answer, { ...answer, revision: 5 })).toBe(false);
    expect(answerChanged(answer, { ...answer, language: 'java' })).toBe(true);
    expect(answerChanged(answer, { ...answer, marked: true })).toBe(true);
  });
  it('neutralizes spreadsheet formulas and preserves commas, quotes and newlines', () => {
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('  @SUM(A1)')).toBe('"\'  @SUM(A1)"');
    expect(csvCell('A, "B"')).toBe('"A, ""B"""');
    expect(csvCell('\t=cmd')).toBe('"\'\t=cmd"');
    expect(participantCsv([])).toContain('Submitted at (UTC)');
  });
});
import { test as extraTest, expect as extraExpect } from 'vitest';
import { recommendedPoints, parseBufferedAnswer, parseLanguageDraft, isBufferedAnswerConfirmed } from './model';

extraTest('difficulty sets appropriate MCQ and coding point defaults', () => {
  extraExpect(['Easy', 'Medium', 'Hard'].map(level => recommendedPoints('MCQ', level))).toEqual([1, 2, 3]);
  extraExpect(['easy', 'medium', 'hard'].map(level => recommendedPoints('CODE', level))).toEqual([10, 20, 30]);
});
extraTest('submission cleanup only removes a confirmed identical browser answer', () => {
  const answer = { questionId: 'q-1', choiceIndex: null, language: 'python' as const, code: 'print(42)', marked: false, revision: 2 };
  const buffer = { answer, baseRevision: 2, savedAt: 1000 };
  extraExpect(isBufferedAnswerConfirmed(buffer, { ...answer, revision: 3 })).toBe(true);
  extraExpect(isBufferedAnswerConfirmed(buffer, { ...answer, code: 'print(41)' })).toBe(false);
  extraExpect(isBufferedAnswerConfirmed(buffer, undefined)).toBe(false);
});
extraTest('alternate-language recovery preserves empty drafts and rejects mismatched or oversized code', () => {
  extraExpect(parseLanguageDraft(JSON.stringify({ language: 'python', code: 'print(42)' }), 'python')).toBe('print(42)');
  extraExpect(parseLanguageDraft(JSON.stringify({ language: 'java', code: '' }), 'java')).toBe('');
  extraExpect(parseLanguageDraft(JSON.stringify({ language: 'python', code: 'print(42)' }), 'java')).toBeNull();
  extraExpect(parseLanguageDraft(JSON.stringify({ language: 'cpp', code: 'x'.repeat(40001) }), 'cpp')).toBeNull();
});
extraTest('local answer recovery rejects unrelated or malformed drafts and preserves the base revision', () => {
  const answer = { questionId: 'q-1', choiceIndex: null, language: 'python', code: 'print(42)', marked: false, revision: 3 };
  const text = JSON.stringify({ answer, baseRevision: 3, savedAt: 1000 });
  extraExpect(parseBufferedAnswer(text, 'q-1')?.baseRevision).toBe(3);
  extraExpect(parseBufferedAnswer(text, 'q-2')).toBeNull();
  extraExpect(parseBufferedAnswer('{broken', 'q-1')).toBeNull();
  extraExpect(parseBufferedAnswer(JSON.stringify({ answer: { ...answer, choiceIndex: 4 }, baseRevision: 3, savedAt: 1000 }), 'q-1')).toBeNull();
});
import { buildExamSchedule, initialLobbyMinutes } from './model';

extraTest('new tests default to a joining countdown while old drafts keep their fixed schedule', () => {
  extraExpect(initialLobbyMinutes()).toBe(10);
  extraExpect(initialLobbyMinutes({})).toBe(0);
  extraExpect(initialLobbyMinutes({ lobbyMinutes: 15 })).toBe(15);
});
extraTest('joining time is separate from exam duration and a stable anchor preserves retry timestamps', () => {
  const now = Date.UTC(2026, 10, 15, 10, 0);
  const input = { lobbyMinutes: 10 as const, durationMinutes: 45, scheduledStartAt: NaN, now };
  const schedule = buildExamSchedule(input);
  extraExpect(schedule.startAt - now).toBe(10 * 60000);
  extraExpect(schedule.endAt - schedule.startAt).toBe(45 * 60000);
  extraExpect(buildExamSchedule(input)).toEqual(schedule);
  extraExpect(buildExamSchedule({ ...input, lobbyMinutes: 15, durationMinutes: 1 }).endAt - now).toBe(16 * 60000);
});
extraTest('fixed schedules retain their exact start and reject past starts or invalid durations', () => {
  const now = Date.UTC(2026, 10, 15, 10, 0), startAt = now + 3600000;
  extraExpect(buildExamSchedule({ lobbyMinutes: 0, durationMinutes: 240, scheduledStartAt: startAt, now })).toEqual({ startAt, endAt: startAt + 240 * 60000 });
  for (const durationMinutes of [0, -1, 241, 2.5, NaN]) extraExpect(() => buildExamSchedule({ lobbyMinutes: 10, durationMinutes, scheduledStartAt: startAt, now })).toThrow();
  extraExpect(() => buildExamSchedule({ lobbyMinutes: 0, durationMinutes: 60, scheduledStartAt: now, now })).toThrow('future');
});
