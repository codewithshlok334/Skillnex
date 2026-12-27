import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarClock, ArrowUpRight } from 'lucide-react';
import { api } from '../api/client';
import '../exam-grid-home.css';

type ScheduledTest = { id: string; title: string; startAt: number; endAt: number; status: string; canManage?: boolean };
export function UpcomingExams() {
  const exams = useQuery({
    queryKey: ['examgrid-home'],
    queryFn: () => api<{ tests: ScheduledTest[]; serverNow: number }>('/exams'),
    staleTime: 20000,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
  const now = exams.data?.serverNow ?? Date.now();
  const upcoming = (exams.data?.tests ?? [])
    .filter(test => test.status === 'PUBLISHED' && test.endAt > now)
    .sort((a, b) => a.startAt - b.startAt).slice(0, 3);
  return <section className="examgrid-home" aria-label="Scheduled tests">
    <header><span className="examgrid-home-icon"><CalendarClock size={22} /></span><div><h2>ExamGrid</h2><p>Scheduled tests. One shared start. Your progress, saved.</p></div><Link to="/app/examgrid">Open ExamGrid <ArrowUpRight size={16} /></Link></header>
    {upcoming.length > 0 && <div className="examgrid-home-tests">{upcoming.map(test => <Link key={test.id} to={'/app/examgrid/' + test.id + (test.canManage ? '/manage' : '')}>
      <span className={test.startAt <= now ? 'examgrid-home-live' : ''}>{test.startAt <= now ? 'LIVE NOW' : 'UPCOMING'}</span><strong>{test.title}</strong><small>{new Date(test.startAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small><ArrowUpRight size={17} />
    </Link>)}</div>}
    {exams.isError && <p className="examgrid-home-error">Scheduled tests could not refresh. <button onClick={() => void exams.refetch()}>Try again</button></p>}
  </section>;
}
