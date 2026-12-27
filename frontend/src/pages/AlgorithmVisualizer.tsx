import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownUp, ArrowRight, Boxes, Braces, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleHelp, Code2, GitBranch, Grid2X2, Layers3, ListFilter,
  Network, Pause, Play, RotateCcw, Search, Sparkles, Workflow, X,
} from 'lucide-react';
import { algorithms, VISUALIZER_NAME } from '../features/visualizer';
import { defaultInputs } from '../features/visualizer/types';
import type { Algorithm, Category, Language, TraceFrame } from '../features/visualizer/types';
import { FeatureBanner } from '../components/FeatureBanner';
import '../algorithm-visualizer.css';

const categoryIcons = {
  Sorting: ArrowDownUp, Searching: Search, Trees: GitBranch, Graphs: Network,
  'Dynamic programming': Grid2X2, Backtracking: Workflow,
  'Array patterns': Braces, 'Data structures': Boxes,
};
const languages: { id: Language; label: string }[] = [
  { id: 'python', label: 'Python' }, { id: 'java', label: 'Java' }, { id: 'cpp', label: 'C++' },
];
const categories = [...new Set(algorithms.map(algorithm => algorithm.category))];

function createRun(algorithm: Algorithm) {
  const inputs = defaultInputs(algorithm);
  return { algorithm, inputs, frames: algorithm.generate(inputs) };
}

function NumberStage({ frame, bars, reduced, speed }: {
  frame: TraceFrame; bars: boolean; reduced: boolean; speed: number;
}) {
  const items = frame.items ?? [];
  const duration = reduced ? 0 : 0.38 / speed;
  const max = Math.max(1, ...items.map(item => item.value));
  const min = Math.min(0, ...items.map(item => item.value));
  const range = max - min;
  const zero = (max / range) * 100;
  if (!items.length) return <div className="at-empty-stage">The structure is empty.</div>;
  if (!bars) return <div className="at-array-wrap">
    <div className="at-array" aria-label="Array values">
      {items.map((item, index) => <motion.div layout key={item.id}
        transition={{ duration }} className={`at-array-item at-tone-${item.tone ?? 'idle'}`}>
        <span className="at-array-value">{item.label ?? item.value}</span>
        <small>{index}</small>
        <span className="at-array-pointer">{frame.pointers?.filter(pointer => pointer.index === index).map(pointer => pointer.label).join(' / ')}</span>
      </motion.div>)}
    </div>
  </div>;
  return <div className={`at-bar-stage ${items.length > 8 ? 'at-dense-bars' : ''}`} role="img" aria-label={`Array: ${items.map(item => item.value).join(', ')}. ${frame.title}`}>
    <div className="at-bar-plot">
      <div className="at-zero-line" style={{ top: `${zero}%` }} />
      {items.map((item, index) => {
        const top = ((max - Math.max(item.value, 0)) / range) * 100;
        const height = Math.max(1.6, Math.abs(item.value) / range * 100);
        return <motion.div key={item.id} className={`at-bar at-tone-${item.tone ?? 'idle'} ${item.value < 0 ? 'at-negative' : ''} ${index % 2 ? 'at-alternate-label' : ''}`}
          initial={false} animate={{ left: `${index / items.length * 100}%`, top: `${top}%`, height: `${height}%` }}
          transition={{ duration, ease: [0.22, 0.7, 0.3, 1] }} style={{ width: `${100 / items.length}%` }}>
          <div className="at-bar-fill" /><span className="at-bar-value">{item.value}</span>
        </motion.div>;
      })}
    </div>
    <div className="at-bar-indices">{items.map((item, index) => <span key={item.id} style={{ width: `${100 / items.length}%` }}>
      {index}<strong>{frame.pointers?.filter(pointer => pointer.index === index).map(pointer => pointer.label).join('/')}</strong>
    </span>)}</div>
  </div>;
}

function NetworkStage({ frame, reduced, speed }: { frame: TraceFrame; reduced: boolean; speed: number }) {
  const arrowId = `at-arrow-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 374, height: 243 });
  const nodes = frame.nodes ?? [];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const rowSpacing = nodes.flatMap((node, index) => nodes.slice(index + 1).flatMap(other =>
    Math.abs(node.y - other.y) < 5 && Math.abs(node.x - other.x) > 0
      ? [56 + 3800 / Math.abs(node.x - other.x)] : []));
  const minWidth = Math.max(nodes.length > 9 ? 430 : 250, ...rowSpacing);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => setSize({ width: canvas.clientWidth, height: canvas.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [nodes.length]);
  if (!nodes.length) return <div className="at-empty-stage">No nodes to display.</div>;
  return <div className="at-network-scroll" tabIndex={0} role="region" aria-label="Connected nodes; scroll horizontally if needed">
    <div className="at-network-canvas" style={{ minWidth }}>
      <div className="at-network-inner" ref={canvasRef}>
        <svg className="at-edges" width="100%" height="100%" aria-hidden="true">
          <defs><marker id={arrowId} viewBox="0 0 10 10" refX="31" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" /></marker></defs>
          {frame.edges?.map((edge, index) => {
            const from = byId.get(edge.from), to = byId.get(edge.to);
            if (!from || !to) return null;
            const start = { x: from.x / 100 * size.width, y: from.y / 100 * size.height };
            const end = { x: to.x / 100 * size.width, y: to.y / 100 * size.height };
            const dx = end.x - start.x, dy = end.y - start.y;
            const length = Math.hypot(dx, dy);
            let labelX = (start.x + end.x) / 2, labelY = (start.y + end.y) / 2;
            let path = `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
            if (edge.from === edge.to) {
              const bend = start.y < size.height * 0.35 ? 62 : -62;
              path = `M ${start.x} ${start.y} C ${start.x + 54} ${start.y + bend}, ${start.x - 54} ${start.y + bend}, ${start.x} ${start.y}`;
              labelY += bend * 0.75;
            } else if (length > 0) {
              const bypassesNode = nodes.some(node => {
                if (node.id === from.id || node.id === to.id) return false;
                const px = node.x / 100 * size.width - start.x, py = node.y / 100 * size.height - start.y;
                const along = (px * dx + py * dy) / (length * length);
                const distance = Math.abs(px * dy - py * dx) / length;
                return along > 0.06 && along < 0.94 && distance < 20;
              });
              const reverseEdge = edge.directed && frame.edges?.some(other => other.from === edge.to && other.to === edge.from);
              if (bypassesNode || reverseEdge) {
                const bend = Math.min(80, Math.max(48, length * 0.28));
                const cx = labelX - dy / length * bend, cy = labelY + dx / length * bend;
                path = `M ${start.x} ${start.y} Q ${cx} ${cy} ${end.x} ${end.y}`;
                labelX = (start.x + 2 * cx + end.x) / 4;
                labelY = (start.y + 2 * cy + end.y) / 4;
              }
            }
            return <g key={`${edge.from}-${edge.to}-${index}`} className={edge.active ? 'at-edge-active' : ''}>
              <path className="at-edge-line" d={path} markerEnd={edge.directed ? `url(#${arrowId})` : undefined} />
              {edge.active && <path className="at-edge-flow" d={path} />}
              {edge.label && <text x={labelX} y={labelY} dy="-8" textAnchor="middle">{edge.label}</text>}
            </g>;
          })}
        </svg>
        {nodes.map(node => <motion.div key={node.id} className={`at-node at-tone-${node.tone ?? 'idle'}`}
          initial={false} animate={{ left: `${node.x}%`, top: `${node.y}%` }} transition={{ duration: reduced ? 0 : 0.35 / speed }}
          role="img" aria-label={`Node ${node.label}, ${node.tone ?? 'idle'}. Connections: ${(frame.edges ?? []).flatMap(edge => edge.from === node.id ? [byId.get(edge.to)?.label ?? edge.to] : !edge.directed && edge.to === node.id ? [byId.get(edge.from)?.label ?? edge.from] : []).join(', ') || 'none outgoing'}.`}>
          <span>{node.label}</span>
          {node.tone === 'done' && <i aria-hidden="true"><Check size={9} /></i>}
        </motion.div>)}
      </div>
    </div>
  </div>;
}

function GridStage({ frame, board }: { frame: TraceFrame; board: boolean }) {
  const grid = frame.grid;
  if (!grid) return <div className="at-empty-stage">The table is ready to be initialized.</div>;
  const has = (keys: string[] | undefined, row: number, col: number) => keys?.includes(`${row}:${col}`) || keys?.includes(`${row},${col}`);
  return <div className={`at-grid-scroll ${board ? 'at-board' : ''}`} role="region" tabIndex={0} aria-label={board ? 'Backtracking board' : 'Dynamic programming table'}>
    <table className="at-grid-table">
      {grid.colLabels && <thead><tr>{grid.rowLabels && <th aria-label="Row and column" />}{grid.colLabels.map((label, col) => <th scope="col" key={col}>{label}</th>)}</tr></thead>}
      <tbody>{grid.values.map((row, ri) => <tr key={ri}>
        {grid.rowLabels && <th scope="row">{grid.rowLabels[ri]}</th>}
        {row.map((value, ci) => {
          const state = has(grid.active, ri, ci) ? 'active' : has(grid.dependencies, ri, ci) ? 'compare' : has(grid.visited, ri, ci) ? 'done' : 'idle';
          return <td key={ci} className={`at-cell at-tone-${state} ${(ri + ci) % 2 ? 'at-square-dark' : ''}`}
            aria-label={`Row ${grid.rowLabels?.[ri] ?? ri}, column ${grid.colLabels?.[ci] ?? ci}: ${value ?? 'empty'}, ${state}`}>
            {board && value === 'Q' ? <span aria-label="Queen">♛</span> : value ?? '·'}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function StructureStage({ frame, view, reduced, speed }: {
  frame: TraceFrame; view: Algorithm['view']; reduced: boolean; speed: number;
}) {
  const items = frame.items ?? [];
  const isStack = view === 'stack', isLinked = view === 'linked-list';
  return <div className={`at-structure-wrap ${isStack ? 'at-stack-wrap' : ''}`}>
    <div className={`at-structure ${isStack ? 'at-stack' : isLinked ? 'at-linked' : 'at-queue'}`} aria-label={view}>
      {!items.length && <span className="at-empty-structure">Empty {isStack ? 'stack' : isLinked ? 'list' : 'queue'}</span>}
      {items.map((item, index) => <motion.div layout key={item.id} initial={reduced ? false : { opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.3 / speed }} className="at-structure-unit">
        <div className={`at-structure-value at-tone-${item.tone ?? 'idle'}`}>{item.label ?? item.value}{isLinked && <span className="at-link-port">•</span>}</div>
        {isLinked && <span className="at-link-arrow" aria-hidden="true">→</span>}
        {((isStack && index === items.length - 1) || (!isStack && index === 0)) && <small className="at-structure-label">{isStack ? 'top' : isLinked ? 'head' : 'front'}</small>}
        {!isStack && !isLinked && index === items.length - 1 && index !== 0 && <small className="at-structure-label">rear</small>}
        {frame.pointers?.filter(pointer => pointer.index === index).map(pointer => <span className="at-structure-pointer" key={pointer.label}>{pointer.label}</span>)}
      </motion.div>)}
      {isLinked && items.length > 0 && <span className="at-null">null</span>}
    </div>
    <span className="at-structure-caption">{isStack ? 'Last in, first out · top is above' : isLinked ? 'Each arrow points to the next node' : 'First in, first out · front is on the left'}</span>
  </div>;
}

function Stage({ algorithm, frame, reduced, speed }: {
  algorithm: Algorithm; frame: TraceFrame; reduced: boolean; speed: number;
}) {
  if (algorithm.view === 'tree' || algorithm.view === 'graph' || (algorithm.view === 'linked-list' && frame.nodes)) return <NetworkStage frame={frame} reduced={reduced} speed={speed} />;
  if (algorithm.view === 'grid' || algorithm.view === 'board') return <GridStage frame={frame} board={algorithm.view === 'board'} />;
  if (['stack', 'queue', 'linked-list'].includes(algorithm.view)) return <StructureStage frame={frame} view={algorithm.view} reduced={reduced} speed={speed} />;
  return <NumberStage frame={frame} bars={algorithm.view === 'bars'} reduced={reduced} speed={speed} />;
}

export function AlgorithmVisualizer() {
  const [params, setParams] = useSearchParams();
  const [run, setRun] = useState(() => createRun(algorithms.find(algorithm => algorithm.id === params.get('algorithm')) ?? algorithms[0]));
  const { algorithm, frames } = run;
  const [draft, setDraft] = useState(run.inputs);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [language, setLanguage] = useState<Language>('python');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'All'>('All');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const reduced = !!useReducedMotion();
  const codeRef = useRef<HTMLDivElement>(null);
  const frame = frames[index] ?? frames[0];
  const finished = index === frames.length - 1;
  const changed = algorithm.inputs.some(field => draft[field.id] !== run.inputs[field.id]);
  const visible = useMemo(() => algorithms.filter(item => (category === 'All' || item.category === category) && `${item.title} ${item.category} ${item.description}`.toLowerCase().includes(query.toLowerCase().trim())), [query, category]);
  const CategoryIcon = categoryIcons[algorithm.category];

  function chooseAlgorithm(next: Algorithm, updateUrl = true) {
    setPlaying(false);
    try {
      const nextRun = createRun(next);
      if (!nextRun.frames.length) throw new Error('This example did not produce any steps. Try another input.');
      setRun(nextRun); setDraft(nextRun.inputs); setIndex(0); setError(''); setLibraryOpen(false);
      if (updateUrl) setParams(previous => { const nextParams = new URLSearchParams(previous); nextParams.set('algorithm', next.id); return nextParams; }, { replace: true });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This example could not be prepared.'); }
  }

  useEffect(() => {
    const requested = algorithms.find(item => item.id === params.get('algorithm'));
    if (requested && requested.id !== algorithm.id) chooseAlgorithm(requested, false);
    // The URL owns only the selected algorithm, not the current playback state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    if (!playing) return;
    if (finished) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setIndex(current => Math.min(current + 1, frames.length - 1)), 1000 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, index, speed, frames.length, finished]);

  useEffect(() => {
    const pauseWhenHidden = () => { if (document.hidden) setPlaying(false); };
    const pauseOnPageHide = () => setPlaying(false);
    document.addEventListener('visibilitychange', pauseWhenHidden);
    window.addEventListener('pagehide', pauseOnPageHide);
    return () => { document.removeEventListener('visibilitychange', pauseWhenHidden); window.removeEventListener('pagehide', pauseOnPageHide); };
  }, []);

  useEffect(() => {
    const container = codeRef.current;
    const active = container?.querySelector<HTMLElement>('[data-current="true"]');
    if (!container || !active) return;
    if (active.offsetTop < container.scrollTop || active.offsetTop + active.offsetHeight > container.scrollTop + container.clientHeight) {
      container.scrollTo({ top: Math.max(0, active.offsetTop - container.clientHeight / 3), behavior: reduced ? 'instant' : 'smooth' });
    }
  }, [frame?.codeTag, language, algorithm.id, reduced]);

  function applyInput(values = draft) {
    setPlaying(false);
    try {
      const nextFrames = algorithm.generate(values);
      if (!nextFrames.length) throw new Error('No steps were generated. Check your inputs.');
      setRun({ algorithm, inputs: { ...values }, frames: nextFrames }); setDraft({ ...values }); setIndex(0); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Check your inputs and try again.'); }
  }
  function goTo(next: number) { setPlaying(false); setIndex(Math.max(0, Math.min(next, frames.length - 1))); }
  function togglePlay() { if (finished) setIndex(0); setPlaying(current => !current); }

  return <div id="algo-theatre" className={reduced ? 'at-reduced-motion' : ''}>
    <FeatureBanner feature="algotheatre" />
    <header className="at-page-header">
      <div className="at-brand"><span className="at-brand-mark"><Workflow size={23} /></span><div><span className="at-eyebrow">SKILLNEX / LEARN BY SEEING</span><h1>{VISUALIZER_NAME}<span className="at-brand-dot">.</span></h1></div></div>
      <div className="at-header-note"><span className="at-live-dot" />{algorithms.length} algorithms. One step at a time.</div>
    </header>
    <div className="at-layout">
      <aside className={`at-library ${libraryOpen ? 'at-library-open' : ''}`} aria-label="Algorithm library">
        <button className="at-library-toggle" type="button" onClick={() => setLibraryOpen(open => !open)} aria-expanded={libraryOpen} aria-controls="at-library-content"><span><ListFilter size={16} /> Browse algorithms <b>{algorithms.length}</b></span><ChevronDown size={16} /></button>
        <div id="at-library-content" className="at-library-content">
          <div className="at-library-title"><span>THE COLLECTION</span><b>{algorithms.length}</b></div>
          <div className="at-search"><Search size={15} /><input aria-label="Search algorithms" data-testid="algorithm-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an algorithm…" />{query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}</div>
          <label className="at-category-select"><span className="at-sr-only">Filter algorithm category</span><select value={category} onChange={event => setCategory(event.target.value as Category | 'All')}><option value="All">All categories</option>{categories.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          <div className="at-library-results" role="status">{visible.length} {visible.length === 1 ? 'algorithm' : 'algorithms'}{query || category !== 'All' ? ' found' : ' to explore'}</div>
          <nav className="at-algorithm-list" aria-label="Choose an algorithm">
            {categories.map(group => {
              const items = visible.filter(item => item.category === group);
              const Icon = categoryIcons[group];
              return items.length > 0 && <div className="at-category-group" key={group}><h2><Icon size={13} />{group}<span>{items.length}</span></h2>{items.map(item => <button key={item.id} data-algorithm={item.id} type="button" onClick={() => chooseAlgorithm(item)} className={algorithm.id === item.id ? 'at-selected' : ''} aria-current={algorithm.id === item.id ? 'true' : undefined}><span>{item.title}</span>{algorithm.id === item.id && <span className="at-selection-dot" aria-hidden="true" />}</button>)}</div>;
            })}
            {!visible.length && <div className="at-no-results">No matches.<button type="button" onClick={() => { setQuery(''); setCategory('All'); }}>Clear filters</button></div>}
          </nav>
          <div className="at-library-tip"><Sparkles size={15} /><p>Make it click.<span>Change the input. Follow each step. See the pattern.</span></p></div>
        </div>
      </aside>

      <section className="at-main" aria-label={`${VISUALIZER_NAME} workspace`}>
        <section className="at-intro">
          <div className="at-section-kicker"><CategoryIcon size={14} />{algorithm.category}<span>/</span> INTERACTIVE VISUALIZER</div>
          <div className="at-title-row"><h2>{algorithm.title}<span>in motion.</span></h2><span className="at-mode-chip"><span />{playing ? 'Playing' : finished ? 'Complete' : index === 0 ? 'Ready to explore' : 'Paused'}</span></div>
          <p>{algorithm.description}</p>
          <div className="at-complexities"><span>TIME <strong>{algorithm.complexity.time}</strong></span><span>SPACE <strong>{algorithm.complexity.space}</strong></span><details><summary aria-label="What does complexity mean?"><CircleHelp size={14} /></summary><p>Time describes how work grows as input size increases. Space describes extra memory. These are growth rates, not the duration of this animation.</p></details></div>
        </section>

        <form className="at-input-panel" onSubmit={event => { event.preventDefault(); applyInput(); }}>
          <div className="at-input-heading"><Braces size={14} /><span>MAKE IT YOURS</span><span className="at-input-status">{changed ? 'Changes ready to apply' : 'Your current example'}</span></div>
          <div className="at-input-fields">{algorithm.inputs.map(field => <label className={`at-field at-field-${field.kind}`} key={field.id} htmlFor={`at-input-${field.id}`}><span>{field.label}</span>
            {field.kind === 'select' ? <select id={`at-input-${field.id}`} value={draft[field.id] ?? ''} onChange={event => { setPlaying(false); setDraft(current => ({ ...current, [field.id]: event.target.value })); setError(''); }} aria-describedby={field.hint ? `at-hint-${field.id}` : undefined}>{field.options?.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
              : <input id={`at-input-${field.id}`} type={field.kind === 'number' ? 'number' : 'text'} min={field.min} max={field.max} step={field.kind === 'number' ? 1 : undefined} value={draft[field.id] ?? ''} autoComplete="off" spellCheck={false} aria-describedby={[field.hint ? `at-hint-${field.id}` : '', error ? 'at-input-error' : ''].filter(Boolean).join(' ') || undefined} aria-invalid={!!error} onChange={event => { setPlaying(false); setDraft(current => ({ ...current, [field.id]: event.target.value })); setError(''); }} />}
            {field.hint && <small id={`at-hint-${field.id}`}>{field.hint}</small>}
          </label>)}</div>
          <div className="at-input-actions"><button className="at-button at-button-apply" type="submit">Apply input <ArrowRight size={14} /></button><button className="at-button at-button-quiet" type="button" onClick={() => applyInput(defaultInputs(algorithm))}><RotateCcw size={13} />Reset example</button>{changed && <span>Apply to update the visualization.</span>}</div>
          {error && <p className="at-error" id="at-input-error" role="alert">{error} Your last valid example is still shown.</p>}
        </form>

        <div className="at-workspace">
          <section className="at-visual-panel" aria-label="Algorithm animation" data-testid="visualization-stage">
            <div className="at-panel-heading"><span><span className="at-live-dot" />THE STAGE</span><span className="at-frame-count">FRAME {index + 1} / {frames.length}</span></div>
            <div className="at-metrics">{Object.entries(frame.metrics ?? {}).map(([label, value]) => <span key={label}>{label.replace(/([A-Z])/g, ' $1')}<strong>{value}</strong></span>)}{!Object.keys(frame.metrics ?? {}).length && <span>Watch the highlighted state change with each step.</span>}</div>
            <Stage key={algorithm.id} algorithm={algorithm} frame={frame} reduced={reduced} speed={speed} />
            {frame.auxiliary && <div className="at-auxiliary"><span>{frame.auxiliary.label}</span><div>{frame.auxiliary.values.length ? frame.auxiliary.values.map((value, i) => <code key={i}>{value}</code>) : <small>Empty</small>}</div></div>}
            <div className="at-legend" aria-label="Visualization color legend"><span><i className="at-legend-active" />Current</span><span><i className="at-legend-compare" />Comparing / dependency</span><span><i className="at-legend-done" />Visited / settled</span></div>
            <div className="at-controls">
              <div className="at-playback"><button className="at-button at-icon-button" type="button" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous step" data-testid="previous-step" title="Previous step"><ChevronLeft size={17} /></button><button className="at-button at-play-button" type="button" onClick={togglePlay} data-testid="play-pause" aria-label={playing ? 'Pause animation' : finished ? 'Replay animation' : 'Play animation'}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}{playing ? 'Pause' : finished ? 'Replay' : 'Play'}</button><button className="at-button at-icon-button" type="button" onClick={() => goTo(index + 1)} disabled={finished} aria-label="Next step" data-testid="next-step" title="Next step"><ChevronRight size={17} /></button><button className="at-button at-button-quiet at-restart" type="button" onClick={() => goTo(0)} aria-label="Restart animation" data-testid="restart"><RotateCcw size={14} /><span>Restart</span></button></div>
              <label className="at-speed"><span>Speed <strong>{speed}×</strong></span><input aria-label="Animation speed" data-testid="speed" type="range" min="0.5" max="2" step="0.25" value={speed} onChange={event => { setPlaying(false); setSpeed(Number(event.target.value)); }} /></label>
            </div>
            <label className="at-timeline"><span>STEP <strong>{index + 1}</strong> / {frames.length}</span><input aria-label="Animation timeline" data-testid="timeline" type="range" min="0" max={Math.max(1, frames.length - 1)} value={index} disabled={frames.length < 2} onChange={event => goTo(Number(event.target.value))} /><span>{Math.round(index / Math.max(1, frames.length - 1) * 100)}%</span></label>
          </section>

          <section className="at-code-panel" aria-label="Code and current line">
            <div className="at-panel-heading"><span><Code2 size={15} />BEHIND THE SCENES</span><label><span className="at-sr-only">Code language</span><select data-testid="language" value={language} onChange={event => setLanguage(event.target.value as Language)}>{languages.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label></div>
            <div className="at-code-scroll" ref={codeRef} tabIndex={0} role="region" aria-label={`${languages.find(item => item.id === language)?.label} code`}><div className="at-code-lines">{algorithm.code[language].map((line, lineIndex) => <div key={lineIndex} className={`at-code-line ${line.tag === frame.codeTag ? 'at-code-current' : ''}`} data-current={line.tag === frame.codeTag ? 'true' : undefined} aria-current={line.tag === frame.codeTag ? 'step' : undefined}><span className="at-line-number" aria-hidden="true">{lineIndex + 1}</span><code>{line.text || ' '}</code></div>)}</div></div>
            <div className="at-code-footer"><span className="at-live-dot" />Highlighted lines follow the current step.</div>
          </section>
        </div>

        <section className="at-explanation" aria-label="Current step explanation" data-testid="result" aria-live={playing ? 'off' : 'polite'} aria-atomic="true"><span className="at-explanation-icon">{frame.complete ? <Check size={20} /> : <Layers3 size={20} />}</span><div><span className="at-eyebrow">{frame.complete ? 'THE RESULT' : `STEP ${index + 1} · WHAT’S HAPPENING`}</span><h3>{frame.title}</h3><p>{frame.description}</p>{frame.result && <p className="at-result-text">{frame.result}</p>}</div></section>
        {frame.output && <section className="at-output" aria-label="Current output"><span>OUTPUT</span><div>{frame.output.length ? frame.output.map((value, i) => <span className="at-output-value" key={i}>{value}</span>) : <small>No output yet.</small>}</div>{frame.complete && <Check size={14} />}</section>}
        <footer className="at-page-footer"><span><Code2 size={13} /> Read the code. See the change. Understand the why.</span>{reduced && <span>Reduced motion enabled</span>}</footer>
      </section>
    </div>
  </div>;
}
