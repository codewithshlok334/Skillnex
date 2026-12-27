import type { CustomQuestion } from './customQuestion';
export type ExamKind = 'MCQ' | 'CODE';
export type LobbyMinutes = 0 | 10 | 15;
export type ExamLanguage = 'python' | 'java' | 'cpp';
export type ExamPhase = 'DRAFT' | 'UPCOMING' | 'LIVE' | 'ENDED' | 'CANCELLED';
export interface ExamTest {
  id: string; title: string; instructions: string; startAt: number; endAt: number; joinCode?: string;
  status: string; phase?: ExamPhase; visibility: 'OPEN' | 'INVITE'; maxParticipants: number;
  resultsPublished: boolean; creatorName?: string; isCreator?: boolean; questionCount: number;
  maxScore: number; attemptId?: string; attemptStatus?: string; inviteEmails?: string[]; canManage?: boolean; browserChecks?: boolean; lobbyMinutes?: LobbyMinutes;
}
export interface ExamAttempt {
  id: string; status: 'WAITING' | 'ACTIVE' | 'SUBMITTED'; startedAt?: number | null;
  submittedAt?: number | null; score?: number | null; maxScore?: number;
  answered?: number; gradingPending?: number | boolean; rollNumber?: string; college?: string; course?: string; branch?: string;
}
export interface ExamQuestion {
  id: string; kind: ExamKind; bankId?: number | null; custom?: CustomQuestion | null; position: number; points: number; title: string;
  prompt?: string; description?: string; passage?: string; options?: string[]; category?: string;
  topic?: string; difficulty?: string; input?: string; output?: string;
  examples?: Array<{ input: string; output: string; explanation?: string }>;
  constraints?: string[] | string; starters?: Partial<Record<ExamLanguage, string>>;
  statement?: { description?: string; input?: string; output?: string; examples?: Array<{ input: string; output: string; explanation?: string }>; constraints?: string[] | string };
}
export interface ExamAnswer {
  questionId: string; choiceIndex: number | null; language: ExamLanguage; code: string;
  marked: boolean; revision: number;
}
export interface ExamJob {
  id: string; questionId: string; mode: 'RUN' | 'FINAL'; status: string; verdict?: string | null;
  passed?: number | null; total?: number | null; message?: string; error?: string; errorMessage?: string;
  createdAt?: number; cases?: Array<{ number?: number; sample?: boolean; status?: string; input?: string; expected?: string; output?: string; error?: string }>;
}
export interface ExamResult {
  score: number; maxScore: number; gradingPending?: number | boolean;
  questions?: Array<{ questionId?: string; id?: string; correctIndex?: number | null; explanation?: string; score?: number; points?: number; maxScore?: number; correct?: boolean; verdict?: string; selectedIndex?: number | null }>;
}
export interface ExamSnapshot {
  test: ExamTest; attempt: ExamAttempt; questions: ExamQuestion[]; answers: ExamAnswer[];
  jobs: ExamJob[]; serverNow: number; result?: ExamResult | null;
}
export interface ExamParticipant {
  attemptId: string; userId: string | null; name: string; email: string; status: string; answered: number;
  rollNumber?: string; college?: string; course?: string; branch?: string; rank?: number | null; guest?: boolean;
  integrity?: { focusLosses: number; fullscreenExits: number; clipboardBlocks: number; cameraState: string; microphoneState: string; lastChecked?: number | null };
  total: number; score: number | null; maxScore: number; gradingPending: number | boolean;
  submittedAt: number | null; lastSeen: number; failedJobs?: Array<{ id: string; message?: string }>;
}
export interface ExamDashboard {
  test: ExamTest; participants: ExamParticipant[];
  stats: { joined: number; active: number; submitted: number; gradingPending: number };
  serverNow: number; failedJobs?: Array<{ id: string; name?: string; message?: string }>;
  rankingsFinal?: boolean; winners?: Array<{ attemptId: string; name: string; rollNumber: string; score: number; rank: number }>;
}

export function examPhase(test: Pick<ExamTest, 'status' | 'startAt' | 'endAt'>, now: number): ExamPhase {
  if (test.status === 'DRAFT') return 'DRAFT';
  if (test.status === 'CANCELLED') return 'CANCELLED';
  if (now < test.startAt) return 'UPCOMING';
  return now < test.endAt ? 'LIVE' : 'ENDED';
}
export function initialLobbyMinutes(test?: Pick<ExamTest, 'lobbyMinutes'>): LobbyMinutes {
  return test ? test.lobbyMinutes ?? 0 : 10;
}
export function buildExamSchedule({ lobbyMinutes, durationMinutes, scheduledStartAt, now }: {
  lobbyMinutes: LobbyMinutes; durationMinutes: number; scheduledStartAt: number; now: number;
}): { startAt: number; endAt: number } {
  if (![0, 10, 15].includes(lobbyMinutes)) throw new Error('Choose a 10- or 15-minute joining window, or a scheduled start.');
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 240) throw new Error('Choose an exam duration from 1 to 240 whole minutes.');
  if (!Number.isFinite(now) || now <= 0) throw new Error('The schedule could not be calculated. Refresh and try again.');
  if (!lobbyMinutes && (!Number.isFinite(scheduledStartAt) || scheduledStartAt <= now)) throw new Error('Choose a future date and time for the scheduled start.');
  const startAt = lobbyMinutes ? now + lobbyMinutes * 60000 : scheduledStartAt;
  return { startAt, endAt: startAt + durationMinutes * 60000 };
}
export function clockText(milliseconds: number): string {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60), seconds = total % 60;
  return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}
export function serverClock(serverAtSync: number, monotonicAtSync: number, monotonicNow: number): number {
  return serverAtSync + Math.max(0, monotonicNow - monotonicAtSync);
}
export function hasAnswer(question: Pick<ExamQuestion, 'kind'>, answer?: ExamAnswer): boolean {
  return !!answer && (question.kind === 'MCQ' ? answer.choiceIndex !== null && answer.choiceIndex !== undefined : answer.code.trim().length > 0);
}
export function answerChanged(a: ExamAnswer, b: ExamAnswer): boolean {
  return a.choiceIndex !== b.choiceIndex || a.language !== b.language || a.code !== b.code || a.marked !== b.marked;
}
export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function participantCsv(rows: ExamParticipant[]): string {
  return '\uFEFF' + [
    ['Name', 'Email', 'Roll number', 'College', 'Branch / course', 'Rank', 'Status', 'Answered', 'Questions', 'Score', 'Maximum score', 'Grading pending', 'Submitted at (UTC)'],
    ...rows.map(r => [r.name, r.email, r.rollNumber, r.college, r.branch || r.course, r.rank, r.status, r.answered, r.total, r.status === 'SUBMITTED' ? r.score : '', r.maxScore,
      r.gradingPending ? 'Yes' : 'No', r.submittedAt ? new Date(r.submittedAt).toISOString() : '']),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
}

export function recommendedPoints(kind: ExamKind, difficulty?: string): number {
  const weight = difficulty?.toLowerCase() === 'hard' ? 3 : difficulty?.toLowerCase() === 'medium' ? 2 : 1;
  return kind === 'CODE' ? weight * 10 : weight;
}

export interface BufferedAnswer { answer: ExamAnswer; baseRevision: number; savedAt: number }
export function isBufferedAnswerConfirmed(buffered: BufferedAnswer, saved?: ExamAnswer): boolean {
  return !!saved && !answerChanged(buffered.answer, saved);
}
export function parseLanguageDraft(raw: string | null, language: ExamLanguage): string | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { language?: unknown; code?: unknown };
    return value.language === language && typeof value.code === 'string' && value.code.length <= 40000 ? value.code : null;
  } catch { return null; }
}
export function parseBufferedAnswer(raw: string | null, questionId: string): BufferedAnswer | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as BufferedAnswer;
    const answer = value.answer;
    if (!answer || answer.questionId !== questionId || !['python', 'java', 'cpp'].includes(answer.language) || typeof answer.code !== 'string' || answer.code.length > 40000 || typeof answer.marked !== 'boolean' || !Number.isInteger(value.baseRevision) || value.baseRevision < 0 || !Number.isFinite(value.savedAt)) return null;
    if (answer.choiceIndex !== null && (!Number.isInteger(answer.choiceIndex) || answer.choiceIndex < 0 || answer.choiceIndex > 3)) return null;
    return value;
  } catch { return null; }
}
