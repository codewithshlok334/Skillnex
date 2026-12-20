import { integer, numbers, snapshot } from './types';
import type { Algorithm, CodeLine, Language, TraceFrame, VisualEdge, VisualNode } from './types';

type CodeBlock = [tag: string, python: string, java: string, cpp: string];
function code(...blocks: CodeBlock[]): Record<Language, CodeLine[]> {
  return Object.fromEntries((['python', 'java', 'cpp'] as const).map((language, i) => [language,
    blocks.flatMap(block => block[i + 1].split('\n').map(text => ({ text, tag: block[0] }))),
  ])) as Record<Language, CodeLine[]>;
}
function recorder() {
  const frames: TraceFrame[] = [];
  return { frames, add: (frame: TraceFrame) => {
    if (frames.length >= 3000) throw new Error('This trace exceeds 3,000 steps. Use a smaller input.');
    frames.push(snapshot(frame));
  } };
}
const numberInput = (id: string, label: string, value: number, min: number, max: number) => ({ id, label, defaultValue: String(value), kind: 'number' as const, min, max });
const listInput = (id: string, label: string, value: string, hint: string) => ({ id, label, defaultValue: value, kind: 'numbers' as const, hint });
const treeInput = listInput('values', 'Level-order values', '8, 4, 12, 2, 6, 10, 14', '1–15 integers; a complete binary tree, filled left to right.');
type Walk = 'inorder' | 'preorder' | 'postorder';
const walkOrders: Record<Walk, ('left' | 'visit' | 'right')[]> = { inorder: ['left', 'visit', 'right'], preorder: ['visit', 'left', 'right'], postorder: ['left', 'right', 'visit'] };
function treeCode(order: Walk) {
  const blocks: CodeBlock[] = [
    ['start', `def ${order}(node, out):`, `// Node has value, left and right fields.\nvoid ${order}(Node node, List<Integer> out) {`, `// Node has value, left and right fields.\nvoid ${order}(Node* node, vector<int>& out) {`],
    ['enter', '    if node is None:\n        return', '  if (node == null) return;', '  if (node == nullptr) return;'],
  ];
  walkOrders[order].forEach(op => blocks.push(op === 'visit'
    ? ['visit', '    out.append(node.value)', '  out.add(node.value);', '  out.push_back(node->value);']
    : [op, `    ${order}(node.${op}, out)`, `  ${order}(node.${op}, out);`, `  ${order}(node->${op}, out);`]));
  blocks.push(['done', '    return', '  return;\n}', '  return;\n}']);
  return code(...blocks);
}
function treeShape(values: number[], current: number | null, visited: Set<number>, path: number[]) {
  const nodes: VisualNode[] = values.map((value, i) => {
    const depth = Math.floor(Math.log2(i + 1));
    return { id: String(i), label: String(value), x: ((i - (2 ** depth - 1)) + .5) * 100 / 2 ** depth, y: 12 + depth * 24,
      tone: i === current ? 'active' : visited.has(i) ? 'done' : path.includes(i) ? 'compare' : 'idle' };
  });
  const edges: VisualEdge[] = values.slice(1).map((_, i) => ({ from: String(Math.floor(i / 2)), to: String(i + 1), active: path.includes(i + 1) }));
  return { nodes, edges };
}
function treeAlgorithm(order: Walk): Algorithm {
  return { id: `tree-${order}`, title: `${order[0].toUpperCase()}${order.slice(1)} traversal`, category: 'Trees',
    description: `${walkOrders[order].map(op => op === 'visit' ? 'node' : op).join(' → ')}. Values fill a complete binary tree in level order; they need not be sorted.`,
    complexity: { time: 'O(n)', space: 'O(h)' }, inputs: [treeInput], view: 'tree', code: treeCode(order),
    generate(inputs) {
      const values = numbers(inputs.values, { maxLength: 15 });
      const { frames, add } = recorder(), visited = new Set<number>(), path: number[] = [], output: number[] = [];
      const emit = (title: string, description: string, codeTag: string, current: number | null, complete = false) => add({ title, description, codeTag, ...treeShape(values, current, visited, path), output, auxiliary: { label: 'Call stack', values: path.map(i => values[i]) }, metrics: { Visited: visited.size }, complete, ...(complete ? { result: output.join(' → ') } : {}) });
      emit('Ready to traverse', 'The highlighted path follows the recursive call stack.', 'start', null);
      function walk(i: number) {
        if (i >= values.length) return;
        path.push(i); emit(`Enter ${values[i]}`, 'This node exists; follow the traversal order.', 'enter', i);
        for (const op of walkOrders[order]) {
          if (op === 'visit') { visited.add(i); output.push(values[i]); emit(`Visit ${values[i]}`, `Append the value at visit position ${output.length}.`, 'visit', i); }
          else {
            const child = 2 * i + (op === 'left' ? 1 : 2);
            if (child < values.length) { emit(`Follow the ${op} child`, `Call ${order} on node ${values[child]}.`, op, i); walk(child); }
          }
        }
        emit(`Return from ${values[i]}`, 'This subtree is complete.', 'done', i); path.pop();
      }
      walk(0); emit('Traversal complete', 'Every node was visited exactly once.', 'done', null, true); return frames;
    } };
}
const levelOrder: Algorithm = { id: 'tree-level-order', title: 'Level-order traversal', category: 'Trees', description: 'Visit a complete binary tree one level at a time using a queue.', complexity: { time: 'O(n)', space: 'O(n)' }, inputs: [treeInput], view: 'tree',
  code: code(
    ['init', 'from collections import deque\ndef level_order(root):\n    out, queue = [], deque([root] if root else [])', 'List<Integer> levelOrder(Node root) {\n  List<Integer> out = new ArrayList<>();\n  Queue<Node> queue = new ArrayDeque<>();\n  if (root != null) queue.add(root);', 'vector<int> levelOrder(Node* root) {\n  vector<int> out; queue<Node*> q;\n  if (root) q.push(root);'],
    ['pop', '    while queue:\n        node = queue.popleft()', '  while (!queue.isEmpty()) {\n    Node node = queue.remove();', '  while (!q.empty()) {\n    Node* node = q.front(); q.pop();'],
    ['visit', '        out.append(node.value)', '    out.add(node.value);', '    out.push_back(node->value);'],
    ['enqueue', '        for child in (node.left, node.right):\n            if child: queue.append(child)', '    if (node.left != null) queue.add(node.left);\n    if (node.right != null) queue.add(node.right);\n  }', '    if (node->left) q.push(node->left);\n    if (node->right) q.push(node->right);\n  }'],
    ['done', '    return out', '  return out;\n}', '  return out;\n}']),
  generate(inputs) {
    const values = numbers(inputs.values, { maxLength: 15 }), queue = [0], output: number[] = [], visited = new Set<number>();
    const { frames, add } = recorder();
    const emit = (title: string, codeTag: string, current: number | null, complete = false) => add({ title, description: complete ? 'All levels are complete.' : 'Remove from the front; add children at the back.', codeTag, ...treeShape(values, current, visited, []), auxiliary: { label: 'Queue · front first', values: queue.map(i => values[i]) }, output, metrics: { Visited: visited.size }, complete, ...(complete ? { result: output.join(' → ') } : {}) });
    emit('Queue the root', 'init', null);
    while (queue.length) {
      const i = queue.shift()!; emit(`Remove ${values[i]} from the queue`, 'pop', i);
      output.push(values[i]); visited.add(i); emit(`Visit ${values[i]}`, 'visit', i);
      for (const child of [2 * i + 1, 2 * i + 2]) if (child < values.length) { queue.push(child); emit(`Queue child ${values[child]}`, 'enqueue', i); }
    }
    emit('Level-order traversal complete', 'done', null, true); return frames;
  } };

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const sourceInput = { id: 'source', label: 'Start node', defaultValue: 'A', kind: 'select' as const, options: LABELS.map(value => ({ value, label: value })) };
function source(values: Record<string, string>) { const index = LABELS.indexOf(values.source); if (index < 0) throw new Error('Choose a start node from A to F.'); return index; }
const GRAPH_POS = [[15, 20], [48, 12], [18, 72], [80, 24], [78, 75], [48, 90]];
type GraphLink = [number, number, number?];
const UNDIRECTED: GraphLink[] = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [4, 5]];
const WEIGHTED: GraphLink[] = [[0, 1, 4], [0, 2, 1], [2, 1, 2], [1, 3, 1], [2, 3, 5], [3, 4, 3], [2, 5, 8], [4, 5, 1]];
const DAG: GraphLink[] = [[0, 2], [0, 3], [1, 3], [2, 4], [3, 4], [4, 5]];
function graphShape(links: GraphLink[], directed: boolean, current: number | null, done: Set<number>, frontier: number[] = [], activeEdge?: [number, number]) {
  return { nodes: LABELS.map((label, i): VisualNode => ({ id: label, label, x: GRAPH_POS[i][0], y: GRAPH_POS[i][1], tone: i === current ? 'active' : done.has(i) ? 'done' : frontier.includes(i) ? 'compare' : 'idle' })),
    edges: links.map(([a, b, weight]): VisualEdge => ({ from: LABELS[a], to: LABELS[b], directed, ...(weight === undefined ? {} : { label: String(weight) }), active: Boolean(activeEdge && (activeEdge[0] === a && activeEdge[1] === b || !directed && activeEdge[0] === b && activeEdge[1] === a)) })) };
}
function neighbors(u: number, links = UNDIRECTED, directed = false) { return links.flatMap(([a, b]) => a === u ? [b] : !directed && b === u ? [a] : []).sort((a, b) => a - b); }
const bfsCode = code(
  ['init', 'from collections import deque\ndef bfs(adj, source):\n    seen, queue, out = {source}, deque([source]), []', 'List<Integer> bfs(List<List<Integer>> adj, int source) {\n  boolean[] seen = new boolean[adj.size()];\n  Queue<Integer> q = new ArrayDeque<>();\n  List<Integer> out = new ArrayList<>();\n  seen[source] = true; q.add(source);', 'vector<int> bfs(const vector<vector<int>>& adj, int source) {\n  vector<bool> seen(adj.size()); queue<int> q; vector<int> out;\n  seen[source] = true; q.push(source);'],
  ['visit', '    while queue:\n        u = queue.popleft()\n        out.append(u)', '  while (!q.isEmpty()) {\n    int u = q.remove(); out.add(u);', '  while (!q.empty()) {\n    int u = q.front(); q.pop(); out.push_back(u);'],
  ['discover', '        for v in adj[u]:\n            if v not in seen:\n                seen.add(v)\n                queue.append(v)', '    for (int v : adj.get(u)) if (!seen[v]) {\n      seen[v] = true; q.add(v);\n    }\n  }', '    for (int v : adj[u]) if (!seen[v]) {\n      seen[v] = true; q.push(v);\n    }\n  }'],
  ['done', '    return out', '  return out;\n}', '  return out;\n}']);
const dfsCode = code(
  ['init', 'def dfs(adj, source):\n    seen, out = set(), []\n    def walk(u):', 'void walk(List<List<Integer>> adj, int u, boolean[] seen, List<Integer> out) {', 'void walk(const vector<vector<int>>& adj, int u, vector<bool>& seen, vector<int>& out) {'],
  ['visit', '        seen.add(u)\n        out.append(u)', '  seen[u] = true; out.add(u);', '  seen[u] = true; out.push_back(u);'],
  ['discover', '        for v in adj[u]:\n            if v not in seen: walk(v)', '  for (int v : adj.get(u)) if (!seen[v]) walk(adj, v, seen, out);', '  for (int v : adj[u]) if (!seen[v]) walk(adj, v, seen, out);'],
  ['return', '        return', '  return;\n}', '  return;\n}'],
  ['done', '    walk(source)\n    return out', 'List<Integer> dfs(List<List<Integer>> adj, int source) {\n  List<Integer> out = new ArrayList<>();\n  walk(adj, source, new boolean[adj.size()], out);\n  return out;\n}', 'vector<int> dfs(const vector<vector<int>>& adj, int source) {\n  vector<bool> seen(adj.size()); vector<int> out;\n  walk(adj, source, seen, out); return out;\n}']);
function graphTraversal(dfs: boolean): Algorithm {
  return { id: dfs ? 'graph-dfs' : 'graph-bfs', title: dfs ? 'Depth-first search' : 'Breadth-first search', category: 'Graphs', description: `Fixed undirected graph. ${dfs ? 'Follow each branch before returning' : 'Visit neighbors in queue order'}; ties use alphabetical order.`, complexity: { time: 'O(V + E)', space: 'O(V)' }, inputs: [sourceInput], view: 'graph', code: dfs ? dfsCode : bfsCode,
    generate(inputs) {
      const start = source(inputs), visited = new Set<number>(), seen = new Set<number>(), frontier: number[] = [], output: string[] = [];
      const { frames, add } = recorder();
      const emit = (title: string, codeTag: string, current: number | null, edge?: [number, number], complete = false) => add({ title, description: dfs ? 'The call stack records the current branch.' : 'Mark nodes when queued so each enters the queue once.', codeTag, ...graphShape(UNDIRECTED, false, current, visited, frontier, edge), auxiliary: { label: dfs ? 'Call stack' : 'Queue · front first', values: frontier.map(i => LABELS[i]) }, output, metrics: { Visited: visited.size }, complete, ...(complete ? { result: output.join(' → ') } : {}) });
      if (dfs) {
        emit(`Start at ${LABELS[start]}`, 'init', null);
        function walk(u: number) {
          seen.add(u); visited.add(u); frontier.push(u); output.push(LABELS[u]); emit(`Visit ${LABELS[u]}`, 'visit', u);
          for (const v of neighbors(u)) if (!seen.has(v)) { emit(`Follow ${LABELS[u]} → ${LABELS[v]}`, 'discover', u, [u, v]); walk(v); }
          emit(`Return from ${LABELS[u]}`, 'return', u); frontier.pop();
        }
        walk(start);
      } else {
        seen.add(start); frontier.push(start); emit(`Queue ${LABELS[start]}`, 'init', null);
        while (frontier.length) {
          const u = frontier.shift()!; visited.add(u); output.push(LABELS[u]); emit(`Visit ${LABELS[u]}`, 'visit', u);
          for (const v of neighbors(u)) if (!seen.has(v)) { seen.add(v); frontier.push(v); emit(`Discover ${LABELS[v]}`, 'discover', u, [u, v]); }
        }
      }
      emit('Traversal complete', 'done', null, undefined, true); return frames;
    } };
}
const dijkstra: Algorithm = { id: 'graph-dijkstra', title: 'Dijkstra shortest paths', category: 'Graphs', description: 'Fixed directed graph with nonnegative edge weights. Settle the nearest unsettled node; unreachable distances stay ∞.', complexity: { time: 'O(V² + E)', space: 'O(V)' }, inputs: [sourceInput], view: 'graph',
  code: code(
    ['init', 'def dijkstra(w, source):\n    # w[u][v] = -1 means no edge\n    n = len(w)\n    dist, used = [float("inf")] * n, [False] * n\n    dist[source] = 0', 'long[] dijkstra(int[][] w, int source) {\n  int n = w.length; long INF = Long.MAX_VALUE / 4;\n  long[] dist = new long[n]; Arrays.fill(dist, INF);\n  boolean[] used = new boolean[n]; dist[source] = 0;', 'vector<long long> dijkstra(const vector<vector<int>>& w, int source) {\n  int n = w.size(); const long long INF = LLONG_MAX / 4;\n  vector<long long> dist(n, INF); vector<bool> used(n);\n  dist[source] = 0;'],
    ['settle', '    for _ in range(n):\n        u = min((v for v in range(n) if not used[v]),\n                key=lambda v: dist[v], default=-1)\n        if u == -1 or dist[u] == float("inf"): break\n        used[u] = True', '  for (int k = 0; k < n; k++) {\n    int u = -1;\n    for (int v = 0; v < n; v++)\n      if (!used[v] && (u < 0 || dist[v] < dist[u])) u = v;\n    if (u < 0 || dist[u] == INF) break;\n    used[u] = true;', '  for (int k = 0; k < n; ++k) {\n    int u = -1;\n    for (int v = 0; v < n; ++v)\n      if (!used[v] && (u < 0 || dist[v] < dist[u])) u = v;\n    if (u < 0 || dist[u] == INF) break;\n    used[u] = true;'],
    ['relax', '        for v in range(n):\n            if w[u][v] >= 0 and not used[v]:\n                dist[v] = min(dist[v], dist[u] + w[u][v])', '    for (int v = 0; v < n; v++) if (w[u][v] >= 0 && !used[v])\n      dist[v] = Math.min(dist[v], dist[u] + w[u][v]);\n  }', '    for (int v = 0; v < n; ++v) if (w[u][v] >= 0 && !used[v])\n      dist[v] = min(dist[v], dist[u] + w[u][v]);\n  }'],
    ['done', '    return dist', '  return dist;\n}', '  return dist;\n}']),
  generate(inputs) {
    const start = source(inputs), dist = LABELS.map(() => Infinity), done = new Set<number>(); dist[start] = 0;
    const { frames, add } = recorder(); let updates = 0;
    const emit = (title: string, codeTag: string, current: number | null, edge?: [number, number], complete = false) => add({ title, description: complete ? 'Distances are shortest-path costs from the chosen start; ∞ means unreachable.' : 'A settled distance is final because every edge weight is nonnegative.', codeTag, ...graphShape(WEIGHTED, true, current, done, LABELS.map((_, i) => i).filter(i => !done.has(i) && Number.isFinite(dist[i])), edge), output: LABELS.map((label, i) => `${label}: ${Number.isFinite(dist[i]) ? dist[i] : '∞'}`), metrics: { Settled: done.size, 'Distance updates': updates }, complete, ...(complete ? { result: `Shortest distances from ${LABELS[start]}: ${dist.map((d, i) => `${LABELS[i]}=${Number.isFinite(d) ? d : '∞'}`).join(', ')}` } : {}) });
    emit(`Set ${LABELS[start]} to distance 0`, 'init', null);
    while (done.size < LABELS.length) {
      let u = -1; for (let i = 0; i < LABELS.length; i++) if (!done.has(i) && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || !Number.isFinite(dist[u])) break;
      done.add(u); emit(`Settle ${LABELS[u]} at distance ${dist[u]}`, 'settle', u);
      for (const [from, to, weight] of WEIGHTED) if (from === u && !done.has(to)) {
        const candidate = dist[u] + weight!; const changed = candidate < dist[to];
        if (changed) { dist[to] = candidate; updates++; }
        emit(`${LABELS[u]} → ${LABELS[to]}: ${changed ? `improve distance to ${candidate}` : 'keep existing distance'}`, 'relax', u, [u, to]);
      }
    }
    emit('Shortest paths complete', 'done', null, undefined, true); return frames;
  } };
const topological: Algorithm = { id: 'graph-topological', title: 'Topological sort', category: 'Graphs', description: 'Kahn’s algorithm on a fixed directed acyclic graph. Remove zero-indegree nodes, using alphabetical queue order.', complexity: { time: 'O(V + E)', space: 'O(V)' }, inputs: [], view: 'graph',
  code: code(
    ['init', 'from collections import deque\ndef topological(adj):\n    indegree = [0] * len(adj)\n    for edges in adj:\n        for v in edges: indegree[v] += 1\n    q = deque(i for i, d in enumerate(indegree) if d == 0)\n    out = []', 'List<Integer> topological(List<List<Integer>> adj) {\n  int[] degree = new int[adj.size()];\n  for (List<Integer> row : adj) for (int v : row) degree[v]++;\n  Queue<Integer> q = new ArrayDeque<>();\n  for (int i = 0; i < degree.length; i++) if (degree[i] == 0) q.add(i);\n  List<Integer> out = new ArrayList<>();', 'vector<int> topological(const vector<vector<int>>& adj) {\n  vector<int> degree(adj.size()), out; queue<int> q;\n  for (const auto& row : adj) for (int v : row) ++degree[v];\n  for (int i = 0; i < (int)adj.size(); ++i) if (!degree[i]) q.push(i);'],
    ['remove', '    while q:\n        u = q.popleft()\n        out.append(u)', '  while (!q.isEmpty()) {\n    int u = q.remove(); out.add(u);', '  while (!q.empty()) {\n    int u = q.front(); q.pop(); out.push_back(u);'],
    ['reduce', '        for v in adj[u]:\n            indegree[v] -= 1\n            if indegree[v] == 0: q.append(v)', '    for (int v : adj.get(u)) {\n      if (--degree[v] == 0) q.add(v);\n    }\n  }', '    for (int v : adj[u]) if (--degree[v] == 0) q.push(v);\n  }'],
    ['done', '    if len(out) != len(adj): raise ValueError("Cycle")\n    return out', '  if (out.size() != adj.size()) throw new IllegalArgumentException("Cycle");\n  return out;\n}', '  if (out.size() != adj.size()) throw invalid_argument("Cycle");\n  return out;\n}']),
  generate() {
    const degree = LABELS.map(() => 0); DAG.forEach(([, v]) => degree[v]++);
    const q = LABELS.map((_, i) => i).filter(i => degree[i] === 0), done = new Set<number>(), out: string[] = [];
    const { frames, add } = recorder();
    const emit = (title: string, tag: string, current: number | null, edge?: [number, number], complete = false) => add({ title, description: complete ? 'Every directed edge points forward in this order.' : `Remaining indegrees: ${degree.map((d, i) => `${LABELS[i]}=${d}`).join(', ')}.`, codeTag: tag, ...graphShape(DAG, true, current, done, q, edge), auxiliary: { label: 'Zero-indegree queue', values: q.map(i => LABELS[i]) }, output: out, metrics: { Ordered: out.length }, complete, ...(complete ? { result: out.join(' → ') } : {}) });
    emit('Queue all zero-indegree nodes', 'init', null);
    while (q.length) { const u = q.shift()!; done.add(u); out.push(LABELS[u]); emit(`Remove ${LABELS[u]}`, 'remove', u); for (const v of neighbors(u, DAG, true)) { degree[v]--; if (!degree[v]) q.push(v); emit(`Decrease indegree of ${LABELS[v]} to ${degree[v]}`, 'reduce', u, [u, v]); } }
    emit('Topological order complete', 'done', null, undefined, true); return frames;
  } };

function recurrence(stairs: boolean): Algorithm {
  const name = stairs ? 'climb' : 'fibonacci', initial = stairs ? 1 : 0;
  return { id: stairs ? 'dp-climbing-stairs' : 'dp-fibonacci', title: stairs ? 'Climbing stairs' : 'Fibonacci', category: 'Dynamic programming',
    description: stairs ? 'Count ways to climb n steps using jumps of one or two. There is one way to climb zero steps: take no jumps.' : 'Build F(0)=0, F(1)=1 and reuse the previous two values.', complexity: { time: 'O(n)', space: 'O(n)' }, inputs: [numberInput('n', stairs ? 'Number of steps' : 'Fibonacci index', 8, 0, 20)], view: 'grid',
    code: code(
      ['init', `def ${name}(n):\n    dp = [0] * (n + 1)\n    dp[0] = ${initial}\n    if n >= 1: dp[1] = 1`, `int ${name}(int n) {\n  int[] dp = new int[n + 1];\n  dp[0] = ${initial};\n  if (n >= 1) dp[1] = 1;`, `int ${name}(int n) {\n  vector<int> dp(n + 1); dp[0] = ${initial};\n  if (n >= 1) dp[1] = 1;`],
      ['fill', '    for i in range(2, n + 1):\n        dp[i] = dp[i - 1] + dp[i - 2]', '  for (int i = 2; i <= n; i++)\n    dp[i] = dp[i - 1] + dp[i - 2];', '  for (int i = 2; i <= n; ++i)\n    dp[i] = dp[i - 1] + dp[i - 2];'],
      ['done', '    return dp[n]', '  return dp[n];\n}', '  return dp[n];\n}']),
    generate(inputs) {
      const n = integer(inputs.n, 0, 20, 'n'), dp: (number | null)[] = Array(n + 1).fill(null), visited = ['0:0']; dp[0] = initial;
      if (n >= 1) { dp[1] = 1; visited.push('0:1'); }
      const { frames, add } = recorder();
      const emit = (title: string, tag: string, i?: number, complete = false) => add({ title, description: complete ? (stairs ? `There are ${dp[n]} ways to climb ${n} steps.` : `F(${n}) = ${dp[n]}.`) : 'Each new cell depends only on the previous two computed cells.', codeTag: tag, grid: { values: [dp], rowLabels: [stairs ? 'Ways' : 'F(n)'], colLabels: dp.map((_, j) => String(j)), active: i === undefined ? [] : [`0:${i}`], dependencies: i !== undefined && i >= 2 ? [`0:${i - 1}`, `0:${i - 2}`] : [], visited }, ...(complete ? { output: [dp[n]!], metrics: { Result: dp[n]! }, result: String(dp[n]), complete: true } : {}) });
      emit('Initialize the base cases', 'init');
      for (let i = 2; i <= n; i++) { dp[i] = dp[i - 1]! + dp[i - 2]!; visited.push(`0:${i}`); emit(`${dp[i - 1]} + ${dp[i - 2]} = ${dp[i]}`, 'fill', i); }
      emit(stairs ? 'Number of ways complete' : 'Fibonacci value complete', 'done', n, true); return frames;
    } };
}
const coinChange: Algorithm = { id: 'dp-coin-change', title: 'Coin change', category: 'Dynamic programming', description: 'Find the fewest coins for an amount. Each denomination may be reused; ∞ marks an amount not yet reachable.', complexity: { time: 'O(amount × coins)', space: 'O(amount)' }, inputs: [listInput('coins', 'Coin denominations', '1, 3, 4', '1–8 positive integers, each 1–20.'), numberInput('amount', 'Target amount', 6, 0, 24)], view: 'grid',
  code: code(
    ['init', 'def coin_change(coins, amount):\n    dp = [float("inf")] * (amount + 1)\n    dp[0] = 0', 'int coinChange(int[] coins, int amount) {\n  int[] dp = new int[amount + 1];\n  Arrays.fill(dp, amount + 1); dp[0] = 0;', 'int coinChange(const vector<int>& coins, int amount) {\n  vector<int> dp(amount + 1, amount + 1); dp[0] = 0;'],
    ['candidate', '    for a in range(1, amount + 1):\n        for coin in coins:\n            if coin <= a:', '  for (int a = 1; a <= amount; a++)\n    for (int coin : coins) if (coin <= a) {', '  for (int a = 1; a <= amount; ++a)\n    for (int coin : coins) if (coin <= a) {'],
    ['fill', '                dp[a] = min(dp[a], dp[a - coin] + 1)', '      dp[a] = Math.min(dp[a], dp[a - coin] + 1);\n    }', '      dp[a] = min(dp[a], dp[a - coin] + 1);\n    }'],
    ['done', '    return -1 if dp[amount] == float("inf") else dp[amount]', '  return dp[amount] > amount ? -1 : dp[amount];\n}', '  return dp[amount] > amount ? -1 : dp[amount];\n}']),
  generate(inputs) {
    const coins = [...new Set(numbers(inputs.coins, { maxLength: 8, min: 1, max: 20 }))], amount = integer(inputs.amount, 0, 24, 'Amount');
    const dp = Array<number>(amount + 1).fill(Infinity), visited = ['0:0']; dp[0] = 0;
    const { frames, add } = recorder();
    const emit = (title: string, tag: string, a?: number, coin?: number, complete = false) => {
      const answer = Number.isFinite(dp[amount]) ? dp[amount] : -1;
      add({ title, description: complete ? (answer < 0 ? 'No combination of these coins reaches the amount.' : `Minimum coins required: ${answer}.`) : 'Try appending one coin to a previously solved smaller amount.', codeTag: tag, grid: { values: [dp.map(v => Number.isFinite(v) ? v : '∞')], rowLabels: ['Min coins'], colLabels: dp.map((_, i) => String(i)), active: a === undefined ? [] : [`0:${a}`], dependencies: a !== undefined && coin !== undefined ? [`0:${a - coin}`] : [], visited }, auxiliary: { label: 'Available coins', values: coins }, ...(complete ? { output: [answer], metrics: { Result: answer }, result: answer < 0 ? 'Impossible (-1)' : `${answer} coins`, complete: true } : {}) });
    };
    emit('Zero coins make amount 0', 'init');
    for (let a = 1; a <= amount; a++) {
      for (const coin of coins) if (coin <= a) {
        emit(`Try coin ${coin} for amount ${a}`, 'candidate', a, coin);
        dp[a] = Math.min(dp[a], dp[a - coin] + 1); emit(`Best count for ${a}: ${Number.isFinite(dp[a]) ? dp[a] : '∞'}`, 'fill', a, coin);
      }
      visited.push(`0:${a}`);
    }
    emit('Coin change complete', 'done', amount, undefined, true); return frames;
  } };
const knapsack: Algorithm = { id: 'dp-knapsack', title: '0–1 knapsack', category: 'Dynamic programming', description: 'Maximize value within a weight limit. Each item can be chosen at most once; dependencies always come from the previous row.', complexity: { time: 'O(items × capacity)', space: 'O(items × capacity)' }, inputs: [listInput('weights', 'Item weights', '2, 3, 4, 5', '1–6 integers, each 1–10.'), listInput('values', 'Item values', '3, 4, 5, 8', 'Same number of values as weights; each 0–99.'), numberInput('capacity', 'Weight capacity', 7, 0, 15)], view: 'grid',
  code: code(
    ['init', 'def knapsack(weights, values, capacity):\n    n = len(weights)\n    dp = [[0] * (capacity + 1) for _ in range(n + 1)]', 'int knapsack(int[] weights, int[] values, int capacity) {\n  int n = weights.length; int[][] dp = new int[n + 1][capacity + 1];', 'int knapsack(const vector<int>& weights, const vector<int>& values, int capacity) {\n  int n = weights.size(); vector<vector<int>> dp(n + 1, vector<int>(capacity + 1));'],
    ['skip', '    for i in range(1, n + 1):\n        for c in range(1, capacity + 1):\n            dp[i][c] = dp[i - 1][c]', '  for (int i = 1; i <= n; i++)\n    for (int c = 1; c <= capacity; c++) {\n      dp[i][c] = dp[i - 1][c];', '  for (int i = 1; i <= n; ++i)\n    for (int c = 1; c <= capacity; ++c) {\n      dp[i][c] = dp[i - 1][c];'],
    ['take', '            if weights[i - 1] <= c:\n                dp[i][c] = max(dp[i][c], values[i - 1] +\n                    dp[i - 1][c - weights[i - 1]])', '      if (weights[i - 1] <= c) dp[i][c] = Math.max(dp[i][c],\n        values[i - 1] + dp[i - 1][c - weights[i - 1]]);\n    }', '      if (weights[i - 1] <= c) dp[i][c] = max(dp[i][c],\n        values[i - 1] + dp[i - 1][c - weights[i - 1]]);\n    }'],
    ['done', '    return dp[n][capacity]', '  return dp[n][capacity];\n}', '  return dp[n][capacity];\n}']),
  generate(inputs) {
    const weights = numbers(inputs.weights, { maxLength: 6, min: 1, max: 10 }), values = numbers(inputs.values, { maxLength: 6, min: 0, max: 99 }), capacity = integer(inputs.capacity, 0, 15, 'Capacity');
    if (values.length !== weights.length) throw new Error('Provide one value for each weight.');
    const dp = Array.from({ length: weights.length + 1 }, () => Array<number | null>(capacity + 1).fill(null));
    const visited: string[] = []; for (let i = 0; i < dp.length; i++) { dp[i][0] = 0; visited.push(`${i}:0`); } for (let c = 1; c <= capacity; c++) { dp[0][c] = 0; visited.push(`0:${c}`); }
    const { frames, add } = recorder();
    const emit = (title: string, tag: string, i = 0, c = 0, deps: string[] = [], complete = false) => add({ title, description: complete ? 'The bottom-right cell is the optimum using all items.' : i ? `Item ${i}: weight ${weights[i - 1]}, value ${values[i - 1]}. Capacity ${c}.` : 'Zero items or zero capacity gives value 0.', codeTag: tag, grid: { values: dp, rowLabels: ['No items', ...weights.map((w, j) => `#${j + 1}: w${w}, v${values[j]}`)], colLabels: dp[0].map((_, j) => String(j)), active: [`${i}:${c}`], dependencies: deps, visited }, ...(complete ? { output: [dp[weights.length][capacity]!], metrics: { Result: dp[weights.length][capacity]! }, result: `Maximum value: ${dp[weights.length][capacity]}`, complete: true } : {}) });
    emit('Initialize empty selections', 'init');
    for (let i = 1; i <= weights.length; i++) for (let c = 1; c <= capacity; c++) {
      dp[i][c] = dp[i - 1][c]; emit(`Skip item ${i}: value ${dp[i][c]}`, 'skip', i, c, [`${i - 1}:${c}`]);
      if (weights[i - 1] <= c) {
        const remainder = c - weights[i - 1], take = values[i - 1] + dp[i - 1][remainder]!;
        dp[i][c] = Math.max(dp[i][c]!, take); emit(`Choose the better value: ${dp[i][c]}`, 'take', i, c, [`${i - 1}:${c}`, `${i - 1}:${remainder}`]);
      }
      visited.push(`${i}:${c}`);
    }
    emit('Knapsack complete', 'done', weights.length, capacity, [], true); return frames;
  } };
const lcs: Algorithm = { id: 'dp-lcs', title: 'Longest common subsequence', category: 'Dynamic programming', description: 'Compare two strings, fill a length table, then recover one longest common subsequence. Matching is case-sensitive.', complexity: { time: 'O(m × n)', space: 'O(m × n)' }, inputs: [{ id: 'first', label: 'First string', defaultValue: 'ABCBDAB', kind: 'text', hint: '0–10 letters or digits.' }, { id: 'second', label: 'Second string', defaultValue: 'BDCABA', kind: 'text', hint: '0–10 letters or digits.' }], view: 'grid',
  code: code(
    ['init', 'def lcs(a, b):\n    m, n = len(a), len(b)\n    dp = [[0] * (n + 1) for _ in range(m + 1)]', 'String lcs(String a, String b) {\n  int m = a.length(), n = b.length();\n  int[][] dp = new int[m + 1][n + 1];', 'string lcs(const string& a, const string& b) {\n  int m = a.size(), n = b.size();\n  vector<vector<int>> dp(m + 1, vector<int>(n + 1));'],
    ['match', '    for i in range(1, m + 1):\n        for j in range(1, n + 1):\n            if a[i - 1] == b[j - 1]:\n                dp[i][j] = dp[i - 1][j - 1] + 1', '  for (int i = 1; i <= m; i++) for (int j = 1; j <= n; j++) {\n    if (a.charAt(i - 1) == b.charAt(j - 1))\n      dp[i][j] = dp[i - 1][j - 1] + 1;', '  for (int i = 1; i <= m; ++i) for (int j = 1; j <= n; ++j) {\n    if (a[i - 1] == b[j - 1]) dp[i][j] = dp[i - 1][j - 1] + 1;'],
    ['choose', '            else:\n                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])', '    else dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);\n  }', '    else dp[i][j] = max(dp[i - 1][j], dp[i][j - 1]);\n  }'],
    ['recover', '    i, j, out = m, n, []\n    while i and j:\n        if a[i - 1] == b[j - 1]:\n            out.append(a[i - 1]); i -= 1; j -= 1\n        elif dp[i - 1][j] >= dp[i][j - 1]: i -= 1\n        else: j -= 1', '  int i = m, j = n; StringBuilder out = new StringBuilder();\n  while (i > 0 && j > 0) {\n    if (a.charAt(i - 1) == b.charAt(j - 1)) {\n      out.append(a.charAt(i - 1)); i--; j--;\n    } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;\n    else j--;\n  }', '  int i = m, j = n; string out;\n  while (i && j) {\n    if (a[i - 1] == b[j - 1]) { out += a[i - 1]; --i; --j; }\n    else if (dp[i - 1][j] >= dp[i][j - 1]) --i;\n    else --j;\n  }'],
    ['done', '    return "".join(reversed(out))', '  return out.reverse().toString();\n}', '  reverse(out.begin(), out.end()); return out;\n}']),
  generate(inputs) {
    const a = inputs.first, b = inputs.second;
    if (!/^[A-Za-z0-9]{0,10}$/.test(a) || !/^[A-Za-z0-9]{0,10}$/.test(b)) throw new Error('Use at most 10 letters or digits in each string. Empty strings are allowed.');
    const dp = Array.from({ length: a.length + 1 }, () => Array<number | null>(b.length + 1).fill(null)), visited: string[] = [];
    for (let i = 0; i <= a.length; i++) { dp[i][0] = 0; visited.push(`${i}:0`); } for (let j = 1; j <= b.length; j++) { dp[0][j] = 0; visited.push(`0:${j}`); }
    const { frames, add } = recorder(); let sequence = '';
    const emit = (title: string, tag: string, i = 0, j = 0, deps: string[] = [], complete = false) => add({ title, description: complete ? `One longest common subsequence is ${sequence ? `“${sequence}”` : 'the empty string'}, length ${dp[a.length][b.length]}.` : tag === 'recover' ? 'Follow an optimal path backward; matching characters join the result.' : 'Matching characters extend a diagonal result; otherwise keep the larger neighboring result.', codeTag: tag, grid: { values: dp, rowLabels: ['∅', ...a], colLabels: ['∅', ...b], active: [`${i}:${j}`], dependencies: deps, visited }, output: sequence ? [sequence] : [], ...(complete ? { output: [sequence], metrics: { Length: dp[a.length][b.length]! }, result: `LCS: ${sequence || '(empty)'} · length ${dp[a.length][b.length]}`, complete: true } : {}) });
    emit('Initialize empty prefixes', 'init');
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      const match = a[i - 1] === b[j - 1]; dp[i][j] = match ? dp[i - 1][j - 1]! + 1 : Math.max(dp[i - 1][j]!, dp[i][j - 1]!); visited.push(`${i}:${j}`);
      emit(match ? `${a[i - 1]} matches: extend to ${dp[i][j]}` : 'Keep the longer subsequence', match ? 'match' : 'choose', i, j, match ? [`${i - 1}:${j - 1}`] : [`${i - 1}:${j}`, `${i}:${j - 1}`]);
    }
    let i = a.length, j = b.length;
    while (i && j) { const fromI = i, fromJ = j; if (a[i - 1] === b[j - 1]) { sequence = a[i - 1] + sequence; i--; j--; } else if (dp[i - 1][j]! >= dp[i][j - 1]!) i--; else j--; emit('Recover the subsequence', 'recover', fromI, fromJ, [`${i}:${j}`]); }
    emit('Longest common subsequence complete', 'done', a.length, b.length, [], true); return frames;
  } };

const queens: Algorithm = { id: 'backtracking-n-queens', title: 'N-Queens', category: 'Backtracking', description: 'Find the first placement with one queen per row and no shared column or diagonal. Boards are limited to 4–6 queens; the animation stops at the first solution.', complexity: { time: 'O(N! × N²) upper bound', space: 'O(N) auxiliary' }, inputs: [numberInput('n', 'Queens / board size', 4, 4, 6)], view: 'board',
  code: code(
    ['init', 'def n_queens(n):\n    cols = [-1] * n\n    def place(row):', 'boolean place(int row, int n, int[] cols) {', 'bool place(int row, int n, vector<int>& cols) {'],
    ['done', '        if row == n: return True', '  if (row == n) return true;', '  if (row == n) return true;'],
    ['check', '        for col in range(n):\n            if any(cols[r] == col or abs(cols[r] - col) == row - r\n                   for r in range(row)): continue', '  for (int col = 0; col < n; col++) {\n    boolean safe = true;\n    for (int r = 0; r < row; r++)\n      if (cols[r] == col || Math.abs(cols[r] - col) == row - r) safe = false;\n    if (!safe) continue;', '  for (int col = 0; col < n; ++col) {\n    bool safe = true;\n    for (int r = 0; r < row; ++r)\n      if (cols[r] == col || abs(cols[r] - col) == row - r) safe = false;\n    if (!safe) continue;'],
    ['place', '            cols[row] = col\n            if place(row + 1): return True', '    cols[row] = col;\n    if (place(row + 1, n, cols)) return true;', '    cols[row] = col;\n    if (place(row + 1, n, cols)) return true;'],
    ['backtrack', '            cols[row] = -1\n        return False', '    cols[row] = -1;\n  }\n  return false;\n}', '    cols[row] = -1;\n  }\n  return false;\n}'],
    ['result', '    return cols if place(0) else []', 'int[] nQueens(int n) {\n  int[] cols = new int[n]; Arrays.fill(cols, -1);\n  return place(0, n, cols) ? cols : new int[0];\n}', 'vector<int> nQueens(int n) {\n  vector<int> cols(n, -1);\n  return place(0, n, cols) ? cols : vector<int>{};\n}']),
  generate(inputs) {
    const n = integer(inputs.n, 4, 6, 'Board size'), cols = Array<number>(n).fill(-1), { frames, add } = recorder(); let attempts = 0, backtracks = 0;
    const emit = (title: string, tag: string, row?: number, col?: number, complete = false) => {
      const placed = cols.flatMap((c, r) => c >= 0 ? [`${r}:${c}`] : []);
      add({ title, description: complete ? 'Every queen occupies a unique row, column and diagonal. This is the first solution, not a count of all solutions.' : 'A conflict causes rejection; a dead end removes the previous queen and tries another column.', codeTag: tag,
        grid: { values: cols.map(c => Array.from({ length: n }, (_, j) => c === j ? '♛' : '')), rowLabels: cols.map((_, i) => String(i + 1)), colLabels: cols.map((_, i) => String(i + 1)), active: row === undefined || col === undefined ? [] : [`${row}:${col}`], dependencies: placed.filter(key => key !== `${row}:${col}`), visited: placed },
        metrics: { Attempts: attempts, Backtracks: backtracks }, ...(complete ? { output: cols.map(c => c + 1), result: `Columns by row: ${cols.map(c => c + 1).join(', ')} (1-based)`, complete: true } : {}) });
    };
    emit('Start with an empty board', 'init');
    function place(row: number): boolean {
      if (row === n) return true;
      for (let col = 0; col < n; col++) {
        attempts++;
        const conflict = cols.slice(0, row).some((c, r) => c === col || Math.abs(c - col) === row - r);
        emit(`Try row ${row + 1}, column ${col + 1}: ${conflict ? 'conflict' : 'safe'}`, 'check', row, col);
        if (conflict) continue;
        cols[row] = col; emit(`Place queen ${row + 1}`, 'place', row, col);
        if (place(row + 1)) return true;
        cols[row] = -1; backtracks++; emit(`Backtrack from row ${row + 1}`, 'backtrack', row, col);
      }
      return false;
    }
    if (!place(0)) throw new Error('No placement exists for this board.');
    emit('A valid queen placement is complete', 'result', undefined, undefined, true); return frames;
  } };
const SUDOKU_SAMPLE = [[0, 0, 3, 4], [3, 4, 0, 0], [0, 2, 4, 0], [0, 3, 0, 2]];
const sudoku: Algorithm = { id: 'backtracking-sudoku', title: 'Sudoku · 4×4', category: 'Backtracking', description: 'Solve a fixed 4×4 sample with 2×2 boxes. Fill digits 1–4; clues stay fixed. The first valid solution ends the search.', complexity: { time: 'O(4ᵉ), e empty cells', space: 'O(e) recursion' }, inputs: [], view: 'board',
  code: code(
    ['check', 'def safe(board, r, c, value):\n    if value in board[r]: return False\n    if any(board[i][c] == value for i in range(4)): return False\n    br, bc = r // 2 * 2, c // 2 * 2\n    return all(board[i][j] != value for i in range(br, br + 2)\n               for j in range(bc, bc + 2))', 'boolean safe(int[][] b, int r, int c, int value) {\n  for (int i = 0; i < 4; i++)\n    if (b[r][i] == value || b[i][c] == value) return false;\n  for (int i = r / 2 * 2; i < r / 2 * 2 + 2; i++)\n    for (int j = c / 2 * 2; j < c / 2 * 2 + 2; j++)\n      if (b[i][j] == value) return false;\n  return true;\n}', 'bool safe(const vector<vector<int>>& b, int r, int c, int value) {\n  for (int i = 0; i < 4; ++i)\n    if (b[r][i] == value || b[i][c] == value) return false;\n  for (int i = r / 2 * 2; i < r / 2 * 2 + 2; ++i)\n    for (int j = c / 2 * 2; j < c / 2 * 2 + 2; ++j)\n      if (b[i][j] == value) return false;\n  return true;\n}'],
    ['init', 'def solve(board):\n    for r in range(4):\n        for c in range(4):\n            if board[r][c] != 0: continue', 'boolean solve(int[][] board) {\n  for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) {\n    if (board[r][c] != 0) continue;', 'bool solve(vector<vector<int>>& board) {\n  for (int r = 0; r < 4; ++r) for (int c = 0; c < 4; ++c) {\n    if (board[r][c] != 0) continue;'],
    ['try', '            for value in range(1, 5):\n                if not safe(board, r, c, value): continue', '    for (int value = 1; value <= 4; value++) {\n      if (!safe(board, r, c, value)) continue;', '    for (int value = 1; value <= 4; ++value) {\n      if (!safe(board, r, c, value)) continue;'],
    ['place', '                board[r][c] = value\n                if solve(board): return True', '      board[r][c] = value;\n      if (solve(board)) return true;', '      board[r][c] = value;\n      if (solve(board)) return true;'],
    ['backtrack', '                board[r][c] = 0\n            return False', '      board[r][c] = 0;\n    }\n    return false;\n  }', '      board[r][c] = 0;\n    }\n    return false;\n  }'],
    ['done', '    return True', '  return true;\n}', '  return true;\n}']),
  generate() {
    const board = SUDOKU_SAMPLE.map(row => row.slice()), { frames, add } = recorder(); let attempts = 0, backtracks = 0;
    const clues = board.flatMap((row, r) => row.flatMap((v, c) => v ? [`${r}:${c}`] : []));
    function peers(r: number, c: number) {
      const keys = new Set<string>();
      for (let i = 0; i < 4; i++) { keys.add(`${r}:${i}`); keys.add(`${i}:${c}`); }
      for (let i = Math.floor(r / 2) * 2; i < Math.floor(r / 2) * 2 + 2; i++) for (let j = Math.floor(c / 2) * 2; j < Math.floor(c / 2) * 2 + 2; j++) keys.add(`${i}:${j}`);
      keys.delete(`${r}:${c}`); return [...keys];
    }
    const emit = (title: string, tag: string, r?: number, c?: number, complete = false) => add({ title, description: complete ? 'Each row, column and 2×2 box contains digits 1–4 exactly once.' : 'Fixed 4×4 sample. Check the row, column and 2×2 box before filling an empty cell.', codeTag: tag,
      grid: { values: board.map(row => row.map(v => v || null)), rowLabels: ['1', '2', '3', '4'], colLabels: ['1', '2', '3', '4'], active: r === undefined || c === undefined ? [] : [`${r}:${c}`], dependencies: r === undefined || c === undefined ? [] : peers(r, c), visited: complete ? board.flatMap((row, i) => row.map((_, j) => `${i}:${j}`)) : clues }, metrics: { Attempts: attempts, Backtracks: backtracks }, ...(complete ? { output: board.map(row => row.join(' ')), result: '4×4 Sudoku solved; all original clues preserved.', complete: true } : {}) });
    emit('Start with the fixed 4×4 puzzle', 'init');
    function solve(): boolean {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        if (board[r][c]) continue;
        const related = peers(r, c);
        for (let value = 1; value <= 4; value++) {
          attempts++; const conflict = related.some(key => { const [i, j] = key.split(':').map(Number); return board[i][j] === value; });
          emit(`Try ${value} at row ${r + 1}, column ${c + 1}: ${conflict ? 'conflict' : 'safe'}`, 'try', r, c);
          if (conflict) continue;
          board[r][c] = value; emit(`Place ${value}`, 'place', r, c);
          if (solve()) return true;
          board[r][c] = 0; backtracks++; emit(`Remove ${value} and try again`, 'backtrack', r, c);
        }
        return false;
      }
      return true;
    }
    if (!solve()) throw new Error('This Sudoku sample has no solution.');
    emit('Sudoku solution complete', 'done', undefined, undefined, true); return frames;
  } };

export const advancedAlgorithms: Algorithm[] = [
  treeAlgorithm('inorder'), treeAlgorithm('preorder'), treeAlgorithm('postorder'), levelOrder,
  graphTraversal(false), graphTraversal(true), dijkstra, topological,
  recurrence(false), recurrence(true), coinChange, knapsack, lcs, queens, sudoku,
];
