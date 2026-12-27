import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Plus, Send, MessageSquare, Copy, Check, ArrowRight, Search, Pencil, Trash2, RotateCcw, ArrowDown, BookOpen, Code2, Compass, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { assistantPost } from '../api/assistantRequest';
import { useConfig } from '../hooks/useSession';
import { PageTitle, Card, Loading, ErrorState } from '../components/Common';
import { Button } from '../components/ui/button';
import { ChatReply } from '../components/ChatReply';
import { AssistantHero } from '../components/AssistantHero';
import '../assistant-v2.css';
import '../assistant-workspace.css';

type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string };
type Thread = { id: string; title: string; messages: ChatMessage[] };
type Mode = 'general' | 'study' | 'coding' | 'career';
type Detail = 'auto' | 'brief' | 'detailed';
type SendPayload = { text: string; includeProfile: boolean; mode: Mode; detail: Detail };
const modes = [
  { id: 'general' as const, label: 'Everyday', icon: Sparkles },
  { id: 'study' as const, label: 'Study', icon: BookOpen },
  { id: 'coding' as const, label: 'Coding', icon: Code2 },
  { id: 'career' as const, label: 'Career', icon: Compass },
];
const starters = [
  ['Ask anything', 'Explain why the sky looks blue in simple Hinglish.'],
  ['Coding help', 'Explain JavaScript promises with a small code example.'],
  ['Write something', 'Help me write a polite email requesting an assignment deadline extension.'],
  ['Study a topic', 'Explain photosynthesis simply, then give me a short quiz.'],
  [
    'Interview prep',
    'Help me prepare for a software developer interview. Ask me about my experience first.',
  ],
  [
    'Resume help',
    'Mere resume ke project bullet points improve karne mein help karo. Mujhse project details poochho.',
  ],
  [
    'Learn a concept',
    'Explain database indexes with a simple example, then give me a practice question.',
  ],
  [
    'Plan my next step',
    'Help me choose a realistic learning goal for this week. Ask about my interests and time.',
  ],
];
const focusedStarters: Record<Exclude<Mode, 'general'>, string[][]> = {
  study: [
    ['Explain with examples', 'Teach me database indexes with an analogy, a worked example and a quick understanding check.'],
    ['Give me a hint', 'Help me solve a maths problem with hints first. Let me try before revealing the answer.'],
    ['Quiz me', 'Quiz me on operating systems, one question at a time, and explain my mistakes.'],
    ['Make revision notes', 'Help me turn my notes into a clear revision guide. I will paste the notes next.'],
  ],
  coding: [
    ['Debug together', 'Help me debug my code. I will paste the code, the expected result and the actual error.'],
    ['Dry run an algorithm', 'Explain binary search with a dry run, edge cases and its time and space complexity.'],
    ['Improve my approach', 'Review my solution for correctness and possible improvements. I will paste the problem and code.'],
    ['Compare languages', 'Show how a hash map works in Python, Java and C++ with small equivalent examples.'],
  ],
  career: [
    ['Prepare for interviews', 'Help me prepare for a software developer interview. Ask about my experience and target role.'],
    ['Improve a resume bullet', 'Mere project ke resume bullet points improve karo. Main actual project details share karunga.'],
    ['Choose a learning goal', 'Help me choose a realistic learning goal for this week based on my interests and time.'],
    ['Practice my introduction', 'Help me prepare a natural 60-second interview introduction using only the details I share.'],
  ],
};

export function Assistant({
  compact = false,
  active = true,
}: {
  compact?: boolean;
  active?: boolean;
}) {
  const config = useConfig();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [quickChat, setQuickChat] = useState<string | null>(null);
  const id = compact ? quickChat : params.get('chat');
  const threads = useQuery({
    queryKey: ['assistant-threads'],
    queryFn: () => api<Thread[]>('/assistant/threads'),
    enabled: !compact,
  });
  const chat = useQuery({
    queryKey: ['assistant-chat', id],
    queryFn: () => api<Thread>('/assistant/threads/' + id),
    enabled: !!id && active,
  });
  const [text, setText] = useState('');
  const [mode, setMode] = useState<Mode>('general');
  const [detail, setDetail] = useState<Detail>('auto');
  const [search, setSearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 901px)').matches);
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [historyError, setHistoryError] = useState<unknown>(null);
  const [failed, setFailed] = useState<SendPayload | null>(null);
  const [showLatest, setShowLatest] = useState(false);
  const [includeProfile, setIncludeProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState('');
  const messages = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const followLatest = useRef(true);
  const request = useRef<{ signature: string; id: string } | null>(null);
  const sending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const activeChat = useRef(id);
  const [waitingSeconds, setWaitingSeconds] = useState(0);
  const [pending, setPending] = useState('');
  const available = config.data?.aiAvailable === true;
  const filteredThreads = threads.data?.filter(thread => thread.title.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()));
  const suggestions = mode === 'general' ? starters : focusedStarters[mode];
  const visibleSuggestions = compact ? suggestions.slice(0, 4) : mode === 'general' ? [starters[1], starters[3], starters[4], starters[7]] : suggestions;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (activeChat.current !== id) {
      controller.current?.abort();
      setError(null); setFailed(null);
    }
    activeChat.current = id;
    followLatest.current = true;
    setShowLatest(false);
  }, [id]);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    setWaitingSeconds(0);
    const timer = window.setInterval(
      () => setWaitingSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    if (!active) return;
    if (!followLatest.current) { setShowLatest(true); return; }
    const frame = requestAnimationFrame(() => {
      if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [chat.data?.messages.length, busy, active, id]);

  function selectChat(next?: string) {
    if (sending.current || managing) return;
    if (compact) setQuickChat(next || null);
    else setParams(next ? { chat: next } : {});
    setText('');
    setCopied('');
    setError(null);
    setFailed(null);
    setEditing(null);
    setDeleting(null);
    followLatest.current = true;
    setShowLatest(false);
    request.current = null;
  }

  async function send(event?: React.FormEvent, retryPayload?: SendPayload) {
    event?.preventDefault();
    const payload = retryPayload || { text: text.trim(), includeProfile, mode, detail };
    if (!payload.text.trim() || sending.current || managing || !available || chat.error || (!!id && chat.isLoading))
      return;
    sending.current = true;
    followLatest.current = true;
    setShowLatest(false);
    setPending(payload.text.trim());
    setBusy(true);
    setError(null);
    setFailed(null);
    let targetThread = id;
    try {
      controller.current = new AbortController();
      const signal = controller.current.signal;
      const threadId =
        id || (await assistantPost<{ id: string }>('/assistant/threads', undefined, signal)).id;
      signal.throwIfAborted();
      targetThread = threadId;
      if (!id) {
        activeChat.current = threadId;
        if (compact) setQuickChat(threadId);
        else setParams({ chat: threadId });
      }
      const signature = JSON.stringify([threadId, payload.text.trim(), payload.includeProfile, payload.mode, payload.detail]);
      if (request.current?.signature !== signature)
        request.current = { signature, id: crypto.randomUUID() };
      const result = await assistantPost<Thread>(
        '/assistant/threads/' + threadId + '/messages',
        {
          ...payload,
          text: payload.text.trim(),
          requestId: request.current.id,
        },
        signal,
      );
      await client.cancelQueries({ queryKey: ['assistant-chat', threadId] });
      client.setQueryData(['assistant-chat', threadId], result);
      client.invalidateQueries({ queryKey: ['assistant-threads'] });
      if (activeChat.current === threadId)
        setText(current => current.trim() === payload.text.trim() ? '' : current);
      request.current = null;
    } catch (e) {
      if (activeChat.current === targetThread) {
        setError(e);
        setFailed(payload);
      }
    } finally {
      sending.current = false;
      controller.current = null;
      setPending('');
      setBusy(false);
    }
  }

  async function manageChat(threadId: string, action: 'rename' | 'delete') {
    if (busy || managing || (action === 'rename' && !title.trim())) return;
    setManaging(true);
    setHistoryError(null);
    try {
      await api('/assistant/threads/' + threadId, action === 'rename'
        ? { method: 'PUT', body: JSON.stringify({ title: title.trim() }) }
        : { method: 'DELETE' });
      if (action === 'delete') {
        client.removeQueries({ queryKey: ['assistant-chat', threadId] });
        if (activeChat.current === threadId) {
          if (compact) setQuickChat(null); else setParams({});
          setText(''); setError(null); setFailed(null); request.current = null;
        }
      } else await client.invalidateQueries({ queryKey: ['assistant-chat', threadId] });
      await client.invalidateQueries({ queryKey: ['assistant-threads'] });
      setEditing(null); setDeleting(null);
      toast.success(action === 'rename' ? 'Conversation renamed' : 'Conversation deleted');
    } catch (cause) { setHistoryError(cause); }
    finally { setManaging(false); }
  }

  function jumpToLatest() {
    followLatest.current = true;
    setShowLatest(false);
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }

  return (
    <div className={(compact ? 'assistant-compact' : 'assistant-full') + ' assistant-v2' + (!compact && (chat.data?.messages.length || busy) ? ' is-conversation' : '')}>
      {!compact && !id && <AssistantHero onStart={() => composer.current?.focus()} />}
      {!compact && (
        <PageTitle
          title="Ask a question. Explore an idea."
          description="Coding, studies, writing, general knowledge, or your next career step. Ask in English, Hindi, or Hinglish."
          action={
            <div className="assistant-heading-actions">
              <Button variant="secondary" aria-expanded={historyOpen} aria-controls="assistant-history-panel" onClick={() => setHistoryOpen(open => !open)}>
                {historyOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
                {historyOpen ? 'Hide history' : 'Show history'}
              </Button>
              <Button variant="secondary" disabled={busy || managing} onClick={() => selectChat()}>
                <Plus size={16} />
                New chat
              </Button>
            </div>
          }
        />
      )}
      <div className={'assistant-layout' + (!compact ? ' assistant-workspace-layout' + (historyOpen ? '' : ' is-history-hidden') : '')}>
        {!compact && (
          <aside id="assistant-history-panel" className="assistant-history-panel" aria-label="Saved conversations" hidden={!historyOpen}>
          <Card className="assistant-history">
            <h2>
              <MessageSquare size={17} />
              Your conversations
            </h2>
            <p className="small muted">
              Saved to your account.
            </p>
            <label className="assistant-history-search"><Search size={15} /><span className="assistant-sr-only">Search conversations</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a conversation…" /></label>
            {threads.isLoading ? (
              <Loading />
            ) : threads.error ? (
              <ErrorState error={threads.error} retry={() => threads.refetch()} />
            ) : filteredThreads?.length ? (
              <nav aria-label="Chat history">
                {filteredThreads.map((thread) => (
                  <div className={'assistant-history-row' + (id === thread.id ? ' is-current' : '')} key={thread.id}>
                    <div className="assistant-history-item">
                      <button type="button" disabled={busy || managing} className={id === thread.id ? 'selected' : ''} onClick={() => selectChat(thread.id)} aria-current={id === thread.id ? 'page' : undefined}><MessageSquare size={14} /><span>{thread.title}</span></button>
                      <div className="assistant-history-actions">
                        <button type="button" disabled={busy || managing} aria-label={'Rename ' + thread.title} title="Rename conversation" onClick={() => { setEditing(thread.id); setTitle(thread.title); setDeleting(null); setHistoryError(null); }}><Pencil size={13} /></button>
                        <button type="button" disabled={busy || managing} aria-label={'Delete ' + thread.title} title="Delete conversation" onClick={() => { setDeleting(thread.id); setEditing(null); setHistoryError(null); }}><Trash2 size={13} /></button>
                      </div>
                    </div>
                    {editing === thread.id && <form className="assistant-history-edit" onSubmit={event => { event.preventDefault(); void manageChat(thread.id, 'rename'); }}>
                      <label htmlFor={'chat-title-' + thread.id}>Conversation name</label><input id={'chat-title-' + thread.id} autoFocus value={title} onChange={event => setTitle(event.target.value)} maxLength={100} disabled={managing} />
                      <div><Button size="sm" type="submit" disabled={busy || managing || !title.trim()}><Check size={13} />Save</Button><Button size="sm" type="button" variant="ghost" disabled={managing} onClick={() => setEditing(null)}>Cancel</Button></div>
                    </form>}
                    {deleting === thread.id && <div className="assistant-delete-confirm" role="group" aria-label="Confirm conversation deletion"><p>Delete this chat and its messages? This cannot be undone.</p><div><Button size="sm" type="button" variant="secondary" disabled={busy || managing} onClick={() => void manageChat(thread.id, 'delete')}><Trash2 size={13} />Delete chat</Button><Button size="sm" type="button" variant="ghost" disabled={managing} onClick={() => setDeleting(null)}>Keep chat</Button></div></div>}
                  </div>
                ))}
              </nav>
            ) : (
              <p className="small muted">
                {search.trim() ? 'No matching conversations. Try another search.' : 'Your conversations will appear here after you start chatting.'}
              </p>
            )}
            {!!historyError && <ErrorState error={historyError} />}
            <div className="assistant-shortcuts">
              <Link to="/app/codelab">CodeLab <ArrowRight size={14} /></Link>
              <Link to="/app/algotheatre">AlgoTheatre <ArrowRight size={14} /></Link>
              <Link to="/app/resumes">
                Resume analyzer <ArrowRight size={14} />
              </Link>
              <Link to="/app/interviews">
                Practice interviews <ArrowRight size={14} />
              </Link>
              <Link to="/app/roadmap">
                Career roadmap <ArrowRight size={14} />
              </Link>
            </div>
          </Card>
          </aside>
        )}
        <Card className="assistant-chat">
          {!compact && (
            <div className="assistant-chat-header">
              <span className="mini-icon purple">
                <Sparkles size={20} />
              </span>
              <div>
                <h2>SkillNex Assistant</h2>
                <span className="small muted">
                  {available
                    ? 'AI provider configured · Review important advice'
                    : 'Waiting for AI connection'}
                </span>
              </div>
            </div>
          )}
          {compact && (
            <div className="assistant-quick-actions">
              <span className="small muted">
                {available ? 'Ask in English, Hindi or Hinglish' : 'Waiting for AI connection'}
              </span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => selectChat()}>
                <Plus size={14} />
                New
              </Button>
              <Button size="sm" variant="ghost" asChild disabled={busy}>
                <Link
                  aria-disabled={busy}
                  onClick={(e) => {
                    if (busy) e.preventDefault();
                  }}
                  to={'/app/assistant' + (id ? '?chat=' + encodeURIComponent(id) : '')}
                >
                  History <ArrowRight size={14} />
                </Link>
              </Button>
            </div>
          )}
          <div className="assistant-preferences">
            <div className="assistant-mode-tabs" role="group" aria-label="Conversation mode">{modes.map(item => { const Icon = item.icon; return <button type="button" key={item.id} aria-pressed={mode === item.id} disabled={busy} onClick={() => setMode(item.id)}><Icon size={14} /><span>{item.label}</span></button>; })}</div>
            <label className="assistant-detail"><span>Reply length</span><select aria-label="Reply length" value={detail} disabled={busy} onChange={event => setDetail(event.target.value as Detail)}><option value="auto">Auto</option><option value="brief">Brief</option><option value="detailed">Detailed</option></select></label>
          </div>
          {!available && !config.isLoading && !config.error && (
            <div className="assistant-setup" role="status">
              <strong>AI chat has not been set up yet</strong>
              <p>
                The site owner needs to connect an AI provider before replies are available.
                Your message will stay here while setup is completed.
              </p>
              <details>
                <summary>Setup guidance for the site owner</summary>
                <ol>
                  <li>
                    For a hosted website, add your AI provider credentials and selected model in
                    your hosting settings, then restart the service.
                  </li>
                  <li>
                    For a local installation, use the AI settings file included with SkillNex,
                    then restart the app.
                  </li>
                </ol>
                <p>Keep provider credentials private. Never paste them into this chat.</p>
              </details>
              <Button
                size="sm"
                variant="secondary"
                disabled={config.isFetching}
                onClick={() => config.refetch()}
              >
                Check setup
              </Button>
            </div>
          )}
          {config.error && <ErrorState error={config.error} retry={() => config.refetch()} />}
          <div
            ref={messages}
            className="assistant-messages"
            role="log"
            aria-label="Conversation"
            aria-live="polite"
            aria-busy={busy}
            onScroll={event => { const panel = event.currentTarget; const nearBottom = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 72; followLatest.current = nearBottom; if (nearBottom) setShowLatest(false); }}
          >
            {id && chat.isLoading ? (
              <Loading />
            ) : chat.error ? (
              <ErrorState error={chat.error} retry={() => chat.refetch()} />
            ) : chat.data?.messages.length ? (
              chat.data.messages.map((message) => (
                <article key={message.id} className={'chat-message ' + message.role}>
                  <div className="chat-message-label">
                    {message.role === 'assistant' ? <Sparkles size={14} /> : null}
                    {message.role === 'assistant' ? 'SkillNex · AI' : 'You'}
                  </div>
                  <div className="chat-message-content">
                    {message.role === 'assistant' ? (
                      <ChatReply content={message.content} />
                    ) : (
                      message.content
                    )}
                  </div>
                  {message.role === 'assistant' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Copy assistant reply"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(message.content);
                          setCopied(message.id);
                        } catch {
                          toast.error('Copy unavailable. You can select and copy the text.');
                        }
                      }}
                    >
                      {copied === message.id ? <Check size={13} /> : <Copy size={13} />}
                      {copied === message.id ? 'Copied' : 'Copy'}
                    </Button>
                  )}
                </article>
              ))
            ) : busy ? null : (
              <div className="assistant-welcome">
                <div className="ai-orb">
                  <Sparkles size={32} />
                </div>
                <h2>What’s on your mind?</h2>
                <p className="muted">Ask a question, solve a doubt, or create something.</p>
                <div className="assistant-starters">
                  {visibleSuggestions.map(([label, prompt]) => (
                    <button key={label} disabled={busy} onClick={() => { setText(prompt); composer.current?.focus(); }}>
                      <strong>{label}</strong>
                      <span>{prompt}</span>
                      <ArrowRight size={16} />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {busy && (
              <>
                <article className="chat-message user">
                  <div className="chat-message-label">You · Sending</div>
                  <div className="chat-message-content">{pending}</div>
                </article>
                <div className="assistant-wait-actions">
                  <div className="assistant-thinking" role="status">
                    <Sparkles size={16} />
                    Preparing your reply… <span aria-hidden="true">{waitingSeconds}s</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => controller.current?.abort()}
                  >
                    Stop waiting
                  </Button>
                </div>
                {waitingSeconds >= 10 && (
                  <p className="assistant-slow-note">
                    The AI provider is taking longer than usual. You can minimize this chat while
                    waiting.
                  </p>
                )}
              </>
            )}
          </div>
          {showLatest && <button type="button" className="assistant-jump-latest" onClick={jumpToLatest}><ArrowDown size={14} />Latest message</button>}
          {!!error && <div className="assistant-send-error"><ErrorState error={error} />{failed && <Button type="button" variant="secondary" size="sm" disabled={busy || managing || !available || !!chat.error} onClick={() => void send(undefined, failed)}><RotateCcw size={14} />Retry this message</Button>}<p className="small muted">Your draft is kept. Retrying the same message will not duplicate a saved reply.</p></div>}
          <form className="assistant-composer" onSubmit={send}>
            <label htmlFor={compact ? 'quick-assistant-message' : 'assistant-message'}>
              Your message
            </label>
            <textarea
              ref={composer}
              id={compact ? 'quick-assistant-message' : 'assistant-message'}
              value={text}
              disabled={busy}
              onChange={(e) => setText(e.target.value)}
              maxLength={12000}
              rows={compact ? 2 : 3}
              placeholder={mode === 'coding' ? 'Paste your code, expected result and the error you’re seeing…' : 'Ask a question or follow up on our conversation…'}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="assistant-compose-actions">
              <label className="assistant-profile">
                <input
                  type="checkbox"
                  checked={includeProfile}
                  disabled={busy}
                  onChange={(e) => setIncludeProfile(e.target.checked)}
                />
                Include my career profile
              </label>
              <span className="small muted">{text.length.toLocaleString()}/12,000</span>
              <Button
                type="submit"
                disabled={
                  busy || managing || !available || !text.trim() || !!chat.error || (!!id && chat.isLoading)
                }
              >
                <Send size={15} />
                {busy ? 'Sending…' : 'Send message'}
              </Button>
            </div>
            <p className="small muted">
              Enter to send · Shift+Enter for a new line. Messages go to your configured AI
              provider.
              {includeProfile && ' Your course, branch, goal, skills and projects are included.'} AI
              can make mistakes and has no live web search. Verify important details.
            </p>
          </form>
        </Card>
      </div>
    </div>
  );
}
