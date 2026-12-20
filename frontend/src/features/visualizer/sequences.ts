import { integer, numbers, snapshot, type Algorithm, type CodeLine, type TraceFrame, type VisualItem } from './types';

// Tags are authoring metadata; the displayed snippets contain only executable code.
const lines = (source: string): CodeLine[] => source.trim().split('\n').map(line => {
  const [text, tag] = line.split(' §');
  return tag ? { text, tag } : { text };
});
const code = (python: string, java: string, cpp: string): Algorithm['code'] => ({ python: lines(python), java: lines(java), cpp: lines(cpp) });
const arrayInput: Algorithm['inputs'] = [{ id: 'array', label: 'Numbers', defaultValue: '38, 12, 27, 8, 45, 19', kind: 'numbers', hint: '1–12 whole numbers, from −99 to 99' }];
const sortedInput: Algorithm['inputs'] = [{ ...arrayInput[0], defaultValue: '2, 5, 9, 13, 18, 24, 31', hint: '1–12 numbers in ascending order, from −99 to 99' }];
const targetInput = { id: 'target', label: 'Target', defaultValue: '18', kind: 'number' as const, min: -198, max: 198 };
const itemsFrom = (values: Record<string, string>): VisualItem[] => numbers(values.array).map((value, i) => ({ id: `item-${i}`, value }));
function sortedItems(values: Record<string, string>): VisualItem[] {
  const items = itemsFrom(values);
  if (items.some((item, i) => i > 0 && item.value < items[i - 1].value)) throw new Error('Enter numbers in ascending order for this algorithm.');
  return items;
}
function recorder(items: VisualItem[]) {
  const frames: TraceFrame[] = [];
  const add = (title: string, description: string, codeTag: string, extra: Partial<TraceFrame> = {}) => frames.push(snapshot({ title, description, codeTag, items, ...extra }));
  return { frames, add };
}
const marked = (items: VisualItem[], active: number[] = [], done: number[] = []): VisualItem[] => items.map((item, index) => ({ ...item, tone: active.includes(index) ? 'compare' : done.includes(index) ? 'done' : 'idle' }));
const swap = (items: VisualItem[], a: number, b: number) => { [items[a], items[b]] = [items[b], items[a]]; };
function finishSort(items: VisualItem[], add: ReturnType<typeof recorder>['add'], comparisons: number, swaps?: number) {
  add('Sorted', 'Every value is now in ascending order.', 'finish', { items: marked(items, [], items.map((_, i) => i)), output: items.map(x => x.value), complete: true, result: items.map(x => x.value).join(', '), metrics: swaps === undefined ? { Comparisons: comparisons } : { Comparisons: comparisons, Swaps: swaps } });
}

const bubble: Algorithm = {
  id: 'bubble-sort', title: 'Bubble Sort', category: 'Sorting', view: 'bars',
  description: 'Compare neighbors and move the largest remaining value to the end.', complexity: { time: 'O(n²)', space: 'O(1)' }, inputs: arrayInput,
  code: code(`def bubble_sort(a):
    n = len(a) §start
    for end in range(n - 1, 0, -1):
        changed = False
        for j in range(end):
            if a[j] > a[j + 1]: §compare
                a[j], a[j + 1] = a[j + 1], a[j] §swap
                changed = True
        if not changed: §pass
            break
    return a §finish`,
  `static int[] bubbleSort(int[] a) {
    int n = a.length; §start
    for (int end = n - 1; end > 0; end--) {
        boolean changed = false;
        for (int j = 0; j < end; j++) {
            if (a[j] > a[j + 1]) { §compare
                int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; §swap
                changed = true;
            }
        }
        if (!changed) break; §pass
    }
    return a; §finish
}`,
  `#include <vector>
#include <utility>
std::vector<int>& bubbleSort(std::vector<int>& a) {
    int n = static_cast<int>(a.size()); §start
    for (int end = n - 1; end > 0; --end) {
        bool changed = false;
        for (int j = 0; j < end; ++j) {
            if (a[j] > a[j + 1]) { §compare
                std::swap(a[j], a[j + 1]); §swap
                changed = true;
            }
        }
        if (!changed) break; §pass
    }
    return a; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), { frames, add } = recorder(items);
    let comparisons = 0, swaps = 0;
    add('Begin Bubble Sort', 'Scan adjacent pairs from left to right.', 'start');
    for (let end = items.length - 1; end > 0; end--) {
      let changed = false;
      for (let j = 0; j < end; j++) {
        comparisons++;
        add('Compare neighbors', `Compare ${items[j].value} with ${items[j + 1].value}.`, 'compare', { items: marked(items, [j, j + 1]), pointers: [{ index: j, label: 'j' }, { index: end, label: 'end' }], metrics: { Comparisons: comparisons, Swaps: swaps } });
        if (items[j].value > items[j + 1].value) {
          swap(items, j, j + 1); swaps++; changed = true;
          add('Swap neighbors', 'The larger value moves one position to the right.', 'swap', { items: marked(items, [j, j + 1]), metrics: { Comparisons: comparisons, Swaps: swaps } });
        }
      }
      add('Pass complete', changed ? `Position ${end} is settled; scan the shorter prefix next.` : 'No swaps occurred, so the remaining prefix is already sorted.', 'pass', { items: marked(items, [], Array.from({ length: items.length - end }, (_, i) => end + i)) });
      if (!changed) break;
    }
    finishSort(items, add, comparisons, swaps); return frames;
  },
};

const selection: Algorithm = {
  id: 'selection-sort', title: 'Selection Sort', category: 'Sorting', view: 'bars', description: 'Find the smallest remaining value and place it next in the sorted prefix.', complexity: { time: 'O(n²)', space: 'O(1)' }, inputs: arrayInput,
  code: code(`def selection_sort(a):
    n = len(a) §start
    for i in range(n - 1):
        smallest = i §select
        for j in range(i + 1, n):
            if a[j] < a[smallest]: §compare
                smallest = j §minimum
        if smallest != i:
            a[i], a[smallest] = a[smallest], a[i] §swap
    return a §finish`,
  `static int[] selectionSort(int[] a) {
    int n = a.length; §start
    for (int i = 0; i < n - 1; i++) {
        int smallest = i; §select
        for (int j = i + 1; j < n; j++) {
            if (a[j] < a[smallest]) { §compare
                smallest = j; §minimum
            }
        }
        if (smallest != i) {
            int t = a[i]; a[i] = a[smallest]; a[smallest] = t; §swap
        }
    }
    return a; §finish
}`,
  `#include <vector>
#include <utility>
std::vector<int>& selectionSort(std::vector<int>& a) {
    int n = static_cast<int>(a.size()); §start
    for (int i = 0; i < n - 1; ++i) {
        int smallest = i; §select
        for (int j = i + 1; j < n; ++j) {
            if (a[j] < a[smallest]) { §compare
                smallest = j; §minimum
            }
        }
        if (smallest != i) std::swap(a[i], a[smallest]); §swap
    }
    return a; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), { frames, add } = recorder(items);
    let comparisons = 0, swaps = 0;
    add('Begin Selection Sort', 'Build the sorted prefix one minimum at a time.', 'start');
    for (let i = 0; i < items.length - 1; i++) {
      let smallest = i;
      add('Choose candidate', `${items[i].value} is the first candidate for position ${i}.`, 'select', { pointers: [{ index: i, label: 'i / minimum' }] });
      for (let j = i + 1; j < items.length; j++) {
        comparisons++;
        add('Compare candidate', `Is ${items[j].value} smaller than ${items[smallest].value}?`, 'compare', { items: marked(items, [smallest, j]), metrics: { Comparisons: comparisons, Swaps: swaps } });
        if (items[j].value < items[smallest].value) {
          smallest = j;
          add('New minimum', `${items[j].value} becomes the minimum in the remaining suffix.`, 'minimum', { pointers: [{ index: i, label: 'destination' }, { index: smallest, label: 'minimum' }] });
        }
      }
      if (smallest !== i) {
        swap(items, i, smallest); swaps++;
        add('Place minimum', `Move the minimum into position ${i}.`, 'swap', { items: marked(items, [i, smallest]), metrics: { Comparisons: comparisons, Swaps: swaps } });
      }
    }
    finishSort(items, add, comparisons, swaps); return frames;
  },
};

const insertion: Algorithm = {
  id: 'insertion-sort', title: 'Insertion Sort', category: 'Sorting', view: 'bars', description: 'Insert each value into the sorted prefix by swapping it left past larger values.', complexity: { time: 'O(n²)', space: 'O(1)' }, inputs: arrayInput,
  code: code(`def insertion_sort(a):
    n = len(a) §start
    for i in range(1, n):
        j = i §select
        while j > 0:
            if a[j - 1] <= a[j]: §compare
                break
            a[j - 1], a[j] = a[j], a[j - 1] §swap
            j -= 1
    return a §finish`,
  `static int[] insertionSort(int[] a) {
    int n = a.length; §start
    for (int i = 1; i < n; i++) {
        int j = i; §select
        while (j > 0) {
            if (a[j - 1] <= a[j]) break; §compare
            int t = a[j - 1]; a[j - 1] = a[j]; a[j] = t; §swap
            j--;
        }
    }
    return a; §finish
}`,
  `#include <vector>
#include <utility>
std::vector<int>& insertionSort(std::vector<int>& a) {
    int n = static_cast<int>(a.size()); §start
    for (int i = 1; i < n; ++i) {
        int j = i; §select
        while (j > 0) {
            if (a[j - 1] <= a[j]) break; §compare
            std::swap(a[j - 1], a[j]); §swap
            --j;
        }
    }
    return a; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), { frames, add } = recorder(items);
    let comparisons = 0, swaps = 0;
    add('Begin Insertion Sort', 'The first value forms a sorted prefix of length one.', 'start');
    for (let i = 1; i < items.length; i++) {
      let j = i;
      add('Insert next value', `Find the place for ${items[i].value} in the sorted prefix.`, 'select', { pointers: [{ index: i, label: 'next' }] });
      while (j > 0) {
        comparisons++;
        add('Compare with predecessor', `Compare ${items[j - 1].value} with ${items[j].value}.`, 'compare', { items: marked(items, [j - 1, j]), metrics: { Comparisons: comparisons, Swaps: swaps } });
        if (items[j - 1].value <= items[j].value) break;
        swap(items, j - 1, j); swaps++;
        add('Move left', 'Swap the inserted value left past its larger predecessor.', 'swap', { items: marked(items, [j - 1, j]), metrics: { Comparisons: comparisons, Swaps: swaps } });
        j--;
      }
    }
    finishSort(items, add, comparisons, swaps); return frames;
  },
};

const merge: Algorithm = {
  id: 'merge-sort', title: 'Merge Sort', category: 'Sorting', view: 'bars', description: 'Divide into halves, merge their smallest values into a buffer, then copy the merged range back.', complexity: { time: 'O(n log n)', space: 'O(n)' }, inputs: arrayInput,
  code: code(`def merge_sort(a):
    def sort(lo, hi):
        if hi - lo <= 1:
            return
        mid = (lo + hi) // 2 §split
        sort(lo, mid)
        sort(mid, hi)
        i, j, merged = lo, mid, []
        while i < mid and j < hi:
            take_left = a[i] <= a[j] §compare
            if take_left:
                chosen = a[i]; i += 1
            else:
                chosen = a[j]; j += 1
            merged.append(chosen) §take
        merged.extend(a[i:mid] + a[j:hi]) §drain
        a[lo:hi] = merged §merge
    sort(0, len(a)) §start
    return a §finish`,
  `static int[] mergeSort(int[] a) {
    sortRange(a, new int[a.length], 0, a.length); §start
    return a; §finish
}
static void sortRange(int[] a, int[] temp, int lo, int hi) {
    if (hi - lo <= 1) return;
    int mid = (lo + hi) / 2; §split
    sortRange(a, temp, lo, mid);
    sortRange(a, temp, mid, hi);
    int i = lo, j = mid, k = lo;
    while (i < mid && j < hi) {
        int chosen;
        if (a[i] <= a[j]) { §compare
            chosen = a[i++];
        } else {
            chosen = a[j++];
        }
        temp[k++] = chosen; §take
    }
    while (i < mid) temp[k++] = a[i++]; §drain
    while (j < hi) temp[k++] = a[j++]; §drain
    System.arraycopy(temp, lo, a, lo, hi - lo); §merge
}`,
  `#include <vector>
#include <functional>
#include <algorithm>
std::vector<int>& mergeSort(std::vector<int>& a) {
    std::vector<int> temp(a.size());
    std::function<void(int, int)> sort = [&](int lo, int hi) {
        if (hi - lo <= 1) return;
        int mid = (lo + hi) / 2; §split
        sort(lo, mid);
        sort(mid, hi);
        int i = lo, j = mid, k = lo;
        while (i < mid && j < hi) {
            int chosen;
            if (a[i] <= a[j]) { §compare
                chosen = a[i++];
            } else {
                chosen = a[j++];
            }
            temp[k++] = chosen; §take
        }
        while (i < mid) temp[k++] = a[i++]; §drain
        while (j < hi) temp[k++] = a[j++]; §drain
        std::copy(temp.begin() + lo, temp.begin() + hi, a.begin() + lo); §merge
    };
    sort(0, static_cast<int>(a.size())); §start
    return a; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), { frames, add } = recorder(items);
    let comparisons = 0;
    add('Begin Merge Sort', 'Recursively divide the array; merge each pair of sorted halves.', 'start');
    function sort(lo: number, hi: number) {
      if (hi - lo <= 1) return;
      const mid = Math.floor((lo + hi) / 2);
      add('Split range', `Divide indices ${lo}–${hi - 1} at ${mid}.`, 'split', { pointers: [{ index: lo, label: 'lo' }, { index: mid, label: 'mid' }, { index: hi - 1, label: 'hi − 1' }] });
      sort(lo, mid); sort(mid, hi);
      const left = items.slice(lo, mid), right = items.slice(mid, hi), merged: VisualItem[] = [];
      let i = 0, j = 0;
      while (i < left.length && j < right.length) {
        comparisons++;
        add('Compare half heads', `Choose the smaller of ${left[i].value} and ${right[j].value}; ties come from the left half.`, 'compare', { items: marked(items, [lo + i, mid + j]), auxiliary: { label: 'Merge buffer', values: merged.map(x => x.value) }, metrics: { Comparisons: comparisons } });
        const chosen = left[i].value <= right[j].value ? left[i++] : right[j++];
        merged.push(chosen);
        add('Append to buffer', `${chosen.value} is the next merged value. The array is copied back after the buffer is complete.`, 'take', { auxiliary: { label: 'Merge buffer', values: merged.map(x => x.value) }, metrics: { Comparisons: comparisons } });
      }
      merged.push(...left.slice(i), ...right.slice(j));
      add('Append remaining half', 'One half is exhausted; append the other half without further comparisons.', 'drain', { auxiliary: { label: 'Merge buffer', values: merged.map(x => x.value) } });
      items.splice(lo, hi - lo, ...merged);
      add('Copy merged range', `Indices ${lo}–${hi - 1} now form a sorted range.`, 'merge', { items: marked(items, Array.from({ length: hi - lo }, (_, k) => lo + k)), auxiliary: { label: 'Merged range', values: merged.map(x => x.value) }, metrics: { Comparisons: comparisons } });
    }
    sort(0, items.length); finishSort(items, add, comparisons); return frames;
  },
};

const quick: Algorithm = {
  id: 'quick-sort', title: 'Quick Sort', category: 'Sorting', view: 'bars', description: 'Partition around the last value, then recursively sort either side of the pivot.', complexity: { time: 'O(n log n) average; O(n²) worst', space: 'O(log n) average; O(n) worst' }, inputs: arrayInput,
  code: code(`def quick_sort(a):
    def sort(lo, hi):
        if lo >= hi:
            return
        pivot, i = a[hi], lo §choose
        for j in range(lo, hi):
            if a[j] <= pivot: §compare
                if i != j:
                    a[i], a[j] = a[j], a[i] §swap
                i += 1
        if i != hi: §pivot
            a[i], a[hi] = a[hi], a[i]
        sort(lo, i - 1)
        sort(i + 1, hi)
    sort(0, len(a) - 1) §start
    return a §finish`,
  `static int[] quickSort(int[] a) {
    quickRange(a, 0, a.length - 1); §start
    return a; §finish
}
static void quickRange(int[] a, int lo, int hi) {
    if (lo >= hi) return;
    int pivot = a[hi], i = lo; §choose
    for (int j = lo; j < hi; j++) {
        if (a[j] <= pivot) { §compare
            if (i != j) {
                int t = a[i]; a[i] = a[j]; a[j] = t; §swap
            }
            i++;
        }
    }
    if (i != hi) { §pivot
        int t = a[i]; a[i] = a[hi]; a[hi] = t;
    }
    quickRange(a, lo, i - 1);
    quickRange(a, i + 1, hi);
}`,
  `#include <vector>
#include <functional>
#include <utility>
std::vector<int>& quickSort(std::vector<int>& a) {
    std::function<void(int, int)> sort = [&](int lo, int hi) {
        if (lo >= hi) return;
        int pivot = a[hi], i = lo; §choose
        for (int j = lo; j < hi; ++j) {
            if (a[j] <= pivot) { §compare
                if (i != j) std::swap(a[i], a[j]); §swap
                ++i;
            }
        }
        if (i != hi) std::swap(a[i], a[hi]); §pivot
        sort(lo, i - 1);
        sort(i + 1, hi);
    };
    sort(0, static_cast<int>(a.size()) - 1); §start
    return a; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), { frames, add } = recorder(items);
    let comparisons = 0, swaps = 0;
    const settled: number[] = [];
    add('Begin Quick Sort', 'Use the last value of each range as its pivot.', 'start');
    function sort(lo: number, hi: number) {
      if (lo >= hi) { if (lo === hi) settled.push(lo); return; }
      const pivot = items[hi].value; let i = lo;
      add('Choose pivot', `Partition indices ${lo}–${hi} around ${pivot}.`, 'choose', { items: marked(items, [hi], settled), pointers: [{ index: hi, label: 'pivot' }, { index: i, label: 'boundary' }] });
      for (let j = lo; j < hi; j++) {
        comparisons++;
        add('Compare with pivot', `Is ${items[j].value} at most ${pivot}?`, 'compare', { items: marked(items, [j, hi], settled), pointers: [{ index: i, label: 'boundary' }, { index: j, label: 'scan' }, { index: hi, label: 'pivot' }], metrics: { Comparisons: comparisons, Swaps: swaps } });
        if (items[j].value <= pivot) {
          if (i !== j) { swap(items, i, j); swaps++; add('Grow smaller partition', 'Move this value to the next position in the smaller-or-equal partition.', 'swap', { items: marked(items, [i, j], settled), metrics: { Comparisons: comparisons, Swaps: swaps } }); }
          i++;
        }
      }
      if (i !== hi) { swap(items, i, hi); swaps++; }
      settled.push(i);
      add('Settle pivot', `${pivot} is now at its final index ${i}. Recursively partition both sides.`, 'pivot', { items: marked(items, [], settled), pointers: [{ index: i, label: 'settled pivot' }], metrics: { Comparisons: comparisons, Swaps: swaps } });
      sort(lo, i - 1); sort(i + 1, hi);
    }
    sort(0, items.length - 1); finishSort(items, add, comparisons, swaps); return frames;
  },
};

const linear: Algorithm = {
  id: 'linear-search', title: 'Linear Search', category: 'Searching', view: 'array', description: 'Inspect one value at a time and return the first matching index.', complexity: { time: 'O(n)', space: 'O(1)' }, inputs: [...arrayInput, targetInput],
  code: code(`def linear_search(a, target):
    n = len(a) §start
    for i in range(n):
        if a[i] == target: §compare
            return i §found
    return -1 §missing`,
  `static int linearSearch(int[] a, int target) {
    int n = a.length; §start
    for (int i = 0; i < n; i++) {
        if (a[i] == target) { §compare
            return i; §found
        }
    }
    return -1; §missing
}`,
  `#include <vector>
int linearSearch(const std::vector<int>& a, int target) {
    int n = static_cast<int>(a.size()); §start
    for (int i = 0; i < n; ++i) {
        if (a[i] == target) { §compare
            return i; §found
        }
    }
    return -1; §missing
}`),
  generate(values) {
    const items = itemsFrom(values), target = integer(values.target, -198, 198, 'Target'), { frames, add } = recorder(items);
    add('Begin Linear Search', `Find the first occurrence of ${target}. Indices start at zero.`, 'start');
    for (let i = 0; i < items.length; i++) {
      add('Inspect value', `Compare ${items[i].value} at index ${i} with target ${target}.`, 'compare', { items: marked(items, [i]), pointers: [{ index: i, label: 'i' }], metrics: { Probes: i + 1 } });
      if (items[i].value === target) {
        add('Target found', `${target} first occurs at index ${i}.`, 'found', { items: marked(items, [], [i]), output: [i], metrics: { Probes: i + 1 }, complete: true, result: `Found at index ${i}` }); return frames;
      }
    }
    add('Target absent', `All ${items.length} values were checked without a match. Return −1.`, 'missing', { output: [-1], metrics: { Probes: items.length }, complete: true, result: 'Not found (−1)' }); return frames;
  },
};

const binary: Algorithm = {
  id: 'binary-search', title: 'Binary Search', category: 'Searching', view: 'array', description: 'Search an ascending array by repeatedly discarding the half that cannot contain the target.', complexity: { time: 'O(log n)', space: 'O(1)' }, inputs: [...sortedInput, targetInput],
  code: code(`def binary_search(a, target):
    lo, hi = 0, len(a) - 1 §start
    while lo <= hi:
        mid = lo + (hi - lo) // 2
        if a[mid] == target: §compare
            return mid §found
        if a[mid] < target:
            lo = mid + 1 §right
        else:
            hi = mid - 1 §left
    return -1 §missing`,
  `static int binarySearch(int[] a, int target) {
    int lo = 0, hi = a.length - 1; §start
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] == target) { §compare
            return mid; §found
        }
        if (a[mid] < target) {
            lo = mid + 1; §right
        } else {
            hi = mid - 1; §left
        }
    }
    return -1; §missing
}`,
  `#include <vector>
int binarySearch(const std::vector<int>& a, int target) {
    int lo = 0, hi = static_cast<int>(a.size()) - 1; §start
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] == target) { §compare
            return mid; §found
        }
        if (a[mid] < target) {
            lo = mid + 1; §right
        } else {
            hi = mid - 1; §left
        }
    }
    return -1; §missing
}`),
  generate(values) {
    const items = sortedItems(values), target = integer(values.target, -198, 198, 'Target'), { frames, add } = recorder(items);
    let lo = 0, hi = items.length - 1, probes = 0;
    const rangeItems = (mid = -1): VisualItem[] => items.map((item, i) => ({ ...item, tone: i === mid ? 'compare' : i < lo || i > hi ? 'muted' : 'idle' }));
    const bounds = () => lo <= hi ? [{ index: lo, label: 'lo' }, { index: hi, label: 'hi' }] : [];
    add('Begin Binary Search', `Search for ${target} in the sorted array. Any matching index may be returned when values repeat.`, 'start', { pointers: bounds() });
    while (lo <= hi) {
      const mid = lo + Math.floor((hi - lo) / 2); probes++;
      add('Probe midpoint', `Index ${mid} contains ${items[mid].value}; compare it with ${target}.`, 'compare', { items: rangeItems(mid), pointers: [...bounds(), { index: mid, label: 'mid' }], metrics: { Probes: probes } });
      if (items[mid].value === target) { add('Target found', `Return matching index ${mid}.`, 'found', { items: marked(items, [], [mid]), output: [mid], metrics: { Probes: probes }, result: `Found at index ${mid}`, complete: true }); return frames; }
      if (items[mid].value < target) { lo = mid + 1; add('Keep the right half', `All values through index ${mid} are too small. The remaining interval is [${lo}, ${hi}].`, 'right', { items: rangeItems(), pointers: bounds(), metrics: { Probes: probes } }); }
      else { hi = mid - 1; add('Keep the left half', `All values from index ${mid} onward are too large. The remaining interval is [${lo}, ${hi}].`, 'left', { items: rangeItems(), pointers: bounds(), metrics: { Probes: probes } }); }
    }
    add('Target absent', 'The search interval is empty. Return −1.', 'missing', { items: rangeItems(), output: [-1], metrics: { Probes: probes }, complete: true, result: 'Not found (−1)' }); return frames;
  },
};

const twoPointers: Algorithm = {
  id: 'two-pointers', title: 'Two Pointers: Pair Sum', category: 'Array patterns', view: 'array', description: 'On an ascending array, move two endpoints toward one another to find a target sum.', complexity: { time: 'O(n)', space: 'O(1)' }, inputs: [...sortedInput, { ...targetInput, defaultValue: '31' }],
  code: code(`def pair_sum(a, target):
    left, right = 0, len(a) - 1 §start
    while left < right:
        total = a[left] + a[right] §compare
        if total == target:
            return [left, right] §found
        if total < target:
            left += 1 §left
        else:
            right -= 1 §right
    return [] §missing`,
  `static int[] pairSum(int[] a, int target) {
    int left = 0, right = a.length - 1; §start
    while (left < right) {
        int total = a[left] + a[right]; §compare
        if (total == target) {
            return new int[] {left, right}; §found
        }
        if (total < target) {
            left++; §left
        } else {
            right--; §right
        }
    }
    return new int[0]; §missing
}`,
  `#include <vector>
std::vector<int> pairSum(const std::vector<int>& a, int target) {
    int left = 0, right = static_cast<int>(a.size()) - 1; §start
    while (left < right) {
        int total = a[left] + a[right]; §compare
        if (total == target) {
            return {left, right}; §found
        }
        if (total < target) {
            ++left; §left
        } else {
            --right; §right
        }
    }
    return {}; §missing
}`),
  generate(values) {
    const items = sortedItems(values), target = integer(values.target, -198, 198, 'Target'), { frames, add } = recorder(items);
    let left = 0, right = items.length - 1, checked = 0;
    const pointers = () => [{ index: left, label: 'left' }, { index: right, label: 'right' }];
    add('Begin Two Pointers', `Find two distinct indices whose values sum to ${target}.`, 'start', { pointers: pointers() });
    while (left < right) {
      const total = items[left].value + items[right].value; checked++;
      add('Check endpoint sum', `${items[left].value} + ${items[right].value} = ${total}; target is ${target}.`, 'compare', { items: marked(items, [left, right]), pointers: pointers(), auxiliary: { label: 'Sum / target', values: [total, target] }, metrics: { 'Pairs checked': checked } });
      if (total === target) { add('Pair found', `Indices ${left} and ${right} contain ${items[left].value} and ${items[right].value}.`, 'found', { items: marked(items, [], [left, right]), pointers: pointers(), output: [left, right], metrics: { 'Pairs checked': checked }, complete: true, result: `${items[left].value} + ${items[right].value} = ${target}` }); return frames; }
      if (total < target) { left++; add('Increase the sum', 'The sum was too small. Move the left pointer to a value at least as large.', 'left', { pointers: pointers(), items: marked(items, [left, right]) }); }
      else { right--; add('Decrease the sum', 'The sum was too large. Move the right pointer to a value at most as large.', 'right', { pointers: pointers(), items: marked(items, [left, right]) }); }
    }
    add('No pair exists', 'The pointers met without finding two distinct positions with the requested sum.', 'missing', { output: [], metrics: { 'Pairs checked': checked }, complete: true, result: 'No matching pair' }); return frames;
  },
};

const sliding: Algorithm = {
  id: 'sliding-window', title: 'Sliding Window: Maximum Sum', category: 'Array patterns', view: 'array', description: 'Find the maximum sum of a fixed-size contiguous window by subtracting the outgoing value and adding the incoming value.', complexity: { time: 'O(n)', space: 'O(1)' }, inputs: [...arrayInput, { id: 'size', label: 'Window size', defaultValue: '3', kind: 'number', min: 1, max: 12, hint: 'Between 1 and the array length' }],
  code: code(`def max_window_sum(a, size):
    total = 0 §start
    for i in range(size):
        total += a[i] §build
    best, best_start = total, 0 §best
    for end in range(size, len(a)):
        total += a[end] - a[end - size] §slide
        if total > best: §compare
            best, best_start = total, end - size + 1 §best
    return best §finish`,
  `static int maxWindowSum(int[] a, int size) {
    int total = 0; §start
    for (int i = 0; i < size; i++) {
        total += a[i]; §build
    }
    int best = total, bestStart = 0; §best
    for (int end = size; end < a.length; end++) {
        total += a[end] - a[end - size]; §slide
        if (total > best) { §compare
            best = total; bestStart = end - size + 1; §best
        }
    }
    return best; §finish
}`,
  `#include <vector>
int maxWindowSum(const std::vector<int>& a, int size) {
    int total = 0; §start
    for (int i = 0; i < size; ++i) {
        total += a[i]; §build
    }
    int best = total, bestStart = 0; §best
    for (int end = size; end < static_cast<int>(a.size()); ++end) {
        total += a[end] - a[end - size]; §slide
        if (total > best) { §compare
            best = total; bestStart = end - size + 1; §best
        }
    }
    return best; §finish
}`),
  generate(values) {
    const items = itemsFrom(values), size = integer(values.size, 1, items.length, 'Window size'), { frames, add } = recorder(items);
    let total = 0, best = 0, bestStart = 0, windows = 0;
    const windowIndices = (start: number) => Array.from({ length: size }, (_, i) => start + i);
    add('Begin Sliding Window', `Evaluate every contiguous window of exactly ${size} values.`, 'start');
    for (let i = 0; i < size; i++) {
      total += items[i].value;
      add('Build first window', `Add ${items[i].value}; the partial sum is ${total}.`, 'build', { items: marked(items, Array.from({ length: i + 1 }, (_, j) => j)), auxiliary: { label: 'Partial sum', values: [total] } });
    }
    best = total; windows++;
    add('Set first maximum', `The first window sums to ${best}. This also works when all values are negative.`, 'best', { items: marked(items, windowIndices(0)), auxiliary: { label: 'Window sum / best sum', values: [total, best] }, metrics: { 'Windows evaluated': windows } });
    for (let end = size; end < items.length; end++) {
      const start = end - size + 1;
      total += items[end].value - items[end - size].value; windows++;
      add('Slide one position', `Remove ${items[end - size].value} and add ${items[end].value}; the new sum is ${total}.`, 'slide', { items: marked(items, windowIndices(start)), pointers: [{ index: end - size, label: 'out' }, { index: end, label: 'in' }], auxiliary: { label: 'Window sum / best sum', values: [total, best] }, metrics: { 'Windows evaluated': windows } });
      add('Compare window sums', `Is ${total} greater than the best sum ${best}?`, 'compare', { items: marked(items, windowIndices(start)), auxiliary: { label: 'Window sum / best sum', values: [total, best] } });
      if (total > best) { best = total; bestStart = start; add('New maximum', `The window starting at index ${bestStart} becomes the best so far.`, 'best', { items: marked(items, windowIndices(start)), auxiliary: { label: 'Window sum / best sum', values: [total, best] } }); }
    }
    add('Maximum window found', `The earliest maximum window spans indices ${bestStart}–${bestStart + size - 1} and sums to ${best}.`, 'finish', { items: marked(items, [], windowIndices(bestStart)), pointers: [{ index: bestStart, label: 'best start' }, { index: bestStart + size - 1, label: 'best end' }], auxiliary: { label: 'Best window', values: items.slice(bestStart, bestStart + size).map(x => x.value) }, output: [best], metrics: { 'Windows evaluated': windows }, complete: true, result: `Maximum sum: ${best}` }); return frames;
  },
};

export const sequenceAlgorithms: Algorithm[] = [bubble, selection, insertion, merge, quick, linear, binary, twoPointers, sliding];
