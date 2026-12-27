import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Sparkles, ArrowLeft, Check, Eye, EyeOff, FilePenLine, Mic, Code2, Target, Clapperboard, Grid2X2, Route, Users } from 'lucide-react';
import type { CSSProperties } from 'react';
import { post } from '../api/client';
import { useConfig } from '../hooks/useSession';
import { Logo } from '../layouts/AppLayout';
import { Button } from '../components/ui/button';
import { ErrorState, Loading } from '../components/Common';
import { toast } from 'sonner';
import { passwordChecks, passwordError, passwordRuleMessage } from '../utils/passwordPolicy';
import { ThemeToggle } from '../components/ThemeToggle';
import '../password-rules.css';
import '../auth-experience.css';
type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'demo';

export function Auth({ mode = 'login' }: { mode?: AuthMode }) {
  const [params] = useSearchParams();
  // Each route needs its own form state, including a fresh password-reset link.
  return <AuthForm key={`${mode}:${params.get('token') || ''}:${params.get('error') || ''}`} mode={mode} />;
}

function AuthForm({ mode }: { mode: AuthMode }) {
  const config = useConfig(),
    navigate = useNavigate(),
    client = useQueryClient();
  const [params] = useSearchParams();
  const requestPending = useRef(false);
  const automaticDemoStarted = useRef(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  );
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(
      params.get('error')
        ? new Error(
            'Google sign-in failed or this email already uses a password. Please sign in with your existing password.',
          )
        : null,
    ),
    [result, setResult] = useState<any>(null);
  async function demo(role = 'student') {
    if (requestPending.current) return;
    requestPending.current = true;
    setBusy(true);
    setError(null);
    try {
      await post('/auth/login', { email: role + '@careerx.demo', password: 'CareerX-demo-2026!' });
      client.clear();
      navigate('/app', { replace: true });
    } catch (e) {
      setError(e);
    } finally {
      requestPending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (mode === 'demo' && config.data?.demo && !automaticDemoStarted.current) {
      automaticDemoStarted.current = true;
      void demo();
    }
  }, [mode, config.data?.demo]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (requestPending.current || mode === 'demo' || (mode === 'forgot' && !config.data?.passwordResetAvailable)) return;
    if (mode === 'signup' || mode === 'reset') {
      const issue = passwordError(newPassword);
      if (issue) { toast.error(issue, { id: 'password-requirements', duration: 5000 }); e.currentTarget.querySelector<HTMLInputElement>('input[name="password"]')?.focus(); return; }
    }
    requestPending.current = true;
    setBusy(true);
    setError(null);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (typeof values.email === 'string') values.email = values.email.trim();
    if (typeof values.name === 'string') values.name = values.name.trim();
    try {
      if (mode === 'login' || mode === 'signup') {
        await post('/auth/' + mode, values);
        client.clear();
        navigate('/app', { replace: true });
      } else if (mode === 'forgot') {
        setResult(await post('/auth/forgot-password', values));
      } else {
        await post('/auth/reset-password', { ...values, token: params.get('token') || '' });
        setResult({ message: 'Password updated. Sign in with your new password.' });
      }
    } catch (e) {
      setError(e);
    } finally {
      requestPending.current = false;
      setBusy(false);
    }
  }
  const title =
    mode === 'signup'
      ? 'Your next chapter.'
      : mode === 'forgot'
        ? 'Let’s get you back in.'
        : mode === 'reset'
          ? 'A fresh start.'
          : mode === 'demo' ? 'A look inside SkillNex.' : 'Welcome back.';
  return (
    <main className="auth-experience" data-motion={reducedMotion ? 'paused' : 'running'} data-reduced-motion={String(reducedMotion)}>
      <section className="ax-form-panel" aria-labelledby="auth-title">
        <div className="ax-top-actions">
          <Link to="/" className="ax-back"><ArrowLeft size={15} aria-hidden="true" /><span>Back to SkillNex</span></Link>
          <Link to="/" className="ax-mobile-brand"><Logo /></Link>
          <div className="ax-appearance">
            <ThemeToggle />
          </div>
        </div>
        <div className="ax-form-content">
          <span className="ax-badge"><Sparkles size={13} aria-hidden="true" /> MADE FOR STUDENTS</span>
          <h2 id="auth-title">{title}</h2>
          <p className="ax-lead">
            {mode === 'signup'
              ? 'Start free. Build at your own pace.'
              : mode === 'forgot'
                ? config.data?.passwordResetAvailable
                  ? config.data.demo ? 'Create a password-reset link for this local demo.' : 'We’ll send you a link to reset your password.'
                  : 'Check whether password recovery is available for this site.'
                : mode === 'reset'
                  ? 'Use 9+ characters, a capital letter, a number and a special symbol.'
                  : 'Your goals, your growth, your workspace.'}
          </p>
          {!!error && <ErrorState error={error} />}
          {result ? (
            <div className="ax-success" role="status">
              <Check size={20} />
              <p>{result.message}</p>
              {result.demoResetUrl && (
                <Link to={result.demoResetUrl}>Open demo reset link (local demo only)</Link>
              )}
              <Link to="/login">Back to sign in</Link>
            </div>
          ) : mode === 'demo' ? (
            config.isLoading || busy ? (
              <Loading text="Opening your demo workspace…" />
            ) : config.error ? (
              <ErrorState error={config.error} retry={() => { void config.refetch(); }} />
            ) : (
              <div className="stack">
                {config.data?.demo ? (
                  <Button type="button" onClick={() => void demo()}>Try opening the demo again</Button>
                ) : (
                  <p>Demo accounts are not available here. Sign in with your own account.</p>
                )}
                <Link to="/login">Back to sign in</Link>
              </div>
            )
          ) : mode === 'forgot' && !config.data?.passwordResetAvailable ? (
            <div className="stack">
              {config.isLoading ? (
                <Loading text="Checking password recovery…" />
              ) : config.error ? (
                <ErrorState error={config.error} retry={() => { void config.refetch(); }} />
              ) : (
                <p role="status">Password reset is unavailable because email delivery has not been set up. Please contact the site administrator.</p>
              )}
              <Link to="/login">Back to sign in</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="ax-form-fields" aria-busy={busy}>
              {mode === 'signup' && (
                <label>
                  Full name
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    maxLength={120}
                    placeholder="Alex Morgan"
                  />
                </label>
              )}
              {mode !== 'reset' && (
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@university.edu"
                  />
                </label>
              )}
              {mode !== 'forgot' && (
                <div className="ax-password-group">
                  <label htmlFor="auth-password">Password</label>
                  <div className="ax-password-field">
                  <input
                    id="auth-password"
                    name="password"
                    type={passwordVisible ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'login' ? 1 : 9}
                    maxLength={mode === 'login' ? 128 : 72}
                    onChange={e => setNewPassword(e.target.value)}
                    aria-describedby={mode === 'login' ? undefined : 'password-requirements'}
                    onInvalid={e => { if (mode !== 'login') { e.preventDefault(); toast.error(passwordRuleMessage, { id: 'password-requirements', duration: 5000 }); e.currentTarget.focus(); } }}
                    placeholder={
                      mode === 'login' ? 'Enter your password' : 'Create a strong password'
                    }
                  />
                  <button type="button" className="ax-password-toggle" onClick={() => setPasswordVisible(value => !value)}
                    aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-controls="auth-password" aria-pressed={passwordVisible}>
                    {passwordVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    <span>{passwordVisible ? 'Hide' : 'Show'}</span>
                  </button>
                  </div>
                  {mode !== 'login' && <small id="password-requirements" className="auth-password-rules">{passwordChecks(newPassword).map(rule => <span key={rule.label} className={rule.passed ? 'passed' : ''}>{rule.passed && <Check size={10} />}{rule.label}</span>)}</small>}
                </div>
              )}
              {mode === 'signup' && (
                <details className="ax-optional-fields">
                  <summary>
                    Make it yours <span>Optional profile details</span>
                  </summary>
                  <div className="ax-profile-fields">
                    {[
                      ['college', 'College'],
                      ['course', 'Course'],
                      ['branch', 'Branch'],
                      ['studyYear', 'Year of study'],
                      ['graduationYear', 'Graduation year'],
                      ['careerGoal', 'Career goal'],
                    ].map(([name, label]) => (
                      <label key={name}>
                        {label}
                        <input
                          name={name}
                          maxLength={
                            name === 'graduationYear' ? 10 : name === 'studyYear' ? 20 : 100
                          }
                        />
                      </label>
                    ))}
                  </div>
                </details>
              )}
              {mode === 'login' && (
                <Link className="ax-forgot" to="/forgot-password">
                  Forgot password?
                </Link>
              )}
              <Button disabled={busy} type="submit" className="ax-submit">
                {busy
                  ? 'One moment…'
                  : mode === 'signup'
                    ? 'Create free account'
                    : mode === 'forgot'
                      ? 'Send reset link'
                      : mode === 'reset'
                        ? 'Update password'
                        : 'Sign in'}
                <ArrowRight size={16} />
              </Button>
            </form>
          )}
          {(mode === 'login' || mode === 'signup') && (
            <>
              {config.data?.googleEnabled && (
                <>
                  <div className="ax-divider">or continue with</div>
                  <Button asChild variant="secondary" className="ax-google">
                    <a href="/oauth2/authorization/google">
                      <span className="google-g" aria-hidden="true">G</span>Continue with Google
                    </a>
                  </Button>
                </>
              )}
              <p className="ax-switch">
                {mode === 'login' ? 'New around here?' : 'Already have an account?'}{' '}
                <Link to={mode === 'login' ? '/signup' : '/login'}>
                  {mode === 'login' ? 'Create an account' : 'Sign in'}
                </Link>
              </p>
              {config.data?.demo && (
                <div className="ax-demo-login">
                  <span>TAKE A LOOK AROUND</span>
                  <div>
                    {['student', 'faculty', 'admin'].map((role) => (
                      <Button
                        type="button"
                        key={role}
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => demo(role)}
                      >
                        {role.charAt(0).toUpperCase() + role.slice(1)} demo
                      </Button>
                    ))}
                  </div>
                  <small>Populated sample accounts. No setup required.</small>
                </div>
              )}
            </>
          )}
        </div>
        <p className="ax-legal">A little progress, every day. That’s the SkillNex way.</p>
      </section>
      <AuthStory />
    </main>
  );
}

const authFeatures = [
  { name: 'Resume Builder', description: 'Build and download your resume.', icon: FilePenLine },
  { name: 'Mock Interviews', description: 'AI practice. Analysis at the end.', icon: Mic },
  { name: 'CodeLab', description: 'Practice Java, C++ and Python.', icon: Code2 },
  { name: 'Aptitude Arena', description: 'MCQs, practice and timed mocks.', icon: Target },
  { name: 'AlgoTheatre', description: 'Watch algorithms come to life.', icon: Clapperboard },
  { name: 'ExamGrid', description: 'Join scheduled tests. Track progress.', icon: Grid2X2 },
  { name: 'Career Roadmap', description: 'A learning path for your career.', icon: Route },
  { name: 'Peer Practice', description: 'Practice interviews with peers.', icon: Users },
];

function AuthStory() {
  return <section className="ax-story" aria-labelledby="auth-story-title">
    <header className="ax-story-brand"><Link to="/"><Logo /></Link><span>AI CAREER WORKSPACE</span></header>
    <div className="ax-story-body">
      <h1 id="auth-story-title">Real progress.<br /><em>All you.</em></h1>
      <p className="ax-story-description">Resume, interviews, coding, aptitude and exams — everything to prepare, in one workspace.</p>
      <ul className="ax-features" aria-label="Explore your SkillNex workspace">
        {authFeatures.map(({ name, description, icon: Icon }, index) => <li key={name} style={{ '--ax-index': index } as CSSProperties}>
          <div className="ax-feature-card"><span className="ax-feature-icon"><Icon size={22} aria-hidden="true" /></span>
            <div><h3>{name}</h3><p>{description}</p></div>
          </div>
        </li>)}
      </ul>
    </div>
    <p className="ax-story-caption"><Sparkles size={15} aria-hidden="true" />Craft Your Resume. Crack Your Interview.</p>
  </section>;
}
