import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Camera, CameraOff, Loader2, Maximize, Mic, MicOff, Minimize, ShieldCheck } from 'lucide-react';
import './browser-checks.css';

export type BrowserCheckKind = 'FOCUS_LOST' | 'FULLSCREEN_EXIT' | 'PASTE_BLOCKED' | 'COPY_BLOCKED' | 'CAMERA_ON' | 'CAMERA_OFF' | 'MIC_ON' | 'MIC_OFF';
type CheckContext = { attemptId: string; apiBase: string };
type ActiveContext = CheckContext & { active: boolean };
type DeviceState = 'off' | 'starting' | 'on' | 'blocked';
type Budget = { windowAt: number; count: number; pausedUntil: number; capped: boolean; recent: Partial<Record<BrowserCheckKind, number>> };
const budgets = new Map<string, Budget>();

/** Only small enumerated status events are sent. No clipboard contents or media leave this component. */
export async function recordBrowserCheck({ attemptId, apiBase, kind }: CheckContext & { kind: BrowserCheckKind }): Promise<void> {
  const base = apiBase.replace(/\/$/, '').replace(/^\/api(?=\/)/, '');
  if (!['/exams', '/exam-access'].includes(base) || !attemptId) return;
  const key = `${base}:${attemptId}`, now = Date.now();
  if (!budgets.has(key)) {
    if (budgets.size >= 128) budgets.delete(budgets.keys().next().value!);
    budgets.set(key, { windowAt: now, count: 0, pausedUntil: 0, capped: false, recent: {} });
  }
  const budget = budgets.get(key)!;
  if (now - budget.windowAt >= 600000) { budget.windowAt = now; budget.count = 0; }
  if (budget.capped || budget.pausedUntil > now || budget.count >= 100) return;
  const deviceEvent = kind.startsWith('CAMERA_') || kind.startsWith('MIC_');
  if (!deviceEvent && now - (budget.recent[kind] ?? 0) < 3000) return;
  budget.recent[kind] = now; budget.count++;
  const response = await fetch(`/api${base}/attempts/${encodeURIComponent(attemptId)}/checkins`, {
    method: 'POST', credentials: 'include', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId: crypto.randomUUID(), kind }),
  });
  if (response.status === 429) { budget.pausedUntil = now + 600000; return; }
  if (!response.ok) throw new Error('Browser check updates are temporarily unavailable. Your answers can still save.');
  const result = await response.json() as { limitReached?: boolean };
  if (result.limitReached) budget.capped = true;
}

/** Apply these handlers to the code-editor wrapper, not the entire question page. */
export function useExamClipboard({ attemptId, apiBase, active }: ActiveContext) {
  const block = useCallback((event: { preventDefault(): void; stopPropagation(): void }, kind: BrowserCheckKind) => {
    if (!active) return;
    event.preventDefault(); event.stopPropagation();
    void recordBrowserCheck({ attemptId, apiBase, kind }).catch(() => { /* Answer saving remains available. */ });
  }, [attemptId, apiBase, active]);
  return {
    onCopyCapture: (event: ClipboardEvent<HTMLDivElement>) => block(event, 'COPY_BLOCKED'),
    onCutCapture: (event: ClipboardEvent<HTMLDivElement>) => block(event, 'COPY_BLOCKED'),
    onPasteCapture: (event: ClipboardEvent<HTMLDivElement>) => block(event, 'PASTE_BLOCKED'),
    onDropCapture: (event: DragEvent<HTMLDivElement>) => block(event, 'PASTE_BLOCKED'),
    onBeforeInputCapture: (event: FormEvent<HTMLDivElement>) => {
      const inputType = (event.nativeEvent as InputEvent).inputType;
      if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop') block(event, 'PASTE_BLOCKED');
      if (inputType === 'deleteByCut') block(event, 'COPY_BLOCKED');
    },
    onKeyDownCapture: (event: KeyboardEvent<HTMLDivElement>) => {
      const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
      if ((command && key === 'v') || (event.shiftKey && key === 'insert')) block(event, 'PASTE_BLOCKED');
      else if ((command && (key === 'c' || key === 'x')) || (event.ctrlKey && key === 'insert')) block(event, 'COPY_BLOCKED');
    },
  };
}

export function BrowserChecks({ enabled, attemptId, apiBase, active }: ActiveContext & { enabled: boolean }) {
  const [camera, setCamera] = useState<DeviceState>('off');
  const [microphone, setMicrophone] = useState<DeviceState>('off');
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const cameraStream = useRef<MediaStream | null>(null), microphoneStream = useRef<MediaStream | null>(null);
  const cameraRequest = useRef(0), microphoneRequest = useRef(0), fullscreenRequest = useRef(0);
  const permissionsPending = useRef(0), mounted = useRef(false), enteredFullscreen = useRef(false);
  const canReport = useRef(false);
  canReport.current = enabled && active;

  const report = useCallback((kind: BrowserCheckKind) => {
    if (!canReport.current) return;
    void recordBrowserCheck({ attemptId, apiBase, kind }).catch(error => {
      if (mounted.current) setNotice(error instanceof Error ? error.message : 'Browser check update could not be saved.');
    });
  }, [attemptId, apiBase]);

  const stopCamera = useCallback((shareStatus = true) => {
    cameraRequest.current++;
    const stream = cameraStream.current; cameraStream.current = null;
    stream?.getTracks().forEach(track => track.stop());
    if (video.current) video.current.srcObject = null;
    if (mounted.current) setCamera('off');
    if (stream && shareStatus) report('CAMERA_OFF');
  }, [report]);
  const stopMicrophone = useCallback((shareStatus = true) => {
    microphoneRequest.current++;
    const stream = microphoneStream.current; microphoneStream.current = null;
    stream?.getTracks().forEach(track => track.stop());
    if (mounted.current) setMicrophone('off');
    if (stream && shareStatus) report('MIC_OFF');
  }, [report]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopCamera(); stopMicrophone(); fullscreenRequest.current++;
      if (enteredFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      enteredFullscreen.current = false;
    };
  }, [stopCamera, stopMicrophone]);

  useEffect(() => {
    if (!enabled || !active) {
      stopCamera(false); stopMicrophone(false); fullscreenRequest.current++;
      if (enteredFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      enteredFullscreen.current = false;
      return;
    }
    let wasFullscreen = !!document.fullscreenElement;
    setFullscreen(wasFullscreen);
    const focusLost = () => { if (!permissionsPending.current) report('FOCUS_LOST'); };
    const hidden = () => { if (document.hidden) focusLost(); };
    const changed = () => {
      const current = !!document.fullscreenElement;
      setFullscreen(current);
      if (wasFullscreen && !current) report('FULLSCREEN_EXIT');
      wasFullscreen = current;
    };
    window.addEventListener('blur', focusLost);
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      window.removeEventListener('blur', focusLost);
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('fullscreenchange', changed);
    };
  }, [enabled, active, report, stopCamera, stopMicrophone]);

  useEffect(() => {
    if (video.current) {
      video.current.srcObject = cameraStream.current;
      if (cameraStream.current) void video.current.play().catch(() => {});
    }
  }, [camera]);

  const toggleCamera = async () => {
    if (!canReport.current) return;
    if (cameraStream.current || camera === 'starting') { stopCamera(); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setNotice('Camera access is unavailable in this browser. You can continue your test.'); return; }
    const request = ++cameraRequest.current;
    setCamera('starting'); setNotice(''); permissionsPending.current++;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 480 }, height: { ideal: 270 } }, audio: false });
      if (!mounted.current || !canReport.current || request !== cameraRequest.current) { stream.getTracks().forEach(track => track.stop()); return; }
      cameraStream.current = stream;
      stream.getVideoTracks().forEach(track => { track.onended = () => { if (cameraStream.current === stream) stopCamera(); }; });
      setCamera('on'); report('CAMERA_ON');
    } catch {
      if (mounted.current && request === cameraRequest.current) { setCamera('blocked'); setNotice('Camera access was not granted or the device is busy. Your test can continue.'); }
    } finally { permissionsPending.current = Math.max(0, permissionsPending.current - 1); }
  };

  const toggleMicrophone = async () => {
    if (!canReport.current) return;
    if (microphoneStream.current || microphone === 'starting') { stopMicrophone(); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setNotice('Microphone access is unavailable in this browser. You can continue your test.'); return; }
    const request = ++microphoneRequest.current;
    setMicrophone('starting'); setNotice(''); permissionsPending.current++;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (!mounted.current || !canReport.current || request !== microphoneRequest.current) { stream.getTracks().forEach(track => track.stop()); return; }
      microphoneStream.current = stream;
      stream.getAudioTracks().forEach(track => { track.onended = () => { if (microphoneStream.current === stream) stopMicrophone(); }; });
      setMicrophone('on'); report('MIC_ON');
    } catch {
      if (mounted.current && request === microphoneRequest.current) { setMicrophone('blocked'); setNotice('Microphone access was not granted or the device is busy. Your test can continue.'); }
    } finally { permissionsPending.current = Math.max(0, permissionsPending.current - 1); }
  };

  const toggleFullscreen = async () => {
    if (!canReport.current) return;
    const request = ++fullscreenRequest.current;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        if (!document.documentElement.requestFullscreen) { setNotice('Fullscreen is not supported here. Your test can continue.'); return; }
        await document.documentElement.requestFullscreen();
        if (!mounted.current || !canReport.current || request !== fullscreenRequest.current) {
          if (document.fullscreenElement) await document.exitFullscreen();
          return;
        }
        enteredFullscreen.current = true;
      }
    } catch { if (mounted.current) setNotice('Fullscreen was not enabled. Your test can continue.'); }
  };

  if (!enabled) return null;
  return <section className="eg-browser-checks" aria-label="Optional browser checks">
    <details>
      <summary><ShieldCheck size={17} /><strong>Browser checks</strong><span>Optional camera & microphone</span></summary>
      <div className="eg-browser-checks-content">
        <p>Camera and microphone start only when you choose. Their audio/video stays on this device and is never recorded or sent to the creator. Only on/off status and tab/fullscreen event counts are shared.</p>
        <div className="eg-browser-checks-controls">
          <button type="button" onClick={() => void toggleFullscreen()} disabled={!active}>{fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}{fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}</button>
          <button type="button" aria-pressed={camera === 'on'} onClick={() => void toggleCamera()} disabled={!active}>{camera === 'starting' ? <Loader2 size={16} className="eg-browser-checks-spin" /> : camera === 'on' ? <CameraOff size={16} /> : <Camera size={16} />}{camera === 'starting' ? 'Cancel camera request' : camera === 'on' ? 'Turn camera off' : 'Enable camera'}</button>
          <button type="button" aria-pressed={microphone === 'on'} onClick={() => void toggleMicrophone()} disabled={!active}>{microphone === 'starting' ? <Loader2 size={16} className="eg-browser-checks-spin" /> : microphone === 'on' ? <MicOff size={16} /> : <Mic size={16} />}{microphone === 'starting' ? 'Cancel microphone request' : microphone === 'on' ? 'Turn microphone off' : 'Enable microphone'}</button>
        </div>
        <div className="eg-browser-checks-status"><span>Camera: {camera === 'on' ? 'on · local preview' : camera === 'starting' ? 'waiting for permission' : camera === 'blocked' ? 'unavailable' : 'off'}</span><span>Microphone: {microphone === 'on' ? 'on · local only' : microphone === 'starting' ? 'waiting for permission' : microphone === 'blocked' ? 'unavailable' : 'off'}</span></div>
        {camera === 'on' && <video ref={video} autoPlay muted playsInline className="eg-browser-checks-preview" aria-label="Your local camera preview, not shared" />}
        {notice && <p className="eg-browser-checks-notice" role="status">{notice}</p>}
        <p className="eg-browser-checks-note">These are browser-reported signals, not proof of cheating or continuous supervision. Browser clipboard blocking cannot prevent screenshots or activity outside this page.</p>
      </div>
    </details>
    <p className="eg-browser-checks-caption">{active ? 'Tab and fullscreen changes are reported while this test is active.' : 'Browser checks are inactive. Camera and microphone are off.'}</p>
  </section>;
}
