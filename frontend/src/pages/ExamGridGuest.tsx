import {useEffect, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {ArrowRight, CalendarClock, CheckCircle2, Code2, LayoutGrid, Loader2, Moon, Sun, Users} from 'lucide-react';
import {api, post} from '../api/client';
import {applyTheme, readTheme} from '../utils/graphiteTheme';
import {clockText, examPhase, serverClock, type ExamAttempt, type ExamSnapshot, type ExamTest} from '../features/examgrid/model';
import {ExamWorkspace} from './ExamGrid';
import '../exam-grid-guest.css';

type Detail = {test: ExamTest & {browserChecks?: boolean}; attempt: ExamAttempt | null; serverNow: number};
const failureText = (error: unknown) => error instanceof Error ? error.message : 'The test could not open. Please try again.';
export function ExamGridGuest() {
  const {id = ''} = useParams(), navigate = useNavigate(), client = useQueryClient();
  const [theme, setTheme] = useState(readTheme), [name, setName] = useState(''), [email, setEmail] = useState('');
  const [roll, setRoll] = useState(''), [branch, setBranch] = useState(''), [college, setCollege] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>(), [now, setNow] = useState(Date.now());
  const clock = useRef({server: Date.now(), mono: performance.now()}), automatic = useRef('');
  const detail = useQuery({queryKey: ['examgrid-guest-detail', id], queryFn: () => api<Detail>('/exam-access/tests/' + id), enabled: !!id, refetchInterval: 15000, retry: false});
  useEffect(() => {if (detail.data) clock.current = {server: detail.data.serverNow, mono: performance.now()};}, [detail.dataUpdatedAt]);
  useEffect(() => {const timer = setInterval(() => setNow(serverClock(clock.current.server, clock.current.mono, performance.now())), 500); return () => clearInterval(timer);}, []);
  const attemptId = detail.data?.attempt?.id, attemptStatus = detail.data?.attempt?.status;
  const session = useQuery({queryKey: ['examgrid-guest-attempt', attemptId], queryFn: () => api<ExamSnapshot>('/exam-access/attempts/' + attemptId), enabled: !!attemptId && attemptStatus !== 'WAITING', retry: false,
    refetchOnWindowFocus: true, refetchInterval: query => query.state.data?.jobs.some(job => ['QUEUED','RUNNING'].includes(job.status)) ? 4000 : query.state.data?.attempt.status === 'SUBMITTED' ? 15000 : false});
  async function start() {
    if (busy || !id) return;
    setBusy(true); setError(undefined);
    try {const attempt = await post<ExamAttempt>('/exam-access/tests/' + id + '/start'); client.setQueryData<Detail>(['examgrid-guest-detail', id], previous => previous ? {...previous, attempt} : previous); await detail.refetch();}
    catch (failure) {setError(failure);} finally {setBusy(false);}
  }
  useEffect(() => {if (detail.data?.attempt?.status === 'WAITING' && examPhase(detail.data.test, now) === 'LIVE' && automatic.current !== id && !busy) {automatic.current = id; void start();}}, [id, now, attemptStatus, busy]);
  useEffect(() => {if (attemptId && detail.data?.test.status === 'CANCELLED') void session.refetch();}, [attemptId, detail.data?.test.status]);
  async function join(event: React.FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError(undefined);
    try {
      const joined = await post<{testId: string; attemptId: string}>('/exam-access/join', {testId: id || undefined, code: code.trim(), name: name.trim(), email: email.trim(), rollNumber: roll.trim(), branch: branch.trim(), college: college.trim()});
      if (joined.testId !== id) navigate('/examgrid/' + joined.testId, {replace: true});
      else await detail.refetch();
    } catch (failure) {setError(failure);} finally {setBusy(false);}
  }
  const test = detail.data?.test, attempt = detail.data?.attempt, phase = test ? examPhase(test, now) : undefined;
  const joiningClosed = !!test?.lobbyMinutes && phase === 'LIVE' && !attempt;
  const switchTheme = () => {const next = theme === 'dark' ? 'light' : 'dark';setTheme(next);applyTheme(next);};
  return <div className="eg-guest-shell">
    <header className="eg-guest-nav"><Link to="/" className="eg-guest-brand"><LayoutGrid size={23}/><strong>SkillNex <span>ExamGrid</span></strong></Link><button type="button" aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode'} onClick={switchTheme}>{theme === 'dark' ? <Sun size={19}/> : <Moon size={19}/>}</button></header>
    {id && detail.isLoading ? <div className="exam-grid eg-loading"><Loader2 className="eg-spin" size={22}/>Opening your test…</div> : detail.error ? <div className="exam-grid eg-guest-error"><div className="eg-error" role="alert">{failureText(detail.error)}</div><button className="eg-button" onClick={() => void detail.refetch()}>Try again</button><Link className="eg-button" to="/examgrid">Use another test code</Link></div> : session.data && attemptStatus !== 'WAITING' ?
      <ExamWorkspace key={session.data.attempt.id} snapshot={session.data} updatedAt={session.dataUpdatedAt} apiBase="/exam-access" backTo={'/examgrid/' + id} onUpdate={value => client.setQueryData(['examgrid-guest-attempt', attemptId], value)} onRefresh={() => session.refetch()}/> :
      <div className="exam-grid eg-guest-entry"><section className="eg-guest-intro"><span className="eg-eyebrow"><CalendarClock size={16}/>YOUR NEXT CHALLENGE</span><h1>{test?.title || 'Your test.\nYour moment.'}</h1><p>{test ? 'Hosted by ' + (test.creatorName || 'your test creator') : 'A test code is all you need to get started. No SkillNex account required.'}</p><div className="eg-guest-chips"><span><Code2 size={16}/>MCQ + coding</span><span><CheckCircle2 size={16}/>Saved as you work</span><span><Users size={16}/>One shared deadline</span></div>
        {test && <div className="eg-guest-schedule"><b>{phase === 'UPCOMING' ? test.lobbyMinutes ? 'Joining countdown' : 'Starts in' : phase === 'LIVE' ? 'Time remaining' : phase === 'CANCELLED' ? 'Test cancelled' : 'Test ended'}</b>{(phase === 'UPCOMING' || phase === 'LIVE') && <strong aria-label={phase === 'UPCOMING' ? 'Time until test starts' : 'Time remaining'}>{clockText((phase === 'UPCOMING' ? test.startAt : test.endAt) - now)}</strong>}<p>{new Date(test.startAt).toLocaleString()} · {test.questionCount} questions · {test.maxScore} points</p>{phase === 'UPCOMING' && <p>Questions stay locked until the countdown ends. Then the {Math.round((test.endAt - test.startAt) / 60000)}-minute test begins for everyone. The waiting period does not use your test time.{test.lobbyMinutes ? ' Join before the countdown ends; new entries close when the test starts.' : ''}</p>}<p>Up to {test.maxParticipants} participants. The test starts on time even with one student.</p></div>}
        {test?.instructions && <div className="eg-guest-instructions"><h2>Test instructions</h2><p>{test.instructions}</p></div>}
      </section><section className="eg-guest-form-panel">
        {attempt ? <><span className="eg-eyebrow">YOUR PLACE IS SAVED</span><h2>{attempt.status === 'WAITING' ? 'You’re in the waiting room.' : 'Welcome back.'}</h2><p>Your session belongs to this browser. Keep this page open; questions open automatically when the countdown ends. You can return in this browser if your connection drops.</p>{(session.isLoading || busy) && <div className="eg-loading"><Loader2 className="eg-spin" size={20}/>Opening your test…</div>}{phase === 'LIVE' && <button className="eg-button eg-primary" disabled={busy} onClick={() => void start()}>Start test<ArrowRight size={16}/></button>}{phase === 'ENDED' && attempt.status === 'WAITING' && <p>This attempt was not started before the deadline.</p>}{phase === 'CANCELLED' && <p>The creator cancelled this test.</p>}{session.error && <div className="eg-error" role="alert">{failureText(session.error)}<button className="eg-button" onClick={() => void session.refetch()}>Try again</button></div>}</> : joiningClosed ? <><h2>The joining window has closed.</h2><p>This test has started. New participants can no longer enter. If you joined before the countdown ended, return using the same browser and its saved session.</p></> : test?.visibility === 'INVITE' ? <><h2>Use your invited account</h2><p>This creator restricted the test to invited SkillNex accounts. Sign in with your invited email to join.</p><Link className="eg-button eg-primary" to={'/app/examgrid/' + id}>Continue to sign in<ArrowRight size={16}/></Link></> : phase === 'ENDED' || phase === 'CANCELLED' ? <><h2>{phase === 'CANCELLED' ? 'This test was cancelled.' : 'The test window has closed.'}</h2><p>New participants can no longer join. Already joined? Open the same link in the browser you used for the test.</p></> : <form onSubmit={event => void join(event)}><span className="eg-eyebrow">JOIN WITHOUT SIGNING UP</span><h2>Take your place.</h2><p>Your creator will see these details alongside your score.</p><div className="eg-form-grid"><label className="eg-field eg-wide">Full name<input required maxLength={120} autoComplete="name" value={name} onChange={event => setName(event.target.value)}/></label><label className="eg-field eg-wide">Email address<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={event => setEmail(event.target.value)}/></label><label className="eg-field">Roll number<input required maxLength={40} value={roll} onChange={event => setRoll(event.target.value)}/></label><label className="eg-field">Branch<input required maxLength={120} value={branch} onChange={event => setBranch(event.target.value)} placeholder="Computer Science"/></label><label className="eg-field eg-wide">College (optional)<input maxLength={160} value={college} onChange={event => setCollege(event.target.value)}/></label><label className="eg-field eg-wide">Test code<input required maxLength={16} autoComplete="off" spellCheck={false} className="eg-guest-code" value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="ABCD1234"/></label></div><div className="eg-guest-rules"><b>Before you join</b><p>Your typed answers are saved. Copy/paste is disabled in code editors. If browser checks are enabled, focus, fullscreen and clipboard activity is shared with the creator. Optional camera/mic checks stay on your device; audio and video are not recorded or sent.</p><p>Use the same browser to resume. Keep its site data until your test is finished.</p></div><button type="submit" disabled={busy} className="eg-button eg-primary eg-button-large">{busy ? <Loader2 className="eg-spin" size={17}/> : <ArrowRight size={17}/>}Join test room</button></form>}
        {!!error && <div className="eg-error" role="alert">{failureText(error)}</div>}
      </section></div>}
  </div>;
}
