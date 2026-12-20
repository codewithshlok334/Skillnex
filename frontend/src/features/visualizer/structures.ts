import { integer, numbers, snapshot } from './types';
import type { Algorithm, CodeLine, Language, TraceFrame, VisualEdge, VisualNode } from './types';

type Block = [tag: string, python: string, java: string, cpp: string];
function code(...blocks: Block[]): Record<Language, CodeLine[]> {
  return Object.fromEntries((['python', 'java', 'cpp'] as const).map((language, i) => [language,
    blocks.flatMap(block => block[i + 1].split('\n').map(text => ({ text, tag: block[0] }))),
  ])) as Record<Language, CodeLine[]>;
}
function record() {
  const frames: TraceFrame[] = [];
  return { frames, add: (frame: TraceFrame) => frames.push(snapshot(frame)) };
}
const valuesInput = (defaultValue = '3, 1, 4, 2', max = 12) => ({ id: 'values', label: 'Values', defaultValue, kind: 'numbers' as const, hint: `1–${max} integers between −99 and 99.` });

const prefixSum: Algorithm = { id: 'structures-prefix-sum', title: 'Prefix sum', category: 'Array patterns', description: 'Build inclusive running sums: prefix[i] contains every value from index 0 through i.', complexity: { time: 'O(n)', space: 'O(n) output' }, inputs: [valuesInput()], view: 'array',
  code: code(
    ['init', 'def prefix_sum(values):\n    prefix, total = [], 0', 'int[] prefixSum(int[] values) {\n  int[] prefix = new int[values.length];\n  int total = 0;', 'vector<int> prefixSum(const vector<int>& values) {\n  vector<int> prefix; int total = 0;'],
    ['sum', '    for value in values:\n        total += value\n        prefix.append(total)', '  for (int i = 0; i < values.length; i++) {\n    total += values[i];\n    prefix[i] = total;\n  }', '  for (int value : values) {\n    total += value; prefix.push_back(total);\n  }'],
    ['done', '    return prefix', '  return prefix;\n}', '  return prefix;\n}']),
  generate(input) {
    const values = numbers(input.values), sums: number[] = [], { frames, add } = record(); let total = 0;
    const emit = (title: string, tag: string, current: number | null, complete = false) => add({ title, description: complete ? 'Each output is the sum through the corresponding input index, including that index.' : 'Add the next value to the running total and append that total.', codeTag: tag,
      items: values.map((value, i) => ({ id: String(i), value, tone: current === i ? 'active' : i < sums.length ? 'done' : 'idle' })), pointers: current === null ? [] : [{ index: current, label: 'i' }], output: sums, metrics: { 'Running total': total }, complete, ...(complete ? { result: `Inclusive prefix sums: ${sums.join(', ')}` } : {}) });
    emit('Start with total 0', 'init', null);
    values.forEach((value, i) => { const previous = total; total += value; sums.push(total); emit(`${previous} + (${value}) = ${total}`, 'sum', i); });
    emit('Prefix sums complete', 'done', null, true); return frames;
  } };

function containerAlgorithm(queue: boolean): Algorithm {
  return { id: queue ? 'structures-queue' : 'structures-stack', title: queue ? 'Queue · enqueue / dequeue' : 'Stack · push / pop', category: 'Data structures',
    description: queue ? 'Enqueue every value, then dequeue the requested count. The first value in is the first value out.' : 'Push every value, then pop the requested count. The last value in is the first value out.',
    complexity: { time: 'O(n + removals)', space: 'O(n)' }, inputs: [valuesInput(), { id: 'removeCount', label: queue ? 'Values to dequeue' : 'Values to pop', defaultValue: '2', kind: 'number', min: 0, max: 12, hint: '0 through the number of input values.' }], view: queue ? 'queue' : 'stack',
    code: queue ? code(
      ['init', 'from collections import deque\ndef simulate(values, remove_count):\n    queue, removed = deque(), []', 'List<List<Integer>> simulate(int[] values, int removeCount) {\n  Queue<Integer> queue = new ArrayDeque<>();\n  List<Integer> removed = new ArrayList<>();', 'pair<vector<int>, vector<int>> simulate(const vector<int>& values, int removeCount) {\n  queue<int> q; vector<int> removed;'],
      ['add', '    for value in values:\n        queue.append(value)', '  for (int value : values) queue.add(value);', '  for (int value : values) q.push(value);'],
      ['remove', '    for _ in range(remove_count):\n        removed.append(queue.popleft())', '  for (int i = 0; i < removeCount; i++) removed.add(queue.remove());', '  for (int i = 0; i < removeCount; ++i) {\n    removed.push_back(q.front()); q.pop();\n  }'],
      ['done', '    return list(queue), removed', '  return List.of(new ArrayList<>(queue), removed);\n}', '  vector<int> remaining;\n  while (!q.empty()) { remaining.push_back(q.front()); q.pop(); }\n  return {remaining, removed};\n}']) : code(
      ['init', 'def simulate(values, remove_count):\n    stack, removed = [], []', 'List<List<Integer>> simulate(int[] values, int removeCount) {\n  List<Integer> stack = new ArrayList<>(), removed = new ArrayList<>();', 'pair<vector<int>, vector<int>> simulate(const vector<int>& values, int removeCount) {\n  vector<int> stack, removed;'],
      ['add', '    for value in values:\n        stack.append(value)', '  for (int value : values) stack.add(value);', '  for (int value : values) stack.push_back(value);'],
      ['remove', '    for _ in range(remove_count):\n        removed.append(stack.pop())', '  for (int i = 0; i < removeCount; i++) removed.add(stack.remove(stack.size() - 1));', '  for (int i = 0; i < removeCount; ++i) {\n    removed.push_back(stack.back()); stack.pop_back();\n  }'],
      ['done', '    return stack, removed', '  return List.of(stack, removed);\n}', '  return {stack, removed};\n}']),
    generate(input) {
      const values = numbers(input.values), count = integer(input.removeCount, 0, values.length, 'Removal count');
      const storage: { id: string; value: number }[] = [], removed: number[] = [], { frames, add } = record();
      // A head index models O(1) queue removal; old entries remain outside the live queue.
      let head = 0;
      const emit = (title: string, tag: string, activeId: string | null, complete = false) => {
        const live = queue ? storage.slice(head) : storage;
        add({ title, description: queue ? 'Remaining values are shown front to back.' : 'Remaining values are shown bottom to top.', codeTag: tag,
          items: live.map(item => ({ ...item, tone: item.id === activeId ? 'active' : complete ? 'done' : 'idle' })),
          pointers: live.length ? queue ? [{ index: 0, label: 'front' }, ...(live.length > 1 ? [{ index: live.length - 1, label: 'back' }] : [])] : [{ index: live.length - 1, label: 'top' }] : [],
          output: live.map(item => item.value), auxiliary: { label: 'Removed · first removal first', values: removed }, metrics: { Size: live.length }, complete,
          ...(complete ? { result: `${queue ? 'Queue' : 'Stack'} remaining: ${live.length ? live.map(item => item.value).join(', ') : '(empty)'}. Removed: ${removed.length ? removed.join(', ') : '(none)'}.` } : {}) });
      };
      emit(queue ? 'Start with an empty queue' : 'Start with an empty stack', 'init', null);
      values.forEach((value, i) => { storage.push({ id: String(i), value }); emit(`${queue ? 'Enqueue' : 'Push'} ${value}`, 'add', String(i)); });
      for (let i = 0; i < count; i++) { const item = queue ? storage[head++] : storage.pop()!; removed.push(item.value); emit(`${queue ? 'Dequeue' : 'Pop'} ${item.value}`, 'remove', null); }
      emit('Operations complete', 'done', null, true); return frames;
    } };
}

type Link = number | null;
function pointerName(label: string, index: Link, values: number[]) { return `${label}: ${index === null ? 'null' : `node ${index} (${values[index]})`}`; }
function listNodes(values: number[], current: Link, marked: Link, circle: boolean, complete = false): VisualNode[] {
  return values.map((value, i) => {
    const angle = -Math.PI / 2 + 2 * Math.PI * i / values.length;
    return { id: String(i), label: String(value), x: circle ? values.length === 1 ? 50 : 50 + 36 * Math.cos(angle) : values.length === 1 ? 50 : 10 + 80 * i / (values.length - 1), y: circle ? values.length === 1 ? 50 : 50 + 36 * Math.sin(angle) : 50,
      tone: complete ? 'done' : i === current ? 'active' : i === marked ? 'compare' : 'idle' };
  });
}
function listEdges(next: Link[], active: [number, number][] = []): VisualEdge[] {
  return next.flatMap((to, from) => to === null ? [] : [{ from: String(from), to: String(to), directed: true, active: active.some(([a, b]) => a === from && b === to) }]);
}
const reverseList: Algorithm = { id: 'structures-reverse-list', title: 'Reverse a linked list', category: 'Data structures', description: 'Change actual next pointers while keeping node positions fixed. Save the next node before redirecting each link.', complexity: { time: 'O(n)', space: 'O(1) auxiliary' }, inputs: [valuesInput('1, 2, 3, 4, 5', 8)], view: 'linked-list',
  code: code(
    ['init', 'def reverse_list(head):\n    prev, current = None, head', '// Node contains value and next fields.\nNode reverseList(Node head) {\n  Node prev = null, current = head;', '// Node contains value and next fields.\nNode* reverseList(Node* head) {\n  Node* prev = nullptr; Node* current = head;'],
    ['save', '    while current is not None:\n        following = current.next', '  while (current != null) {\n    Node following = current.next;', '  while (current != nullptr) {\n    Node* following = current->next;'],
    ['reverse', '        current.next = prev', '    current.next = prev;', '    current->next = prev;'],
    ['advance', '        prev, current = current, following', '    prev = current; current = following;\n  }', '    prev = current; current = following;\n  }'],
    ['done', '    return prev', '  return prev;\n}', '  return prev;\n}']),
  generate(input) {
    const values = numbers(input.values, { maxLength: 8 }), next: Link[] = values.map((_, i) => i + 1 < values.length ? i + 1 : null), { frames, add } = record();
    let prev: Link = null, current: Link = 0, following: Link = null, reversed = 0;
    const emit = (title: string, tag: string, complete = false) => {
      const output: number[] = []; if (complete) for (let i = prev; i !== null; i = next[i]) output.push(values[i]);
      add({ title, description: complete ? 'The returned head is the former tail. Every next pointer is reversed.' : 'Node indices stay fixed from left to right; arrows show the current next pointers.', codeTag: tag, nodes: listNodes(values, current, prev, false, complete), edges: listEdges(next, tag === 'reverse' && current !== null && prev !== null ? [[current, prev]] : []), auxiliary: { label: 'Pointers · zero-based node indices', values: [pointerName('prev', prev, values), pointerName('current', current, values), pointerName('following', following, values)] }, metrics: { Reversed: reversed }, output, complete, ...(complete ? { result: `Reversed list: ${output.join(' → ')}` } : {}) });
    };
    emit('Set previous to null and current to head', 'init');
    while (current !== null) {
      following = next[current]; emit(`Save the next node after ${values[current]}`, 'save');
      next[current] = prev; emit(`Redirect the next pointer of ${values[current]}`, 'reverse');
      prev = current; current = following; reversed++; emit('Advance previous and current', 'advance');
    }
    emit('Linked list reversal complete', 'done', true); return frames;
  } };

const floyd: Algorithm = { id: 'structures-cycle', title: 'Floyd cycle detection', category: 'Data structures', description: 'Move slow by one link and fast by two. If they meet, reset slow to head and move both by one to locate the cycle entry.', complexity: { time: 'O(n)', space: 'O(1) auxiliary' }, inputs: [valuesInput('1, 2, 3, 4, 5, 6', 8), { id: 'cycleEntry', label: 'Cycle entry index', defaultValue: '1', kind: 'number', min: -1, max: 7, hint: 'Zero-based index of the tail’s next node; −1 means no cycle.' }], view: 'linked-list',
  code: code(
    ['init', 'def cycle_entry(head):\n    slow = fast = head', '// Node contains value and next fields.\nNode cycleEntry(Node head) {\n  Node slow = head, fast = head;', '// Node contains value and next fields.\nNode* cycleEntry(Node* head) {\n  Node* slow = head; Node* fast = head;'],
    ['move', '    while fast is not None and fast.next is not None:\n        slow = slow.next\n        fast = fast.next.next', '  while (fast != null && fast.next != null) {\n    slow = slow.next; fast = fast.next.next;', '  while (fast != nullptr && fast->next != nullptr) {\n    slow = slow->next; fast = fast->next->next;'],
    ['meet', '        if slow is fast:', '    if (slow == fast) {', '    if (slow == fast) {'],
    ['reset', '            slow = head', '      slow = head;', '      slow = head;'],
    ['entry', '            while slow is not fast:\n                slow, fast = slow.next, fast.next', '      while (slow != fast) { slow = slow.next; fast = fast.next; }', '      while (slow != fast) { slow = slow->next; fast = fast->next; }'],
    ['found', '            return slow', '      return slow;\n    }\n  }', '      return slow;\n    }\n  }'],
    ['none', '    return None', '  return null;\n}', '  return nullptr;\n}']),
  generate(input) {
    const values = numbers(input.values, { maxLength: 8 }), entry = integer(input.cycleEntry, -1, values.length - 1, 'Cycle entry');
    const next: Link[] = values.map((_, i) => i + 1 < values.length ? i + 1 : entry < 0 ? null : entry), { frames, add } = record();
    let slow: Link = 0, fast: Link = 0, rounds = 0, entrySteps = 0, found = false;
    const emit = (title: string, tag: string, active: [number, number][] = [], complete = false) => add({ title, description: complete ? (found ? `Cycle entry is zero-based index ${slow}, with value ${values[slow!]}.` : 'Fast reached the end, so this linked list has no cycle.') : tag === 'entry' || tag === 'reset' ? 'Both pointers now move one link per step; their next meeting identifies the entry.' : 'Slow advances one link; fast advances two. Pointer equality compares node identity, not value.', codeTag: tag, nodes: listNodes(values, slow, fast, true), edges: listEdges(next, active), auxiliary: { label: 'Pointers · zero-based node indices', values: [pointerName('slow · one step', slow, values), pointerName(tag === 'entry' || tag === 'reset' || tag === 'found' ? 'fast · one step' : 'fast · two steps', fast, values)] }, metrics: { 'Detection rounds': rounds, 'Entry steps': entrySteps }, output: complete ? found ? ['Cycle', slow!] : ['No cycle'] : [], complete, ...(complete ? { result: found ? `Cycle detected. Entry: index ${slow} (value ${values[slow!]}).` : 'No cycle detected.' } : {}) });
    emit('Start both pointers at the head', 'init');
    while (fast !== null && next[fast] !== null) {
      const oldSlow: number = slow!, oldFast: number = fast, middle: number = next[oldFast]!;
      slow = next[oldSlow]; fast = next[middle]; rounds++;
      const active: [number, number][] = [[oldFast, middle]];
      if (slow !== null) active.push([oldSlow, slow]); if (fast !== null) active.push([middle, fast]);
      emit('Advance slow once and fast twice', 'move', active);
      if (slow === fast) { found = true; emit(`Pointers meet at node ${slow}`, 'meet'); break; }
    }
    if (!found) { emit('The list has no cycle', 'none', [], true); return frames; }
    slow = 0; emit('Reset slow to the head', 'reset');
    while (slow !== fast) {
      const oldSlow: number = slow!, oldFast: number = fast!; slow = next[oldSlow]; fast = next[oldFast]; entrySteps++;
      emit('Advance both pointers once', 'entry', [[oldSlow, slow!], [oldFast, fast!]]);
    }
    emit('Cycle entry found', 'found', [], true); return frames;
  } };

export const structureAlgorithms: Algorithm[] = [prefixSum, containerAlgorithm(false), containerAlgorithm(true), reverseList, floyd];
