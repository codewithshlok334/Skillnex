import type { ExamKind, ExamLanguage } from './model';

export interface CustomQuestion {
  title: string;
  prompt: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  passage?: string;
  options?: string[];
  correctIndex?: number;
  explanation?: string;
  input?: string;
  output?: string;
  constraints?: string[];
  tests?: Array<{ sample: boolean; input: string; expected: string }>;
  checker?: 'TOKENS';
  starters?: Partial<Record<ExamLanguage, string>>;
}

export const customStarters: Record<ExamLanguage, string> = {
  python: 'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    # Read the input and print your answer.\n    pass\n\nif __name__ == "__main__":\n    solve()\n',
  java: 'import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        Scanner input = new Scanner(System.in);\n        // Read the input and print your answer.\n    }\n}\n',
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Read the input and print your answer.\n    return 0;\n}\n',
};

export function emptyCustomQuestion(kind: ExamKind): CustomQuestion {
  const common = { title: '', prompt: '', topic: '', difficulty: 'Medium' as const };
  return kind === 'MCQ'
    ? { ...common, passage: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' }
    : { ...common, input: '', output: '', constraints: [], checker: 'TOKENS', tests: [{ sample: true, input: '', expected: '' }, { sample: false, input: '', expected: '' }], starters: { ...customStarters } };
}

export function customTextSize(value: unknown): number {
  if (typeof value === 'string') return value.length;
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + customTextSize(item), 0);
  if (value && typeof value === 'object') return Object.values(value).reduce<number>((sum, item) => sum + customTextSize(item), 0);
  return 0;
}

export function validateCustomQuestion(kind: ExamKind, value: CustomQuestion): string[] {
  const errors: string[] = [];
  const text = (name: string, content: string | undefined, max: number, required = false) => {
    if (required && !content?.trim()) errors.push(name + ' is required.');
    if ((content?.length ?? 0) > max) errors.push(name + ' must contain no more than ' + max.toLocaleString() + ' characters.');
  };
  text('Title', value.title, 160, true); text('Question', value.prompt, 12000, true); text('Topic', value.topic, 120, true);
  text('Passage', value.passage, 8000);
  if (!['Easy', 'Medium', 'Hard'].includes(value.difficulty)) errors.push('Choose Easy, Medium or Hard.');
  if (kind === 'MCQ') {
    if (!value.options || value.options.length !== 4) errors.push('Add exactly four answer options.');
    else {
      value.options.forEach((option, index) => text('Option ' + String.fromCharCode(65 + index), option, 2000, true));
      if (new Set(value.options.map(option => option.trim().replace(/\s+/g, ' ').toLowerCase())).size !== 4) errors.push('Options must be different. They cannot differ only in spacing or letter case.');
    }
    if (!Number.isInteger(value.correctIndex) || value.correctIndex! < 0 || value.correctIndex! > 3) errors.push('Choose one correct answer.');
    text('Answer explanation', value.explanation, 8000, true);
  } else {
    text('Input format', value.input, 4000, true); text('Output format', value.output, 4000, true);
    if ((value.constraints?.length ?? 0) > 40) errors.push('Use no more than 40 constraint lines.');
    value.constraints?.forEach((line, index) => text('Constraint ' + (index + 1), line, 500));
    const tests = value.tests ?? [];
    if (tests.length < 2 || tests.length > 20) errors.push('Add between 2 and 20 test cases.');
    if (!tests.some(test => test.sample)) errors.push('Add at least one sample test case.');
    if (!tests.some(test => !test.sample)) errors.push('Add at least one hidden test case.');
    tests.forEach((test, index) => { text('Case ' + (index + 1) + ' input', test.input, 8000); text('Case ' + (index + 1) + ' expected output', test.expected, 8000); });
    if (value.checker !== 'TOKENS') errors.push('Use the standard token-based output checker.');
    for (const language of ['java', 'cpp', 'python'] as const) text(language + ' starter', value.starters?.[language], 12000);
  }
  if (customTextSize(value) > 64000) errors.push('This question exceeds the 64,000-character combined content limit. Shorten the statement or test cases.');
  return errors;
}

export function normalizeCustomQuestion(kind: ExamKind, value: CustomQuestion): CustomQuestion {
  const base = { title: value.title.trim(), prompt: value.prompt.trim(), topic: value.topic?.trim() ?? '', difficulty: value.difficulty, passage: value.passage?.trim() || undefined };
  return kind === 'MCQ'
    ? { ...base, options: value.options?.map(option => option.trim()), correctIndex: value.correctIndex, explanation: value.explanation?.trim() }
    : { ...base, input: value.input?.trim(), output: value.output?.trim(), constraints: value.constraints?.map(line => line.trim()).filter(Boolean), checker: 'TOKENS', tests: value.tests?.map(test => ({ sample: test.sample, input: test.input, expected: test.expected })), starters: Object.fromEntries(Object.entries(value.starters ?? {}).filter(([, code]) => code?.trim())) };
}
