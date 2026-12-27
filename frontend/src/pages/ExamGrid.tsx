import { buildExamSchedule, initialLobbyMinutes, type LobbyMinutes } from '../features/examgrid/model';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Clock3, Code2, Copy, Download, Flag, LayoutGrid, Loader2, LockKeyhole, Play, Plus, Radio, RefreshCw, Search, Send, ShieldCheck, Trash2, Users, X, AlertCircle, BookOpen, Eye, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { api, post, put, ApiError } from '../api/client';
import { answerChanged, clockText, examPhase, hasAnswer, participantCsv, serverClock, type ExamAnswer, type ExamAttempt, type ExamDashboard, type ExamJob, type ExamKind, type ExamLanguage, type ExamQuestion, type ExamSnapshot, type ExamTest } from '../features/examgrid/model';
import '../exam-grid.css';
import '../exam-grid-home.css';
import { isBufferedAnswerConfirmed, parseBufferedAnswer, parseLanguageDraft, recommendedPoints } from '../features/examgrid/model';
import { BrowserChecks, useExamClipboard } from '../features/examgrid/BrowserChecks';
import { CustomQuestionEditor, CustomQuestionPreview } from '../features/examgrid/CustomQuestionEditor';
import { FeatureBanner } from '../components/FeatureBanner';
import { customTextSize, type CustomQuestion } from '../features/examgrid/customQuestion';

type ManagedTest = ExamTest & { canManage?: boolean };
type TestDetail = { test: ManagedTest; attempt: ExamAttempt | null; questions: ExamQuestion[]; serverNow: number; inviteEmails?: string[] };
type BankItem = { id: number; bankId?: number; title: string; category?: string; topic?: string; difficulty?: string; recommendedPoints?: number };
type SelectedQuestion = { key: string; kind: ExamKind; bankId?: number; custom?: CustomQuestion; points: number; title: string };
const languages: Array<{ id: ExamLanguage; name: string }> = [{ id: 'python', name: 'Python' }, { id: 'java', name: 'Java' }, { id: 'cpp', name: 'C++' }];
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
const dateText = (time: number) => new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const canManage = (test: ManagedTest) => test.canManage ?? test.isCreator ?? false;
function localDateInput(time: number) { const date = new Date(time); return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
function constraintText(value?: string[] | string) { return Array.isArray(value) ? value.join('\n') : value; }
function useServerNow(serverNow?: number, version?: number) {
  const anchor = useRef({ server: serverNow ?? Date.now(), mono: performance.now() });
  const [now, setNow] = useState(serverNow ?? Date.now());
  useEffect(() => { if (serverNow !== undefined) { anchor.current = { server: serverNow, mono: performance.now() }; setNow(serverNow); } }, [serverNow, version]);
  useEffect(() => { const timer = window.setInterval(() => setNow(serverClock(anchor.current.server, anchor.current.mono, performance.now())), 500); return () => clearInterval(timer); }, []);
  return now;
}
function ErrorNotice({ error, retry }: { error: unknown; retry?: () => void }) { return <div className="eg-error" role="alert"><AlertCircle size={19} /><div>{errorText(error)}</div>{retry && <button className="eg-button eg-button-small" onClick={retry}>Try again</button>}</div>; }
function Loading() { return <div className="eg-loading" role="status"><Loader2 className="eg-spin" size={22} />Opening ExamGrid…</div>; }
function Phase({ phase }: { phase: string }) { return <span className={'eg-phase eg-phase-' + phase.toLowerCase()}>{phase === 'LIVE' && <span />}{phase === 'ENDED' ? 'Ended' : phase[0] + phase.slice(1).toLowerCase()}</span>; }
function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="eg-modal" onCancel={event => { event.preventDefault(); onClose(); }} aria-label={title}><div className="eg-modal-heading"><h2>{title}</h2><button className="eg-icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>{children}</dialog>;
}
async function copyText(text: string, message = 'Copied to clipboard.') { try { await navigator.clipboard.writeText(text); toast.success(message); } catch { toast.error('Copy was blocked by your browser. Select the link and copy it manually.'); } }
function ShareLink({ id, joinCode }: { id: string; joinCode?: string }) {
  const link = window.location.origin + '/examgrid/' + id;
  return <div className="eg-share-group">{joinCode && <div className="eg-share-code"><span>TEST CODE</span><strong>{joinCode}</strong><button className="eg-button eg-button-small" onClick={() => void copyText(joinCode, 'Test code copied.')}><Copy size={15} />Copy code</button></div>}<div className="eg-share"><input aria-label="Test invitation link" readOnly value={link} onFocus={e => e.currentTarget.select()} /><button className="eg-button" onClick={() => void copyText(link, 'Test link copied.')}><Copy size={15} />Copy link</button></div><p className="eg-share-note">Share this same link and code with every student. Each test has its own code.</p></div>;
}
function CreateTestLabel({ loading = false }: { loading?: boolean }) {
  return <><span className="eg-create-symbol" aria-hidden="true">{loading ? <Loader2 className="eg-spin" size={17} /> : <Plus size={17} strokeWidth={3} />}</span><span>Create test</span><ArrowRight className="eg-create-arrow" size={19} aria-hidden="true" /></>;
}
function JoinByCode() {
  const navigate = useNavigate(), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<unknown>();
  const joining = useRef(false);
  async function join() {
    if (joining.current || !code.trim()) return;
    joining.current = true; setBusy(true); setError(undefined);
    try { const result = await post<{ testId: string; attemptId: string }>('/exams/join-code', { code }); navigate('/app/examgrid/' + result.testId); }
    catch (failure) { setError(failure); }
    finally { joining.current = false; setBusy(false); }
  }
  return <section id="examgrid-join-code" tabIndex={-1} className="eg-join-code" aria-label="Join a test by code"><div><span className="eg-eyebrow"><LockKeyhole size={16} />HAVE AN INVITATION?</span><h2>Enter your test code</h2><p>Use the code shared by your teacher. Invite-only tests require your invited account.</p></div><form onSubmit={event => { event.preventDefault(); void join(); }}><label className="eg-field">Enter test code<input required autoComplete="off" spellCheck={false} autoCapitalize="characters" maxLength={16} placeholder="ABCD1234" value={code} onChange={event => setCode(event.target.value.toUpperCase())} /></label><button className="eg-button eg-primary" type="submit" disabled={busy || !code.trim()}>{busy ? <Loader2 className="eg-spin" size={16} /> : <ArrowRight size={16} />}{busy ? 'Joining…' : 'Join test'}</button></form>{!!error && <ErrorNotice error={error} />}</section>;
}

export function ExamGrid() {
  const navigate = useNavigate(), [filter, setFilter] = useState('ALL'), [create, setCreate] = useState(false), [accessRequired, setAccessRequired] = useState(false);
  const catalog = useQuery({ queryKey: ['examgrid'], queryFn: () => api<{ canCreate: boolean; tests: ManagedTest[]; serverNow: number }>('/exams'), refetchInterval: 30000 });
  const creatorAccessUnavailable = catalog.isPending || catalog.isError || !catalog.data;
  function openCreate() {
    if (creatorAccessUnavailable) return;
    if (catalog.data?.canCreate) setCreate(true);
    else setAccessRequired(true);
  }
  const now = useServerNow(catalog.data?.serverNow, catalog.dataUpdatedAt);
  const tests = catalog.data?.tests ?? [];
  const shown = tests.filter(test => filter === 'ALL' || (filter === 'MINE' ? canManage(test) : examPhase(test, now) === filter));
  return <div className="exam-grid eg-catalog">
    <FeatureBanner feature="examgrid" />
    <nav className="eg-catalog-actions" aria-label="ExamGrid actions">
      <div><strong>Join a test</strong><p>Use the link or code shared by your teacher.</p></div>
      <div className="eg-catalog-action-buttons">
        <a className="eg-button" href="#examgrid-join-code"><ArrowRight size={17} aria-hidden="true" />Join a test</a>
        <button type="button" className="eg-button eg-primary eg-create-cta" onClick={openCreate} disabled={creatorAccessUnavailable} aria-busy={catalog.isPending} aria-describedby={creatorAccessUnavailable ? 'examgrid-creator-access-status' : undefined}><CreateTestLabel loading={catalog.isPending} /></button>
      </div>
      {creatorAccessUnavailable && <div className="eg-catalog-access-status"><span id="examgrid-creator-access-status" role="status">{catalog.isError ? 'Could not check creator access. Refresh to try again.' : 'Checking creator access…'}</span>{catalog.isError && <button type="button" className="eg-text-button" disabled={catalog.isFetching} onClick={() => void catalog.refetch()}><RefreshCw size={14} aria-hidden="true" />{catalog.isFetching ? 'Refreshing…' : 'Refresh access'}</button>}</div>}
    </nav>
    <JoinByCode />
    <header className="eg-hero"><div><span className="eg-eyebrow"><LayoutGrid size={17} />SKILLNEX EXAMGRID</span><h1>One start.<br /><em>Every mind in motion.</em></h1><p>Your next test, all in one place. Join the room, follow the clock, and let your work speak.</p><div className="eg-hero-chips"><span><CalendarDays size={15} />Scheduled tests</span><span><Code2 size={15} />MCQ + coding</span><span><Radio size={15} />Live progress</span></div></div><aside className="eg-hero-card"><span className="eg-eyebrow">YOUR TEST DESK</span><strong>{tests.filter(test => ['UPCOMING', 'LIVE'].includes(examPhase(test, now))).length}</strong><p>upcoming & live tests</p><span className="eg-subtle">{catalog.data?.canCreate ? 'Create a test above, or manage your tests below.' : 'Tests shared with you appear here.'}</span></aside></header>
    <section className="eg-catalog-section"><div className="eg-section-heading"><div><h2>Your test calendar</h2><p>Times shown in {timezone}.</p></div><button className="eg-icon-button" aria-label="Refresh tests" onClick={() => void catalog.refetch()}><RefreshCw size={18} /></button></div><div className="eg-tabs" aria-label="Filter tests">{[['ALL', 'All tests'], ['UPCOMING', 'Upcoming'], ['LIVE', 'Live now'], ['ENDED', 'Completed'], ...(catalog.data?.canCreate ? [['MINE', 'Created by me']] : [])].map(([value, label]) => <button key={value} aria-pressed={filter === value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div>
      {catalog.isLoading ? <Loading /> : catalog.error ? <ErrorNotice error={catalog.error} retry={() => void catalog.refetch()} /> : shown.length ? <div className="eg-test-grid">{shown.map(test => { const phase = examPhase(test, now); return <article className="eg-test-card" key={test.id}><div className="eg-card-top"><Phase phase={phase} /><span className="eg-subtle">{test.visibility === 'INVITE' ? <><LockKeyhole size={13} />Invite only</> : 'Open test'}</span></div><h3>{test.title}</h3><p className="eg-card-author">By {test.creatorName || 'your test creator'}</p><div className="eg-test-meta"><span><CalendarDays size={16} />{phase === 'DRAFT' && test.lobbyMinutes ? `${test.lobbyMinutes}-minute joining window after Publish` : dateText(test.startAt)}</span><span><Clock3 size={16} />{Math.round((test.endAt - test.startAt) / 60000)} minutes</span><span><ClipboardList size={16} />{test.questionCount} questions · {test.maxScore} points</span></div><div className="eg-card-footer"><span>{phase === 'UPCOMING' ? 'Starts in ' + clockText(test.startAt - now) : phase === 'LIVE' ? (test.lobbyMinutes ? 'Joining closed · ' : 'Ends in ') + clockText(test.endAt - now) : test.resultsPublished ? 'Results released' : phase === 'DRAFT' ? 'Ready when you are' : 'Results not released'}</span><Link className="eg-button eg-button-small" to={'/app/examgrid/' + test.id + (canManage(test) ? '/manage' : '')}>{canManage(test) ? 'Manage' : phase === 'ENDED' ? 'View test' : 'Open room'}<ArrowRight size={15} /></Link></div></article>; })}</div> : <div className="eg-empty"><CalendarDays size={34} /><h3>No tests here yet.</h3><p>{catalog.data?.canCreate ? 'Create a scheduled test and share it with your students.' : 'Your teacher can share a test link or invite your account email.'}</p>{catalog.data?.canCreate && <button className="eg-button eg-primary eg-create-cta" aria-label="Create your first test" onClick={() => setCreate(true)}><CreateTestLabel /></button>}</div>}
    </section>{create && <CreateExam onClose={() => setCreate(false)} onCreated={id => navigate('/app/examgrid/' + id + '/manage')} />}
    {accessRequired && <Modal title="Creator access required" onClose={() => setAccessRequired(false)}><div className="eg-confirm eg-creator-access"><p>Approved faculty and administrator accounts can create tests. Sign in with your creator account to create and share a test. If creator access was just enabled for this account, sign in again to update your access.</p><footer><button type="button" className="eg-button" onClick={() => setAccessRequired(false)}>Close</button><Link className="eg-button eg-primary" to="/login">Sign in with creator account<ArrowRight size={16} aria-hidden="true" /></Link></footer></div></Modal>}
  </div>;
}

function CreateExam({ onClose, onCreated, initial, initialQuestions = [] }: { onClose: () => void; onCreated: (id: string) => void; initial?: ExamTest; initialQuestions?: ExamQuestion[] }) {
  const [title, setTitle] = useState(initial?.title ?? ''), [instructions, setInstructions] = useState(initial?.instructions ?? 'Read every question carefully. Your answers are saved as you work. Submit before the shared deadline.');
  const [start, setStart] = useState(localDateInput(initial?.startAt ?? Date.now() + 3600000));
  const [lobbyMinutes, setLobbyMinutes] = useState<LobbyMinutes>(initialLobbyMinutes(initial));
  const [durationMinutes, setDurationMinutes] = useState(initial ? Math.max(1, Math.round((initial.endAt - initial.startAt) / 60000)) : 60);
  const relativeAnchor = useRef(initial ? initial.startAt - (initial.lobbyMinutes ?? 0) * 60000 : Date.now());
  const [visibility, setVisibility] = useState<'OPEN' | 'INVITE'>(initial?.visibility ?? 'OPEN'), [capacity, setCapacity] = useState(initial?.maxParticipants ?? 100);
  const [browserChecks, setBrowserChecks] = useState(initial?.browserChecks ?? false);
  const [emails, setEmails] = useState(initial?.inviteEmails?.join('\n') ?? ''), [kind, setKind] = useState<ExamKind>('MCQ'), [search, setSearch] = useState(''), [term, setTerm] = useState(''), [page, setPage] = useState(0);
  const [selected, setSelected] = useState<SelectedQuestion[]>(initialQuestions.map(q => ({ key: q.id || crypto.randomUUID(), kind: q.kind, ...(q.custom ? { custom: q.custom } : { bankId: q.bankId ?? undefined }), points: q.points, title: q.title })));
  const [source, setSource] = useState<'BANK' | 'CUSTOM'>('BANK'), [editingKey, setEditingKey] = useState<string | null>(null), [authorVersion, setAuthorVersion] = useState(0), [customDirty, setCustomDirty] = useState(false);
  const editing = selected.find(question => question.key === editingKey);
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>();
  const identity = useRef({ fingerprint: '', key: '' });
  useEffect(() => { const timer = setTimeout(() => { setTerm(search); setPage(0); }, 250); return () => clearTimeout(timer); }, [search]);
  const bank = useQuery({ queryKey: ['examgrid-bank', kind, term, page], queryFn: () => api<{ items: BankItem[]; total: number; pageSize?: number }>('/exams/bank?kind=' + kind + '&search=' + encodeURIComponent(term) + '&page=' + page), enabled: source === 'BANK' });
  const mcqs = selected.filter(q => q.kind === 'MCQ').length, codes = selected.length - mcqs;
  async function save() {
    setError(undefined);
    if (customDirty) { setError(new Error('A question is still being edited. Choose Add question / Update question, or cancel that question before saving the test.')); return; }
    let startAt: number, endAt: number;
    try { ({ startAt, endAt } = buildExamSchedule({ lobbyMinutes, durationMinutes, scheduledStartAt: new Date(start).getTime(), now: lobbyMinutes ? relativeAnchor.current : Date.now() })); }
    catch (failure) { setError(failure); return; }
    if (!title.trim()) { setError(new Error('Give your test a title.')); return; }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) { setError(new Error('Choose a participant capacity from 1 to 100. This is a maximum, not a minimum attendance requirement.')); return; }
    if (!selected.length) { setError(new Error('Choose at least one question.')); return; }
    if (selected.reduce((sum, question) => sum + customTextSize(question.custom), 0) > 250000) { setError(new Error('Custom question content exceeds 250,000 characters for this test. Shorten the statements or test data.')); return; }
    const inviteEmails = [...new Set(emails.split(/[\s,;]+/).map(value => value.trim().toLowerCase()).filter(Boolean))];
    if (visibility === 'INVITE' && !inviteEmails.length) { setError(new Error('Add the email addresses of students you want to invite.')); return; }
    const body = { title: title.trim(), instructions: instructions.trim(), startAt, endAt, lobbyMinutes, visibility, browserChecks, maxParticipants: capacity, inviteEmails: visibility === 'INVITE' ? inviteEmails : [], questions: selected.map(question => question.custom ? { kind: question.kind, points: question.points, custom: question.custom } : { kind: question.kind, bankId: question.bankId, points: question.points }) };
    const fingerprint = JSON.stringify(body); if (identity.current.fingerprint !== fingerprint) identity.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    try { const result = await (initial ? put<{ id: string }>('/exams/tests/' + initial.id, { ...body, requestKey: identity.current.key }) : post<{ id: string }>('/exams/tests', { ...body, requestKey: identity.current.key })); toast.success('Draft saved. Review it before publishing.'); onCreated(result.id || initial!.id); }
    catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  function select(item: BankItem) { const bankId = item.bankId ?? item.id; if (selected.some(q => q.kind === kind && q.bankId === bankId)) setSelected(rows => rows.filter(q => q.kind !== kind || q.bankId !== bankId)); else if ((kind === 'MCQ' ? mcqs >= 100 : codes >= 10)) toast.error('A test can contain up to 100 MCQs and 10 coding questions.'); else setSelected(rows => [...rows, { key: crypto.randomUUID(), kind, bankId, points: item.recommendedPoints ?? recommendedPoints(kind, item.difficulty), title: item.title }]); }
  function mayDiscardQuestion() { return !customDirty || window.confirm('Discard the changes in the question editor? Questions already added to your test will remain.'); }
  function switchSource(next: 'BANK' | 'CUSTOM') { if (next === source || !mayDiscardQuestion()) return; setSource(next); setEditingKey(null); setCustomDirty(false); setAuthorVersion(value => value + 1); }
  function editCustom(question: SelectedQuestion) { if (!mayDiscardQuestion()) return; setEditingKey(question.key); setKind(question.kind); setSource('CUSTOM'); setCustomDirty(false); setAuthorVersion(value => value + 1); }
  function saveCustom(custom: CustomQuestion) {
    const customKind = editing?.kind ?? kind;
    if (!editing && (customKind === 'MCQ' ? mcqs >= 100 : codes >= 10)) { toast.error('A test can contain up to 100 MCQs and 10 coding questions.'); return; }
    const question: SelectedQuestion = { key: editing?.key ?? crypto.randomUUID(), kind: customKind, title: custom.title, custom, points: editing?.points ?? recommendedPoints(customKind, custom.difficulty) };
    setSelected(rows => editing ? rows.map(row => row.key === editing.key ? question : row) : [...rows, question]);
    setCustomDirty(false); setEditingKey(null); setSource('BANK'); setAuthorVersion(value => value + 1); setError(undefined);
  }
  return <Modal title={initial ? 'Edit your test draft' : 'Create a scheduled test'} onClose={() => { if (!busy && mayDiscardQuestion()) onClose(); }}><form className="eg-create" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="eg-form-grid">
      <label className="eg-field eg-wide">Test title<input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} placeholder="Placement readiness · Round 1" /></label>
      <fieldset className="eg-schedule-modes eg-wide"><legend>How should the test start?</legend><div><label className={lobbyMinutes ? 'selected' : ''}><input type="radio" name="exam-start-mode" aria-label="Joining countdown" checked={lobbyMinutes !== 0} onChange={() => setLobbyMinutes(10)} /><span><b>Joining countdown</b><small>Give students time to enter after you publish.</small></span></label><label className={!lobbyMinutes ? 'selected' : ''}><input type="radio" name="exam-start-mode" aria-label="Scheduled date and time" checked={lobbyMinutes === 0} onChange={() => setLobbyMinutes(0)} /><span><b>Scheduled date & time</b><small>Open the questions at a fixed future time.</small></span></label></div></fieldset>
      {lobbyMinutes ? (
        <label className="eg-field">Joining window<select aria-label="Joining window" value={lobbyMinutes} onChange={e => setLobbyMinutes(Number(e.target.value) as LobbyMinutes)}><option value={10}>10 minutes after Publish</option><option value={15}>15 minutes after Publish</option></select></label>
      ) : (
        <label className="eg-field">Starts at<input required type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label>
      )}
      <label className="eg-field">Exam duration (minutes)<input aria-label="Exam duration (minutes)" required type="number" min={1} max={240} step={1} value={durationMinutes} onChange={e => setDurationMinutes(Number(e.target.value))} /><small>1–240 minutes of answering time, separate from the joining window.</small></label>
      <p className="eg-form-help eg-wide">{lobbyMinutes ? `Publishing starts the ${lobbyMinutes}-minute joining countdown. Questions stay locked until it ends, new admissions close when it ends, then registered students get the same ${durationMinutes || 0}-minute exam window. Saving a draft does not start the countdown.` : `${timezone} · Everyone shares the same start and deadline. Late arrivals receive only the remaining exam time.`}</p>
      <label className="eg-field">Who can join?<select value={visibility} onChange={e => setVisibility(e.target.value as 'OPEN' | 'INVITE')}><option value="OPEN">Anyone with the test code · no login</option><option value="INVITE">Invited SkillNex accounts · login required</option></select></label>
      <label className="eg-field">Maximum participants<input aria-label="Maximum participants" type="number" min={1} max={100} step={1} required value={capacity} onChange={e => setCapacity(Number(e.target.value))} /><small>Maximum capacity only. The test starts on time even with one participant; no minimum attendance is required.</small></label>
      {visibility === 'INVITE' && <label className="eg-field eg-wide">Student emails<textarea rows={3} value={emails} onChange={e => setEmails(e.target.value)} placeholder={'student1@college.edu\nstudent2@college.edu'} /><small>One per line, or separated with commas. Students must sign in with their invited account.</small></label>}
      <label className="eg-field eg-wide">Instructions<textarea rows={3} maxLength={5000} value={instructions} onChange={e => setInstructions(e.target.value)} /></label>
    </div>
    <label className="eg-browser-choice"><input type="checkbox" checked={browserChecks} onChange={e => setBrowserChecks(e.target.checked)} /><span><b>Offer browser exam mode</b><small>Fullscreen and focus signals, with optional local camera/microphone checks. No recordings are sent. These signals are not proof of misconduct.</small></span></label>
    <p className="eg-form-help">Default points by difficulty: MCQs 1 / 2 / 3 and coding 10 / 20 / 30 for Easy / Medium / Hard. You can change each question’s points.</p>
    <div className="eg-section-heading"><div><h3>Build your question set</h3><p>Choose existing practice questions or write your own. Practice-bank questions are not confidential.</p></div><span className="eg-selection-count">{mcqs} MCQ · {codes} coding</span></div>
    <div className="eg-source-switch" aria-label="Question source"><button type="button" className={source === 'BANK' ? 'active' : ''} aria-pressed={source === 'BANK'} onClick={() => switchSource('BANK')}>Question bank</button><button type="button" className={source === 'CUSTOM' ? 'active' : ''} aria-pressed={source === 'CUSTOM'} onClick={() => switchSource('CUSTOM')}>Write my own</button></div>
    {source === 'CUSTOM' && <><div className="eg-tabs" aria-label="Custom question type">{(['MCQ', 'CODE'] as const).map(questionKind => <button type="button" key={questionKind} disabled={!!editing} className={kind === questionKind ? 'active' : ''} onClick={() => { if (kind !== questionKind && mayDiscardQuestion()) { setKind(questionKind); setCustomDirty(false); setAuthorVersion(value => value + 1); } }}>{questionKind === 'MCQ' ? 'MCQ question' : 'Coding question'}</button>)}</div><CustomQuestionEditor key={(editingKey ?? 'new-' + kind) + '-' + authorVersion} kind={editing?.kind ?? kind} initial={editing?.custom} onDirtyChange={setCustomDirty} onSave={saveCustom} onCancel={() => { if (mayDiscardQuestion()) { setSource('BANK'); setEditingKey(null); setCustomDirty(false); } }} /></>}
    <div hidden={source !== 'BANK'}>
    <div className="eg-bank-controls"><div className="eg-tabs"><button type="button" className={kind === 'MCQ' ? 'active' : ''} onClick={() => { setKind('MCQ'); setPage(0); }}>MCQs</button><button type="button" className={kind === 'CODE' ? 'active' : ''} onClick={() => { setKind('CODE'); setPage(0); }}>Coding</button></div><label className="eg-search"><Search size={16} /><input aria-label="Search question bank" placeholder="Search title or topic…" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
    {bank.error ? <ErrorNotice error={bank.error} retry={() => void bank.refetch()} /> : <div className="eg-bank-list" aria-busy={bank.isFetching}>{bank.isLoading ? <Loading /> : (bank.data?.items ?? []).map(item => { const picked = selected.some(q => q.kind === kind && q.bankId === (item.bankId ?? item.id)); return <label key={item.id} className={'eg-bank-item' + (picked ? ' selected' : '')}><input type="checkbox" checked={picked} onChange={() => select(item)} /><span><b>{item.title}</b><small>{item.topic || item.category} · {item.difficulty}</small></span><span className="eg-kind">{kind === 'MCQ' ? 'MCQ' : 'Code'}</span></label>; })}{!bank.isLoading && !bank.data?.items.length && <p className="eg-muted">No matching questions. Try a different search.</p>}</div>}
    <div className="eg-pagination"><button type="button" className="eg-button eg-button-small" disabled={page === 0 || bank.isFetching} onClick={() => setPage(p => p - 1)}><ChevronLeft size={15} />Previous</button><span>Page {page + 1} · {bank.data?.total ?? 0} questions</span><button type="button" className="eg-button eg-button-small" disabled={!bank.data || (page + 1) * (bank.data.pageSize ?? 20) >= bank.data.total || bank.isFetching} onClick={() => setPage(p => p + 1)}>Next<ChevronRight size={15} /></button></div>
    </div>
    {selected.length > 0 && <details className="eg-selected" open><summary>Selected questions · {selected.reduce((sum, q) => sum + q.points, 0)} points</summary><div>{selected.map((q, index) => <div className="eg-selected-entry" key={q.key}><div className="eg-selected-row"><span className="eg-selected-title">{index + 1}. {q.title}<small>{q.custom ? 'Your own question' : 'Question bank'} · {q.kind === 'MCQ' ? 'MCQ' : 'Coding'}{q.custom ? ' · ' + q.custom.difficulty : ''}</small></span><label>Points<input aria-label={'Points for ' + q.title} type="number" min={1} max={100} required value={q.points} onChange={e => setSelected(rows => rows.map(row => row.key === q.key ? { ...row, points: Number(e.target.value) } : row))} /></label>{q.custom && <button type="button" className="eg-button eg-button-small" aria-label={'Edit ' + q.title} onClick={() => editCustom(q)}>Edit</button>}<button type="button" className="eg-icon-button" aria-label={'Remove ' + q.title} onClick={() => { if (q.key === editingKey && !mayDiscardQuestion()) return; setSelected(rows => rows.filter(row => row.key !== q.key)); if (q.key === editingKey) { setEditingKey(null); setCustomDirty(false); setAuthorVersion(value => value + 1); } }}><Trash2 size={15} /></button></div>{q.custom && <CustomQuestionPreview kind={q.kind} value={q.custom} />}</div>)}</div></details>}
    {!!error && <ErrorNotice error={error} />}<footer className="eg-modal-footer"><span>Save a draft first. Students see it only after publishing.</span><button type="submit" className="eg-button eg-primary" disabled={busy}>{busy ? <Loader2 className="eg-spin" size={17} /> : <Check size={17} />}{busy ? 'Saving draft…' : 'Save draft'}</button></footer>
  </form></Modal>;
}

export function ExamGridManage() {
  const { id = '' } = useParams(), client = useQueryClient();
  const [connected, setConnected] = useState(false), [search, setSearch] = useState(''), [statusFilter, setStatusFilter] = useState('ALL'), [busy, setBusy] = useState(''), [error, setError] = useState<unknown>(), [confirm, setConfirm] = useState<'publish' | 'cancel' | 'release-results' | null>(null), [edit, setEdit] = useState(false);
  const dashboard = useQuery({ queryKey: ['examgrid-dashboard', id], queryFn: () => api<ExamDashboard>('/exams/tests/' + id + '/dashboard'), refetchInterval: connected ? 30000 : 5000, refetchIntervalInBackground: false });
  const detail = useQuery({ queryKey: ['examgrid-detail', id], queryFn: () => api<TestDetail>('/exams/tests/' + id), enabled: edit });
  const now = useServerNow(dashboard.data?.serverNow, dashboard.dataUpdatedAt);
  useEffect(() => {
    if (!dashboard.data || typeof EventSource === 'undefined') return;
    const stream = new EventSource('/api/exams/tests/' + id + '/events', { withCredentials: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => { setConnected(true); if (timer) return; timer = setTimeout(() => { timer = undefined; void client.invalidateQueries({ queryKey: ['examgrid-dashboard', id] }); }, 1000); };
    stream.onopen = () => setConnected(true); stream.onerror = () => setConnected(false); stream.addEventListener('update', update);
    return () => { stream.close(); setConnected(false); if (timer) clearTimeout(timer); };
  }, [id, !!dashboard.data, client]);
  async function action(kind: string) { setBusy(kind); setError(undefined); try { await post('/exams/tests/' + id + '/' + kind); setConfirm(null); await client.invalidateQueries({ queryKey: ['examgrid-dashboard', id] }); await client.invalidateQueries({ queryKey: ['examgrid'] }); toast.success(kind === 'publish' ? 'Test published.' : kind === 'cancel' ? 'Test cancelled.' : 'Results released to students.'); } catch (failure) { setError(failure); } finally { setBusy(''); } }
  async function retry(idToRetry: string) { setBusy(idToRetry); setError(undefined); try { await post('/exams/jobs/' + idToRetry + '/retry'); await dashboard.refetch(); toast.success('Saved code queued for another check.'); } catch (failure) { setError(failure); } finally { setBusy(''); } }
  function exportResults() { if (!dashboard.data) return; const url = URL.createObjectURL(new Blob([participantCsv(dashboard.data.participants)], { type: 'text/csv;charset=utf-8' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'examgrid-results.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  if (dashboard.isLoading) return <div className="exam-grid"><Loading /></div>;
  if (dashboard.error || !dashboard.data) return <div className="exam-grid"><Link className="eg-back" to="/app/examgrid"><ArrowLeft size={16} />Back to ExamGrid</Link><ErrorNotice error={dashboard.error} retry={() => void dashboard.refetch()} /></div>;
  const { test, stats, participants } = dashboard.data, phase = examPhase(test, now);
  const shown = [...participants].sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name)).filter(p => (statusFilter === 'ALL' || p.status === statusFilter) && [p.name, p.email, p.rollNumber, p.college, p.branch || p.course].join(' ').toLowerCase().includes(search.toLowerCase()));
  const failed = [...(dashboard.data.failedJobs ?? []), ...participants.flatMap(p => ((p as typeof p & { jobs?: ExamJob[] }).jobs ?? []).filter(job => job.status === 'ERROR').map(job => ({ id: job.id, name: p.name, message: job.message || job.errorMessage })))];
  return <div className="exam-grid eg-manage"><Link className="eg-back" to="/app/examgrid"><ArrowLeft size={16} />Back to ExamGrid</Link><header className="eg-manage-header"><div><span className="eg-eyebrow"><Radio size={16} />CREATOR CONTROL ROOM</span><h1>{test.title}</h1><div className="eg-inline"><Phase phase={phase} /><span className="eg-live-indicator"><i className={connected ? 'connected' : ''} />{connected ? 'Live updates connected' : 'Refreshing automatically'}</span></div></div><div className="eg-header-actions">{phase === 'DRAFT' && <><button className="eg-button" onClick={() => setEdit(true)}>Edit draft</button><button className="eg-button eg-primary" onClick={() => setConfirm('publish')}><Send size={16} />Publish test</button></>}{phase === 'ENDED' && !test.resultsPublished && <button className="eg-button eg-primary" disabled={!!stats.gradingPending || stats.active > 0} title={stats.gradingPending || stats.active > 0 ? 'Wait for all attempts and code checks to finish.' : undefined} onClick={() => setConfirm('release-results')}><Eye size={16} />Release results</button>}<button className="eg-button" onClick={exportResults}><Download size={16} />Export CSV</button>{!['ENDED', 'CANCELLED'].includes(phase) && <button className="eg-button eg-danger" onClick={() => setConfirm('cancel')}>Cancel test</button>}</div></header>
    <div className="eg-schedule-strip">{phase === 'DRAFT' && test.lobbyMinutes ? <><span><CalendarDays size={16} /><b>Joining window</b>{test.lobbyMinutes} minutes from Publish</span><span><Clock3 size={16} /><b>Exam duration</b>{Math.round((test.endAt - test.startAt) / 60000)} minutes after the joining window</span></> : <><span><CalendarDays size={16} /><b>Questions open</b>{dateText(test.startAt)}</span><span><Clock3 size={16} /><b>Deadline</b>{dateText(test.endAt)}</span></>}<span>{test.questionCount} questions · {test.maxScore} points</span><span>Up to {test.maxParticipants} participants · no minimum attendance</span><span>{timezone}</span></div><ShareLink id={id} joinCode={test.joinCode} />
    {phase === 'DRAFT' && <div className="eg-notice"><BookOpen size={19} /><span>This draft is private. Publishing locks the questions and schedule, and makes the test available to its audience.</span></div>}{!!error && <ErrorNotice error={error} />}
    <div className="eg-stat-grid">{[[Users, 'Joined', stats.joined], [Play, 'Taking the test', stats.active], [CheckCircle2, 'Submitted', stats.submitted], [Code2, 'Being graded', stats.gradingPending]].map(([Icon, label, count], index) => { const StatIcon = Icon as typeof Users; return <article className={'eg-stat eg-stat-' + index} key={String(label)}><StatIcon size={20} /><strong>{Number(count) || 0}</strong><span>{String(label)}</span></article>; })}</div>
    <section className="eg-panel"><div className="eg-section-heading"><div><h2>Live participant activity</h2><p>Marks appear after submission. Coding marks finish updating when checking completes.</p></div><button className="eg-icon-button" aria-label="Refresh participant activity" onClick={() => void dashboard.refetch()}><RefreshCw size={18} /></button></div><div className="eg-participant-controls"><label className="eg-search"><Search size={16} /><input placeholder="Find a student…" aria-label="Search participants" value={search} onChange={e => setSearch(e.target.value)} /></label><select aria-label="Filter participant status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="ALL">All participants</option><option value="WAITING">Waiting</option><option value="ACTIVE">Taking the test</option><option value="SUBMITTED">Submitted</option></select><span className="eg-subtle">Updated {new Date(dashboard.dataUpdatedAt).toLocaleTimeString()}</span></div>
      {dashboard.data.rankingsFinal && (dashboard.data.winners?.length ?? 0) > 0 && <div className="eg-winner-panel"><Trophy size={25} /><div><span className="eg-eyebrow">{dashboard.data.winners!.length > 1 ? 'SHARED FIRST PLACE' : 'TEST WINNER'}</span><h3>{dashboard.data.winners!.map(winner => winner.name).join(' · ')}</h3><p>{dashboard.data.winners!.map(winner => 'Roll ' + winner.rollNumber + ' — ' + winner.score + ' points').join(' · ')}</p></div></div>}
      <p className="eg-form-help">{dashboard.data.rankingsFinal ? 'Final ranks. Equal scores share the same rank.' : 'Ranks remain provisional until the deadline passes and all coding checks finish. Unfinished checks are not ranked.'}</p>
      <div className="eg-table-wrap"><table className="eg-table"><thead><tr><th>Rank</th><th>Student</th><th>Status</th><th>Answered</th><th>Points</th><th>Submitted</th></tr></thead><tbody>
        {shown.map(p => <tr key={p.attemptId}>
          <td><span className={'eg-rank' + (dashboard.data.rankingsFinal && p.rank === 1 ? ' winner' : '')}>{p.rank ? '#' + p.rank : '—'}</span></td>
          <td><b>{p.name}</b><small>{p.email}</small><small>Roll: {p.rollNumber || 'Not supplied'}</small>{(p.college || p.branch || p.course) && <small>{[p.college, p.branch || p.course].filter(Boolean).join(' · ')}</small>}{p.guest && <small>Guest details · not identity verified</small>}
            {p.integrity && <details className="eg-integrity"><summary>Browser check signals</summary><dl><dt>Focus changes</dt><dd>{p.integrity.focusLosses}</dd><dt>Fullscreen exits</dt><dd>{p.integrity.fullscreenExits}</dd><dt>Clipboard attempts blocked</dt><dd>{p.integrity.clipboardBlocks}</dd><dt>Camera last reported</dt><dd>{p.integrity.cameraState}</dd><dt>Microphone last reported</dt><dd>{p.integrity.microphoneState}</dd></dl><small>{p.integrity.lastChecked ? 'Last report ' + dateText(p.integrity.lastChecked) : 'No browser reports yet'}</small><small>Local checks only. These signals are not recordings or proof of misconduct.</small></details>}
          </td>
          <td><span className={'eg-participant-status eg-status-' + p.status.toLowerCase()}>{p.status === 'WAITING' ? (phase === 'ENDED' ? 'Did not start' : 'Waiting room') : p.status === 'ACTIVE' ? 'Taking test' : p.gradingPending ? 'Checking code' : 'Submitted'}</span>{p.status === 'ACTIVE' && now - p.lastSeen > 75000 && <small className="eg-stale">Connection not confirmed · last seen {dateText(p.lastSeen)}</small>}</td>
          <td><div className="eg-progress"><span>{p.answered}/{p.total}</span><progress max={Math.max(1, p.total)} value={p.answered} aria-label={p.name + ' answered questions'} /></div></td>
          <td>{p.status === 'SUBMITTED' ? <><b>{p.score ?? 0}/{p.maxScore}</b>{!!p.gradingPending && <small>Provisional · checking code</small>}</> : <span className="eg-muted">Pending</span>}</td>
          <td>{p.submittedAt ? new Date(p.submittedAt).toLocaleTimeString() : '—'}</td>
        </tr>)}
        {!shown.length && <tr><td colSpan={6}><div className="eg-empty eg-empty-small"><Users size={26} /><p>{participants.length ? 'No matching students.' : 'Students will appear here when they join.'}</p></div></td></tr>}
      </tbody></table></div>
    </section>{failed.length > 0 && <section className="eg-panel eg-retry-panel"><h2>Checks that need another try</h2><p>A runner error is not a wrong answer. Retry the saved submission without changing the student’s code.</p>{failed.map(job => <div key={job.id}><span><b>{job.name || 'Coding submission'}</b><small>{job.message || 'The code runner could not finish this check.'}</small></span><button className="eg-button eg-button-small" disabled={!!busy} onClick={() => void retry(job.id)}>{busy === job.id ? 'Queuing…' : 'Retry check'}</button></div>)}</section>}
    <p className="eg-footnote">Only you and authorized administrators can view this dashboard. A missing heartbeat can mean a connection interruption; it is not a cheating verdict.</p>
    {confirm && <Modal title={confirm === 'publish' ? 'Publish this test?' : confirm === 'cancel' ? 'Cancel this test?' : 'Release the results?'} onClose={() => { if (!busy) setConfirm(null); }}><div className="eg-confirm"><p>{confirm === 'publish' ? (test.lobbyMinutes ? `Publishing starts the ${test.lobbyMinutes}-minute joining window now. New admissions close and questions open when it ends, followed by ${Math.round((test.endAt - test.startAt) / 60000)} minutes of exam time. Students who joined in time can reconnect. There is no minimum attendance requirement, and publishing again will not restart the clock.` : 'The questions and schedule will be locked. Students can join the waiting room, and the questions open at the scheduled time even if only one student joins.') : confirm === 'cancel' ? 'Students will no longer be able to continue this test. Their saved work remains in your records.' : 'Students will be able to view their final marks and answer explanations. All submitted coding checks must finish successfully before results can be released.'}</p>{!!error && <ErrorNotice error={error} />}<footer><button className="eg-button" disabled={!!busy} onClick={() => setConfirm(null)}>Go back</button><button className={'eg-button ' + (confirm === 'cancel' ? 'eg-danger' : 'eg-primary')} disabled={!!busy} onClick={() => void action(confirm)}>{busy ? 'Working…' : confirm === 'publish' ? 'Publish test' : confirm === 'cancel' ? 'Cancel test' : 'Release results'}</button></footer></div></Modal>}
    {edit && (detail.isLoading ? <Modal title="Loading your draft" onClose={() => setEdit(false)}><Loading /></Modal> : detail.data ? <CreateExam initial={{ ...detail.data.test, inviteEmails: detail.data.inviteEmails }} initialQuestions={detail.data.questions} onClose={() => setEdit(false)} onCreated={() => { setEdit(false); void dashboard.refetch(); void client.invalidateQueries({ queryKey: ['examgrid-detail', id] }); }} /> : <Modal title="Could not load draft" onClose={() => setEdit(false)}><ErrorNotice error={detail.error} retry={() => void detail.refetch()} /></Modal>)}
  </div>;
}

export function ExamGridRoom() {
  const { id = '' } = useParams(), client = useQueryClient();
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>();
  const [rollNumber, setRollNumber] = useState(''), [college, setCollege] = useState(''), [course, setCourse] = useState(''), [fullscreenConsent, setFullscreenConsent] = useState(false);
  const autoStart = useRef(''), entering = useRef(false);
  const detail = useQuery({ queryKey: ['examgrid-detail', id], queryFn: () => api<TestDetail>('/exams/tests/' + id), refetchInterval: 30000 });
  const now = useServerNow(detail.data?.serverNow, detail.dataUpdatedAt);
  const attemptId = detail.data?.attempt?.id;
  const session = useQuery({ queryKey: ['examgrid-attempt', attemptId], queryFn: () => api<ExamSnapshot>('/exams/attempts/' + attemptId), enabled: !!attemptId && detail.data?.attempt?.status !== 'WAITING', refetchOnWindowFocus: true,
    refetchInterval: query => { const data = query.state.data; return data?.jobs.some(job => ['QUEUED', 'RUNNING'].includes(job.status)) ? 4500 : data?.attempt.status === 'SUBMITTED' ? 15000 : false; }, refetchIntervalInBackground: false });
  useEffect(() => {
    if (attemptId && detail.data?.test.status === 'CANCELLED') void session.refetch();
  }, [attemptId, detail.data?.test.status]);
  async function enter(startTest: boolean, automatic = false) {
    if (entering.current) return;
    if (!detail.data?.attempt && !rollNumber.trim()) { setError(new Error('Enter your roll number before joining this test.')); return; }
    entering.current = true;
    setBusy(true); setError(undefined);
    if (startTest && !automatic && detail.data?.test.browserChecks && fullscreenConsent && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => toast.info('You can enter fullscreen from the test toolbar.'));
    try {
      let joined = detail.data?.attempt;
      if (!joined) {
        joined = await post<ExamAttempt>('/exams/tests/' + id + '/join', { rollNumber: rollNumber.trim(), college: college.trim(), course: course.trim() });
        client.setQueryData<TestDetail>(['examgrid-detail', id], previous => previous ? { ...previous, attempt: joined! } : previous);
      }
      const attempt = startTest ? await post<ExamAttempt>('/exams/tests/' + id + '/start') : joined;
      client.setQueryData<TestDetail>(['examgrid-detail', id], previous => previous ? { ...previous, attempt } : previous);
      await detail.refetch();
    }
    catch (failure) { setError(failure); } finally { entering.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (detail.data?.attempt?.status === 'WAITING' && examPhase(detail.data.test, now) === 'LIVE' && autoStart.current !== id && !busy) { autoStart.current = id; void enter(true, true); }
  }, [id, detail.data?.attempt?.status, detail.data?.test.startAt, now, busy]);
  if (detail.isLoading) return <div className="exam-grid"><Loading /></div>;
  if (detail.error || !detail.data) return <div className="exam-grid"><Link to="/app/examgrid" className="eg-back"><ArrowLeft size={16} />Back to ExamGrid</Link><ErrorNotice error={detail.error} retry={() => void detail.refetch()} /></div>;
  const { test, attempt } = detail.data, phase = examPhase(test, now);
  const registrationPanel = !attempt && (phase === 'UPCOMING' || phase === 'LIVE' && !test.lobbyMinutes) ? <div className="eg-registration"><h2>Your test details</h2><p>Your account name and email are shared with the creator. Enter your student details below.</p><div className="eg-form-grid"><label className="eg-field">Roll number<input required maxLength={40} value={rollNumber} onChange={e => setRollNumber(e.target.value.toUpperCase())} autoComplete="off" /></label><label className="eg-field">College (optional)<input maxLength={160} value={college} onChange={e => setCollege(e.target.value)} /></label><label className="eg-field eg-wide">Branch / course (optional)<input maxLength={120} value={course} onChange={e => setCourse(e.target.value)} /></label></div>{test.browserChecks && <label className="eg-browser-choice"><input type="checkbox" checked={fullscreenConsent} onChange={e => setFullscreenConsent(e.target.checked)} /><span><b>Open fullscreen when I start</b><small>This test reports focus and fullscreen changes. Camera and microphone checks are optional, stay on your device, and do not send recordings.</small></span></label>}</div> : attempt?.rollNumber ? <p className="eg-registration-summary">Registered as roll {attempt.rollNumber}{attempt.course ? ' · ' + attempt.course : ''}</p> : null;
  if (canManage(test)) return <div className="exam-grid"><div className="eg-empty"><ShieldCheck size={36} /><h1>{test.title}</h1><p>You created this test. Follow your students in the control room.</p><Link className="eg-button eg-primary" to={'/app/examgrid/' + id + '/manage'}>Open live dashboard<ArrowRight size={17} /></Link></div></div>;
  if (session.data && attempt?.status !== 'WAITING') return <ExamWorkspace key={session.data.attempt.id} snapshot={session.data} updatedAt={session.dataUpdatedAt} onUpdate={value => client.setQueryData(['examgrid-attempt', attemptId], value)} onRefresh={() => session.refetch()} />;
  if (attempt && attempt.status !== 'WAITING' && session.isLoading) return <div className="exam-grid"><Loading /></div>;
  return <div className="exam-grid eg-lobby"><Link to="/app/examgrid" className="eg-back"><ArrowLeft size={16} />Back to ExamGrid</Link><section className="eg-lobby-card"><span className="eg-eyebrow"><LayoutGrid size={17} />EXAMGRID · TEST ROOM</span><Phase phase={phase} /><h1>{test.title}</h1><p>Hosted by {test.creatorName || 'your test creator'}</p>{phase === 'UPCOMING' && <div className="eg-countdown"><span>{test.lobbyMinutes ? 'Joining window closes in' : 'Your test opens in'}</span><strong aria-label="Time until test starts">{clockText(test.startAt - now)}</strong><small>{dateText(test.startAt)} · {timezone}</small><small>{test.lobbyMinutes ? 'Join before this countdown ends. New admissions then close and questions unlock for registered students.' : 'Questions unlock at the scheduled start. Late arrivals receive only the remaining test time.'}</small></div>}{phase === 'LIVE' && <div className="eg-countdown"><span>Time remaining for everyone</span><strong>{clockText(test.endAt - now)}</strong><small>{test.lobbyMinutes ? 'Rejoining does not extend the deadline.' : 'Joining later does not extend the deadline.'}</small></div>}<div className="eg-lobby-facts"><span><ClipboardList size={18} /><b>{test.questionCount}</b>questions</span><span><Trophy size={18} /><b>{test.maxScore}</b>points</span><span><Clock3 size={18} /><b>{Math.round((test.endAt - test.startAt) / 60000)}</b>minutes</span></div>{registrationPanel}<div className="eg-instructions"><h2>Before you begin</h2><p>{test.instructions || 'Read each question carefully and submit before the deadline.'}</p><ul><li>Answers confirmed as saved can be restored after a refresh.</li><li>The clock keeps running if you lose your connection. Refreshing or rejoining does not restart it.</li><li>Coding supports Java, C++ and Python. Results are released by the creator after the test.</li></ul></div>{!!(error || session.error) && <ErrorNotice error={error || session.error} retry={() => attempt && attempt.status !== 'WAITING' ? void session.refetch() : void enter(phase === 'LIVE')} />}{phase === 'UPCOMING' ? attempt ? <div className="eg-ready"><CheckCircle2 size={20} /><div><b>You’re in the waiting room.</b><span>Keep this page open. Your test opens at the scheduled time.</span></div></div> : <button className="eg-button eg-primary eg-button-large" disabled={busy} onClick={() => void enter(false)}>{busy ? <Loader2 className="eg-spin" size={18} /> : <Users size={18} />}Join waiting room</button> : phase === 'LIVE' && (!test.lobbyMinutes || !!attempt) ? <button className="eg-button eg-primary eg-button-large" disabled={busy} onClick={() => void enter(true)}>{busy ? 'Opening your test…' : 'Start test'}<ArrowRight size={18} /></button> : <div className="eg-notice">{phase === 'CANCELLED' ? 'The creator cancelled this test. No new answers are being accepted.' : phase === 'DRAFT' ? 'This test has not been published yet.' : phase === 'LIVE' && test.lobbyMinutes && !attempt ? 'The joining window has closed. This test is now in progress; only students who joined before the countdown ended can enter.' : attempt ? 'The test has ended. This attempt was not started before the deadline.' : 'This test has ended. New attempts are closed.'}</div>}</section></div>;
}

export function ExamWorkspace({ snapshot, updatedAt, onUpdate, onRefresh, apiBase = '/exams', backTo = '/app/examgrid' }: { snapshot: ExamSnapshot; updatedAt: number; onUpdate: (value: ExamSnapshot) => void; onRefresh: () => Promise<unknown>; apiBase?: string; backTo?: string }) {
  const { test, attempt, questions } = snapshot;
  const now = useServerNow(snapshot.serverNow, updatedAt), secondsLeft = test.endAt - now;
  const [position, setPosition] = useState(0), [drafts, setDrafts] = useState<Record<string, ExamAnswer>>({}), [errors, setErrors] = useState<Record<string, unknown>>({}), [saving, setSaving] = useState<Record<string, boolean>>({}), [submitting, setSubmitting] = useState(false), [confirm, setConfirm] = useState(false), [globalError, setGlobalError] = useState<unknown>(), [runBusy, setRunBusy] = useState(false), [theme, setTheme] = useState(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  const draftsRef = useRef<Record<string, ExamAnswer>>({}), baseline = useRef<Record<string, ExamAnswer>>({}), inFlight = useRef<Partial<Record<string, Promise<boolean>>>>({}), identities = useRef<Record<string, { fingerprint: string; key: string }>>({}), codeVersions = useRef<Record<string, string>>({}), finalized = useRef(false), mounted = useRef(true), submissionLock = useRef(false), remaining = useRef(secondsLeft);
  remaining.current = secondsLeft;
  const conflicts = useRef<Record<string, boolean>>({});
  const saveFailures = useRef<Record<string, unknown>>({});
  const clipboard = useExamClipboard({ attemptId: attempt.id, apiBase, active: attempt.status === 'ACTIVE' && secondsLeft > 0 && test.status !== 'CANCELLED' });
  function draftKey(id: string) { return 'examgrid:draft:' + attempt.id + ':' + id; }
  function languageKey(id: string, language: ExamLanguage) { return 'examgrid:language:' + attempt.id + ':' + id + ':' + language; }
  function savedLanguage(id: string, language: ExamLanguage): string | null {
    try { return parseLanguageDraft(localStorage.getItem(languageKey(id, language)), language); } catch { return null; }
  }
  function bufferAnswer(id: string) {
    try {
      const answer = draftsRef.current[id], saved = baseline.current[id];
      if (!answer || !saved) return;
      if (!answerChanged(answer, saved)) localStorage.removeItem(draftKey(id));
      else localStorage.setItem(draftKey(id), JSON.stringify({ answer, baseRevision: saved.revision, savedAt: Date.now() }));
      if (questions.some(question => question.id === id && question.kind === 'CODE')) localStorage.setItem(languageKey(id, answer.language), JSON.stringify({ language: answer.language, code: answer.code, savedAt: Date.now() }));
    } catch { /* Server saving remains available if browser storage is full or disabled. */ }
  }
  const closed = attempt.status === 'SUBMITTED' || secondsLeft <= 0 || test.status === 'CANCELLED';
  const question = questions[Math.min(position, Math.max(0, questions.length - 1))];
  function publishDrafts(value: Record<string, ExamAnswer>) { draftsRef.current = value; if (mounted.current) setDrafts(value); }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')); observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => observer.disconnect(); }, []);
  useEffect(() => {
    if (attempt.status === 'SUBMITTED') {
      try {
        for (const q of questions) {
          const buffered = parseBufferedAnswer(localStorage.getItem(draftKey(q.id)), q.id);
          if (buffered && isBufferedAnswerConfirmed(buffered, snapshot.answers.find(answer => answer.questionId === q.id))) localStorage.removeItem(draftKey(q.id));
        }
      } catch { /* Unconfirmed browser copies are retained even after submission. */ }
      return;
    }
    const next = { ...draftsRef.current };
    const recoveredIds: string[] = [], conflictedIds: string[] = [];
    for (const q of questions) {
      const saved = snapshot.answers.find(answer => answer.questionId === q.id) ?? { questionId: q.id, choiceIndex: null, language: 'python' as const, code: '', marked: false, revision: 0 };
      const previous = baseline.current[q.id], draft = next[q.id];
      if (!draft) {
        baseline.current[q.id] = saved;
        let buffered = null;
        try { buffered = parseBufferedAnswer(localStorage.getItem(draftKey(q.id)), q.id); } catch { /* No recoverable local draft. */ }
        if (buffered && answerChanged(buffered.answer, saved)) {
          next[q.id] = { ...buffered.answer, revision: saved.revision };
          if (buffered.baseRevision !== saved.revision) {
            conflicts.current[q.id] = true;
            conflictedIds.push(q.id);
            setErrors(rows => ({ ...rows, [q.id]: new Error('A local draft was recovered, but a newer answer is saved on the server. Copy your local code before loading the saved answer. No local draft has overwritten it.') }));
          } else recoveredIds.push(q.id);
        } else next[q.id] = saved;
      }
      else if (!inFlight.current[q.id] && previous && saved.revision >= previous.revision && !answerChanged(draft, previous)) { next[q.id] = saved; baseline.current[q.id] = saved; }
      else if (!previous) baseline.current[q.id] = saved;
    }
    publishDrafts(next);
    if (conflictedIds.length) setGlobalError(new Error('Recovered local drafts conflict with saved answers for question(s) ' + conflictedIds.map(id => questions.findIndex(question => question.id === id) + 1).join(', ') + '. Open those questions to recover your copy or load the saved answer.'));
    if (recoveredIds.length) void saveRecoveredAnswers(recoveredIds);
  }, [snapshot.answers, questions, attempt.status]);
  function dirty(id: string) { const draft = draftsRef.current[id], saved = baseline.current[id]; return !!draft && !!saved && answerChanged(draft, saved); }
  async function saveAnswer(id: string): Promise<boolean> {
    if (conflicts.current[id]) return false;
    if (inFlight.current[id]) { const saved = await inFlight.current[id]; return saved && (!dirty(id) || saveAnswer(id)); }
    if (!dirty(id)) return true;
    if (attempt.status !== 'ACTIVE' || test.status === 'CANCELLED' || remaining.current <= 0) return false;
    const draft = { ...draftsRef.current[id], revision: baseline.current[id]?.revision ?? 0 };
    const fingerprint = JSON.stringify(draft); if (identities.current[id]?.fingerprint !== fingerprint) identities.current[id] = { fingerprint, key: crypto.randomUUID() };
    setSaving(values => ({ ...values, [id]: true })); setErrors(values => ({ ...values, [id]: undefined }));
    const work = (async () => {
      try {
        const saved = await put<ExamAnswer>(apiBase + '/attempts/' + attempt.id + '/answers', { ...draft, requestKey: identities.current[id].key });
        baseline.current[id] = saved;
        delete saveFailures.current[id];
        publishDrafts({ ...draftsRef.current, [id]: { ...draftsRef.current[id], revision: saved.revision } });
        bufferAnswer(id);
        return true;
      } catch (failure) { saveFailures.current[id] = failure; if (mounted.current) setErrors(values => ({ ...values, [id]: failure })); return false; }
      finally { delete inFlight.current[id]; if (mounted.current) setSaving(values => ({ ...values, [id]: false })); }
    })();
    inFlight.current[id] = work;
    return work;
  }
  async function saveAll(): Promise<boolean> {
    let complete = true;
    for (const q of questions) {
      let saved = await saveAnswer(q.id);
      if (saved && dirty(q.id)) saved = await saveAnswer(q.id);
      if (!saved) complete = false;
    }
    return complete;
  }
  async function saveRecoveredAnswers(ids: string[]) {
    const failed: string[] = [];
    for (const id of ids) {
      if (!mounted.current || attempt.status !== 'ACTIVE' || remaining.current <= 0 || test.status === 'CANCELLED') break;
      const failure = saveFailures.current[id];
      if (conflicts.current[id] || failure instanceof ApiError && failure.status === 409 || !dirty(id)) continue;
      if (!await saveAnswer(id)) failed.push(id);
    }
    if (failed.length && mounted.current) setGlobalError(new Error('Recovered answers for question(s) ' + failed.map(id => questions.findIndex(question => question.id === id) + 1).join(', ') + ' could not sync. Open those questions and select Retry saving. Your local copy is preserved.'));
  }
  function change(id: string, changes: Partial<ExamAnswer>, immediate = false) { publishDrafts({ ...draftsRef.current, [id]: { ...draftsRef.current[id], ...changes } }); bufferAnswer(id); if (immediate) void saveAnswer(id); }
  const draft = question ? drafts[question.id] : undefined;
  useEffect(() => { if (!question || !draft || closed || errors[question.id] || !dirty(question.id)) return; const timer = setTimeout(() => void saveAnswer(question.id), 900); return () => clearTimeout(timer); }, [question?.id, draft?.code, draft?.language, draft?.marked, draft?.choiceIndex, closed]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (questions.some(q => dirty(q.id)) || Object.keys(inFlight.current).length) event.preventDefault(); };
    const logout = (event: Event) => { (event as CustomEvent<Promise<boolean>[]>).detail.push(saveAll()); };
    const reconnect = () => { void saveRecoveredAnswers(questions.map(question => question.id)).finally(() => { void onRefresh(); }); };
    window.addEventListener('beforeunload', beforeUnload); window.addEventListener('skillnex-save-before-logout', logout); window.addEventListener('online', reconnect);
    return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('skillnex-save-before-logout', logout); window.removeEventListener('online', reconnect); };
  }, [questions, attempt.status, secondsLeft > 0]);
  useEffect(() => {
    if (attempt.status !== 'ACTIVE') return;
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const heartbeat = async () => { if (stopped) return; if (document.visibilityState === 'visible') { try { await post(apiBase + '/attempts/' + attempt.id + '/heartbeat'); } catch { /* Saving requests show actionable errors without interrupting writing. */ } } if (!stopped) timer = setTimeout(heartbeat, 23000 + Math.random() * 4000); };
    timer = setTimeout(heartbeat, 1500 + Math.random() * 3000); return () => { stopped = true; clearTimeout(timer); };
  }, [attempt.id, attempt.status]);
  async function submit(automatic = false) {
    if (submissionLock.current || attempt.status === 'SUBMITTED' || test.status === 'CANCELLED') return;
    submissionLock.current = true;
    if (automatic) finalized.current = true;
    setSubmitting(true); setGlobalError(undefined);
    try {
      if (!automatic && !await saveAll() && remaining.current > 0) { setGlobalError(new Error('An answer has not saved. Retry saving it before submitting.')); return; }
      const value = await post<ExamSnapshot>(apiBase + '/attempts/' + attempt.id + '/submit'); onUpdate(value); setConfirm(false);
      if (!automatic) toast.success('Your test was submitted.');
    } catch (failure) { setGlobalError(failure); } finally { submissionLock.current = false; setSubmitting(false); }
  }
  useEffect(() => { if (secondsLeft <= 0 && attempt.status === 'ACTIVE' && test.status !== 'CANCELLED' && !submitting && !finalized.current) void submit(true); }, [secondsLeft <= 0, attempt.status, test.status, submitting]);
  async function run() {
    if (!question || !draft || closed || runBusy) return;
    setRunBusy(true); setGlobalError(undefined);
    try { if (!await saveAnswer(question.id)) return; const value = draftsRef.current[question.id]; if (!value.code.trim()) throw new Error('Write your solution before running it.'); await post<ExamJob>(apiBase + '/attempts/' + attempt.id + '/run', { questionId: question.id, language: value.language, code: value.code, requestKey: crypto.randomUUID() }); await onRefresh(); }
    catch (failure) { setGlobalError(failure); } finally { setRunBusy(false); }
  }
  async function chooseLanguage(language: ExamLanguage) {
    if (!question || !draft || draft.language === language) return;
    if (!await saveAnswer(question.id)) return;
    bufferAnswer(question.id);
    const current = draftsRef.current[question.id];
    codeVersions.current[question.id + ':' + current.language] = current.code;
    change(question.id, { language, code: codeVersions.current[question.id + ':' + language] ?? savedLanguage(question.id, language) ?? question.starters?.[language] ?? '' }, true);
  }
  function useStarter() {
    if (!question || !draft || closed || submitting) return;
    const starter = question.starters?.[draft.language];
    if (starter === undefined) return;
    if (draft.code.trim() && !window.confirm('Replace your current code with the starter? Copy any code you want to keep first.')) return;
    change(question.id, { code: starter }, true);
  }
  async function reloadAnswer(id: string) {
    if (!window.confirm('Replace this question’s local answer with the latest saved answer? Copy any code you want to keep first.')) return;
    try { const value = await api<ExamSnapshot>(apiBase + '/attempts/' + attempt.id); const answer = value.answers.find(a => a.questionId === id) ?? { questionId: id, choiceIndex: null, language: 'python' as const, code: '', marked: false, revision: 0 }; baseline.current[id] = answer; conflicts.current[id] = false; publishDrafts({ ...draftsRef.current, [id]: answer }); bufferAnswer(id); setErrors(rows => ({ ...rows, [id]: undefined })); onUpdate(value); } catch (failure) { setGlobalError(failure); }
  }
  const answered = questions.filter(q => hasAnswer(q, drafts[q.id])).length;
  const pendingJobs = snapshot.jobs.filter(job => ['QUEUED', 'RUNNING'].includes(job.status));
  const latestJob = question ? snapshot.jobs.filter(job => job.questionId === question.id && job.mode === 'RUN').sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0] : undefined;
  const unsaved = questions.filter(q => dirty(q.id));
  if (attempt.status === 'SUBMITTED') return <ExamReceipt snapshot={snapshot} onRefresh={onRefresh} backTo={backTo} />;
  return <div className="exam-grid eg-workspace"><header className="eg-exam-bar"><div><Link className="eg-back" to={backTo} onClick={event => { if (unsaved.length && !window.confirm('Some answers have not saved. Leave this page anyway?')) event.preventDefault(); }}><ArrowLeft size={15} />ExamGrid</Link><h1>{test.title}</h1></div><div className={'eg-exam-clock' + (secondsLeft < 300000 ? ' urgent' : '')}><Clock3 size={19} /><span><small>Time remaining</small><strong>{clockText(secondsLeft)}</strong></span></div><button className="eg-button eg-primary" disabled={submitting || test.status === 'CANCELLED'} onClick={() => setConfirm(true)}><Send size={16} />{submitting ? 'Submitting…' : 'Finish test'}</button></header>
    <BrowserChecks enabled={!!test.browserChecks} attemptId={attempt.id} apiBase={apiBase} active={!closed} />
    {test.status === 'CANCELLED' && <div className="eg-error" role="alert">The creator cancelled this test. Editing has stopped; your confirmed saved work remains in your account.</div>}{secondsLeft <= 0 && <div className="eg-notice" role="status">Time is up. Answers saved before the deadline are being finalized.{unsaved.length > 0 && ' Unsaved changes cannot be accepted after the deadline.'}</div>}{!!globalError && <ErrorNotice error={globalError} retry={secondsLeft <= 0 ? () => void submit(true) : undefined} />}
    <div className="eg-exam-layout"><aside className="eg-question-sidebar"><div><span className="eg-eyebrow">YOUR PROGRESS</span><h2>{answered}<small> / {questions.length}</small></h2><p>questions answered</p><progress value={answered} max={Math.max(1, questions.length)} aria-label="Answered questions" /></div><nav className="eg-question-palette" aria-label="Test questions">{questions.map((q, index) => <button key={q.id} className={(index === position ? 'current ' : '') + (hasAnswer(q, drafts[q.id]) ? 'answered ' : '') + (drafts[q.id]?.marked ? 'marked' : '')} aria-label={'Question ' + (index + 1) + (hasAnswer(q, drafts[q.id]) ? ', answered' : ', unanswered') + (drafts[q.id]?.marked ? ', marked for review' : '')} aria-current={index === position ? 'step' : undefined} onClick={() => { if (question) void saveAnswer(question.id); setPosition(index); }}>{index + 1}{drafts[q.id]?.marked && <Flag size={8} />}</button>)}</nav><div className="eg-palette-legend"><span><i className="answered" />Answered</span><span><i className="marked" />For review</span><span><i />Unanswered</span></div><details className="eg-exam-rules"><summary>Test instructions</summary><p>{test.instructions}</p><p>Deadline: {dateText(test.endAt)} ({timezone}). The timer keeps running if you disconnect.</p></details></aside>
      <main className="eg-question-panel">{question && draft ? <><div className="eg-question-heading"><span className="eg-question-number">{position + 1}</span><div><span className="eg-eyebrow">{question.kind === 'MCQ' ? 'SINGLE CORRECT ANSWER' : 'CODING CHALLENGE'}</span><h2>{question.title}</h2></div><span className="eg-point-pill">{question.points} {question.points === 1 ? 'point' : 'points'}</span></div><div className="eg-question-content">{question.passage && <blockquote>{question.passage}</blockquote>}<p className="eg-prompt">{question.prompt || question.description || question.statement?.description}</p>{question.kind === 'MCQ' ? <fieldset className="eg-options" disabled={closed || submitting}><legend className="eg-sr-only">Choose one answer</legend>{question.options?.map((option, index) => <label className={'eg-option' + (draft.choiceIndex === index ? ' selected' : '')} key={index}><input type="radio" name={'answer-' + question.id} checked={draft.choiceIndex === index} onChange={() => change(question.id, { choiceIndex: index }, true)} /><span className="eg-option-letter">{'ABCD'[index]}</span><span>{option}</span>{draft.choiceIndex === index && <CheckCircle2 size={19} />}</label>)}</fieldset> : <><div className="eg-coding-statement"><div><h3>Input</h3><p>{question.input || question.statement?.input}</p></div><div><h3>Output</h3><p>{question.output || question.statement?.output}</p></div>{(question.examples || question.statement?.examples || []).map((example, index) => <details key={index} open={index === 0}><summary>Example {index + 1}</summary><div className="eg-example"><div><span>INPUT</span><pre>{example.input}</pre></div><div><span>OUTPUT</span><pre>{example.output}</pre></div></div>{example.explanation && <p>{example.explanation}</p>}</details>)}{(question.constraints || question.statement?.constraints) && <details><summary>Constraints</summary><p>{constraintText(question.constraints || question.statement?.constraints)}</p></details>}</div><section className="eg-editor"><header><span><Code2 size={17} />Your solution</span><select aria-label="Coding language" disabled={closed || submitting || saving[question.id]} value={draft.language} onChange={e => void chooseLanguage(e.target.value as ExamLanguage)}>{languages.map(language => <option key={language.id} value={language.id}>{language.name}</option>)}</select></header><div {...clipboard}><CodeMirror value={draft.code} height="360px" theme={theme === 'light' ? 'light' : 'dark'} extensions={[draft.language === 'python' ? python() : draft.language === 'java' ? java() : cpp()]} editable={!closed && !submitting} onChange={value => { if (value.length <= 40000) change(question.id, { code: value }); }} aria-label="Code editor" basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true }} /></div><footer><span>{draft.code.length.toLocaleString()} / 40,000 characters</span>{question.starters?.[draft.language] !== undefined && <button className="eg-button eg-button-small" disabled={closed || submitting || saving[question.id]} onClick={useStarter}><RefreshCw size={15} />Use starter</button>}<button className="eg-button eg-button-small" disabled={closed || submitting || runBusy || pendingJobs.some(job => job.mode === 'RUN')} onClick={() => void run()}>{runBusy || pendingJobs.some(job => job.questionId === question.id && job.mode === 'RUN') ? <Loader2 className="eg-spin" size={15} /> : <Play size={15} />}Run samples</button></footer></section><p className="eg-editor-note">Copy/paste is disabled here. Type your solution; it saves as you work. Run checks samples. Finishing submits saved code against all cases.</p>{latestJob && <RunResult job={latestJob} />}</>}
      {!!errors[question.id] && <div className="eg-answer-error"><ErrorNotice error={errors[question.id]} /><div><button className="eg-button eg-button-small" disabled={closed || saving[question.id]} onClick={() => void saveAnswer(question.id)}>Retry saving</button>{(conflicts.current[question.id] || (errors[question.id] instanceof ApiError && (errors[question.id] as ApiError).status === 409)) && <button className="eg-button eg-button-small" onClick={() => void reloadAnswer(question.id)}>Load latest saved answer</button>}{question.kind === 'CODE' && <button className="eg-button eg-button-small" onClick={() => void copyText(draft.code)}>Copy my code</button>}</div></div>}
      <div className="eg-answer-toolbar"><button className={'eg-text-button' + (draft.marked ? ' is-marked' : '')} disabled={closed || submitting} onClick={() => change(question.id, { marked: !draft.marked }, true)}><Flag size={15} />{draft.marked ? 'Marked for review' : 'Mark for review'}</button>{question.kind === 'MCQ' && <button className="eg-text-button" disabled={closed || submitting || draft.choiceIndex === null} onClick={() => change(question.id, { choiceIndex: null }, true)}>Clear answer</button>}<span className={'eg-save-state' + (errors[question.id] ? ' has-error' : '')} role="status">{saving[question.id] ? <><Loader2 className="eg-spin" size={14} />Saving…</> : dirty(question.id) ? 'Not saved yet' : <><Check size={14} />Saved</>}</span></div></div><footer className="eg-question-navigation"><button className="eg-button" disabled={position === 0} onClick={() => { void saveAnswer(question.id); setPosition(p => p - 1); }}><ChevronLeft size={16} />Previous</button><span>{position + 1} of {questions.length}</span>{position < questions.length - 1 ? <button className="eg-button" onClick={() => { void saveAnswer(question.id); setPosition(p => p + 1); }}>Next<ChevronRight size={16} /></button> : <button className="eg-button eg-primary" onClick={() => setConfirm(true)}>Review & finish<Check size={16} /></button>}</footer></> : <Loading />}</main>
    </div>{confirm && <Modal title="Ready to finish your test?" onClose={() => { if (!submitting) setConfirm(false); }}><div className="eg-confirm"><div className="eg-confirm-counts"><span><b>{answered}</b>answered</span><span><b>{questions.length - answered}</b>unanswered</span><span><b>{Object.values(drafts).filter(a => a.marked).length}</b>for review</span></div><p>Your answers will be locked after submission. Coding solutions will be checked in the background, and your creator will see the results.</p>{unsaved.length > 0 && <p className="eg-notice">{unsaved.length} answer(s) still need saving. We’ll save them before submitting while time remains.</p>}{!!globalError && <ErrorNotice error={globalError} />}<footer><button className="eg-button" disabled={submitting} onClick={() => setConfirm(false)}>Keep working</button><button className="eg-button eg-primary" disabled={submitting} onClick={() => void submit(secondsLeft <= 0)}>{submitting ? 'Submitting…' : 'Submit test'}<Send size={16} /></button></footer></div></Modal>}
  </div>;
}

function RunResult({ job }: { job: ExamJob }) { return <div className="eg-run-result"><header><span><Code2 size={16} />Sample results</span><b>{['QUEUED', 'RUNNING'].includes(job.status) ? (job.status === 'QUEUED' ? 'Waiting for a runner…' : 'Checking…') : job.status === 'ERROR' ? 'Check unavailable' : (job.verdict || 'Checked').replaceAll('_', ' ')}</b></header>{job.message && <p>{job.message}</p>}{job.status === 'DONE' && <p>{job.passed}/{job.total} sample cases passed</p>}{job.cases?.map((item, index) => <details key={index}><summary>Sample {item.number ?? index + 1}<span>{item.status?.replaceAll('_', ' ')}</span></summary>{item.input !== undefined && <><small>INPUT</small><pre>{item.input}</pre></>}{item.expected !== undefined && <><small>EXPECTED</small><pre>{item.expected}</pre></>}{item.output !== undefined && <><small>YOUR OUTPUT</small><pre>{item.output || '(no output)'}</pre></>}{item.error && <pre className="eg-code-error">{item.error}</pre>}</details>)}</div>; }

type ReceiptProps = { snapshot: ExamSnapshot; onRefresh: () => Promise<unknown>; backTo?: string };
type RecoveryCopy = { key: string; title: string; code: string; language: ExamLanguage | null; questionNumber: number; source: string };
function collectRecoveryCopies(snapshot: ExamSnapshot): RecoveryCopy[] {
  const copies: RecoveryCopy[] = [], seen = new Set<string>();
  function add(question: ExamQuestion, index: number, language: ExamLanguage | null, code: string, source: string) {
    const key = question.id + ':' + language + ':' + code;
    if (seen.has(key)) return;
    seen.add(key); copies.push({ key, title: question.title, questionNumber: index + 1, language, code, source });
  }
  try {
    snapshot.questions.forEach((question, index) => {
      const saved = snapshot.answers.find(answer => answer.questionId === question.id);
      const buffered = parseBufferedAnswer(localStorage.getItem('examgrid:draft:' + snapshot.attempt.id + ':' + question.id), question.id);
      if (buffered && !isBufferedAnswerConfirmed(buffered, saved)) {
        const answer = buffered.answer;
        if (question.kind === 'CODE' && answer.code.trim() && (answer.code !== saved?.code || answer.language !== saved?.language)) add(question, index, answer.language, answer.code, 'Unsynced answer');
        else if (question.kind === 'MCQ' && answer.choiceIndex !== saved?.choiceIndex) add(question, index, null, answer.choiceIndex === null ? 'No option selected in the local draft.' : String.fromCharCode(65 + answer.choiceIndex) + '. ' + (question.options?.[answer.choiceIndex] ?? ''), 'Unsynced answer');
      }
      if (question.kind === 'CODE') {
        for (const language of languages) {
          const code = parseLanguageDraft(localStorage.getItem('examgrid:language:' + snapshot.attempt.id + ':' + question.id + ':' + language.id), language.id);
          if (code?.trim() && !(saved?.language === language.id && saved.code === code)) add(question, index, language.id, code, 'Other language draft');
        }
      }
    });
  } catch { /* Recovery remains unavailable if the browser denies local storage. */ }
  return copies;
}
function LocalDraftRecovery({ snapshot }: { snapshot: ExamSnapshot }) {
  const [copies, setCopies] = useState(() => collectRecoveryCopies(snapshot));
  useEffect(() => setCopies(collectRecoveryCopies(snapshot)), [snapshot]);
  function download(copy: RecoveryCopy) {
    const extension = copy.language === 'python' ? 'py' : copy.language === 'java' ? 'java' : copy.language === 'cpp' ? 'cpp' : 'txt';
    const url = URL.createObjectURL(new Blob([copy.code], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'examgrid-question-' + copy.questionNumber + '-local-draft.' + extension; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!copies.length) return null;
  return <section className="exam-grid eg-local-recovery"><div className="eg-panel"><div className="eg-section-heading"><div><span className="eg-eyebrow">PRESERVED ON THIS BROWSER</span><h2>Your local draft copies</h2><p>These copies were not used for scoring. Only answers saved before submission count. Download or copy your work here; it will not be submitted again.</p></div><Download size={24} /></div>{copies.map(copy => <details key={copy.key}><summary><span>{copy.questionNumber}. {copy.title}</span><small>{copy.source}{copy.language ? ' · ' + (languages.find(language => language.id === copy.language)?.name ?? copy.language) : ''}</small></summary><pre>{copy.code}</pre><div className="eg-inline"><button className="eg-button eg-button-small" onClick={() => download(copy)}><Download size={15} />Download draft</button><button className="eg-button eg-button-small" onClick={() => void copyText(copy.code, 'Local draft copied.')}><Copy size={15} />Copy draft</button></div></details>)}</div></section>;
}
function ExamReceipt(props: ReceiptProps) { return <><ExamReceiptContent {...props} /><LocalDraftRecovery snapshot={props.snapshot} /></>; }
function ExamReceiptContent({ snapshot, onRefresh, backTo = '/app/examgrid' }: ReceiptProps) {
  const { test, attempt, result } = snapshot;
  return <div className="exam-grid eg-receipt"><Link className="eg-back" to={backTo}><ArrowLeft size={16} />Back to ExamGrid</Link><section className="eg-receipt-card"><span className="eg-receipt-icon"><CheckCircle2 size={37} /></span><span className="eg-eyebrow">SUBMISSION RECEIVED</span><h1>Your work is in.</h1><h2>{test.title}</h2><p>{attempt.submittedAt ? 'Submitted ' + dateText(attempt.submittedAt) + '.' : 'Your saved answers have been submitted.'} Your creator can follow the results in their dashboard.</p>{result ? <div className="eg-result-score"><strong>{result.score}<small>/{result.maxScore}</small></strong><span>{result.gradingPending ? 'Provisional score · coding checks pending' : 'Your final score'}</span></div> : <div className="eg-notice"><LockKeyhole size={20} /><span>Results and explanations appear here after the test ends and your creator releases them.</span></div>}<div className="eg-inline"><button className="eg-button" onClick={() => void onRefresh()}><RefreshCw size={16} />Check for updates</button><Link className="eg-button eg-primary" to={backTo}>{backTo.startsWith('/examgrid') ? 'Back to test entry' : 'Back to my tests'}<ArrowRight size={16} /></Link></div></section>
    {result?.questions && <section className="eg-panel eg-result-review"><div className="eg-section-heading"><div><h2>Your answer review</h2><p>Learn from each response and take the next step.</p></div></div>{result.questions.map((review, index) => { const question = snapshot.questions.find(q => q.id === (review.questionId || review.id)); return <details key={review.questionId || review.id || index}><summary><span>{index + 1}. {question?.title || 'Question ' + (index + 1)}</span><b>{review.score ?? 0}/{review.maxScore ?? review.points ?? question?.points ?? 0}</b></summary><div>{question?.prompt && <p>{question.prompt}</p>}{question?.options?.map((option, optionIndex) => <p key={optionIndex} className={'eg-review-choice' + (review.correctIndex === optionIndex ? ' correct' : '')}>{'ABCD'[optionIndex]}. {option}{review.correctIndex === optionIndex && <Check size={16} />}{review.selectedIndex === optionIndex && <small>Your answer</small>}</p>)}{review.explanation && <p className="eg-explanation">{review.explanation}</p>}{review.verdict && <p>{review.verdict.replaceAll('_', ' ')}</p>}</div></details>; })}</section>}
  </div>;
}
