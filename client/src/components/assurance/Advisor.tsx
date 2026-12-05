import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useChat } from "@ai-sdk/react";
import { TextStreamChatTransport, type UIMessage } from "ai";
import { Headphones, MessageCircle, Mic, MicOff, Send, Square, Volume2, VolumeX, X, Maximize2, Minimize2 } from "lucide-react";
import { ObservationIntake, RegulationReader } from "./AdvisorTools";
import { getAdvisorFocus, onAdvisorFocus, type AdvisorFocus } from "./advisorContext";
import "./advisor.css";

type VoiceInfo = { enabled: boolean; voiceId: string } | null;
type Mode = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

const SUGGESTIONS = [
  "What are the Part 21 deadlines?",
  "What does 10 CFR 21.21(a)(2) require?",
  "What does an auditor check on postings?",
  "Tell me what happened in this audit",
];

function messageText(message: UIMessage) {
  return message.parts.filter(part => part.type === "text").map(part => (part as { text: string }).text).join("");
}

// ── Speech in ───────────────────────────────────────────────────────────────
// Energy-based voice activity detection, adapted from the approach in Jarvis: listen to the
// microphone level, start a clip when someone speaks, end it after a short silence.
function useVoiceCapture(onClip: (blob: Blob) => void, onSpeechStart: () => void) {
  const stream = useRef<MediaStream | null>(null);
  const context = useRef<AudioContext | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const frame = useRef<number>(0);
  const state = useRef({ speaking: false, loudSince: 0, quietSince: 0, startedAt: 0, continuous: false });
  const [level, setLevel] = useState(0);
  const [active, setActive] = useState(false);

  const stopRecorder = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  const startRecorder = useCallback(() => {
    if (!stream.current) return;
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => (window as any).MediaRecorder?.isTypeSupported?.(t)) ?? "";
    const rec = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    chunks.current = [];
    rec.ondataavailable = event => event.data.size && chunks.current.push(event.data);
    rec.onstop = () => {
      const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
      const long = Date.now() - state.current.startedAt > 450;
      if (blob.size > 2000 && long) onClip(blob);
    };
    rec.start();
    recorder.current = rec;
    state.current.startedAt = Date.now();
  }, [onClip]);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    stopRecorder();
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    void context.current?.close().catch(() => undefined);
    context.current = null;
    state.current.speaking = false;
    setActive(false);
    setLevel(0);
  }, [stopRecorder]);

  const start = useCallback(async (continuous: boolean) => {
    stop();
    const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    stream.current = media;
    const ctx = new AudioContext();
    context.current = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(media).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    state.current = { speaking: false, loudSince: 0, quietSince: 0, startedAt: 0, continuous };
    setActive(true);
    if (!continuous) {
      startRecorder();
      state.current.speaking = true;
    }
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      setLevel(Math.min(1, rms * 12));
      const now = Date.now();
      const s = state.current;
      if (s.continuous) {
        const loud = rms > 0.025;
        if (loud) {
          s.quietSince = 0;
          if (!s.speaking) {
            s.loudSince ||= now;
            if (now - s.loudSince > 140) {
              s.speaking = true;
              onSpeechStart();
              startRecorder();
            }
          }
        } else {
          s.loudSince = 0;
          if (s.speaking) {
            s.quietSince ||= now;
            if (now - s.quietSince > 950) {
              s.speaking = false;
              stopRecorder();
            }
          }
        }
      }
      frame.current = requestAnimationFrame(tick);
    };
    tick();
  }, [onSpeechStart, startRecorder, stop, stopRecorder]);

  /** For tap-to-talk: finish the current clip and stop listening. */
  const finish = useCallback(() => {
    stopRecorder();
    setTimeout(stop, 50);
  }, [stop, stopRecorder]);

  useEffect(() => stop, [stop]);
  return { start, stop, finish, level, active };
}

// Browser speech recognition, used when no ElevenLabs key is set up.
function browserRecognizer() {
  const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export function Advisor({ auditId, lensId, screen }: { auditId?: string; lensId?: string; screen?: string }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [voice, setVoice] = useState<VoiceInfo>(null);
  const [speakReplies, setSpeakReplies] = useState(() => {
    try { return localStorage.getItem("advisor:speak") !== "off"; } catch { return true; }
  });
  const [handsFree, setHandsFree] = useState(false);
  const [mode, setMode] = useState<Mode>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"ask" | "read" | "observe">("ask");
  const [focus, setFocus] = useState<AdvisorFocus>(getAdvisorFocus());
  useEffect(() => onAdvisorFocus(setFocus), []);
  // One entry per AI answer, in order: its trace record and grounding check result.
  const [traces, setTraces] = useState<{ traceId: string | null; grounding: string | null }[]>([]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const lastSpoken = useRef<string>("");
  const contextRef = useRef({ auditId, lensId, screen });
  contextRef.current = { auditId, lensId, screen };

  const transport = useMemo(
    () =>
      new TextStreamChatTransport<UIMessage>({
        api: "/api/advisor/chat",
        credentials: "include",
        body: () => ({ ...contextRef.current, ...getAdvisorFocus() }),
        fetch: (async (url: RequestInfo | URL, init?: RequestInit) => {
          const res = await fetch(url, init);
          if (res.ok) setTraces(list => [...list, { traceId: res.headers.get("x-ai-trace-id"), grounding: res.headers.get("x-ai-grounding") }]);
          return res;
        }) as typeof fetch,
      }),
    []
  );
  const { messages, sendMessage, status, stop: stopChat, error, setMessages } = useChat({ transport });

  useEffect(() => {
    if (!open || voice) return;
    fetch("/api/advisor/voice", { credentials: "include" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => setVoice(data ? { enabled: Boolean(data.enabled), voiceId: data.voiceId } : { enabled: false, voiceId: "" }))
      .catch(() => setVoice({ enabled: false, voiceId: "" }));
  }, [open, voice]);

  useEffect(() => {
    try { localStorage.setItem("advisor:speak", speakReplies ? "on" : "off"); } catch { /* storage unavailable */ }
  }, [speakReplies]);

  const stopSpeaking = useCallback(() => {
    if (audio.current) {
      audio.current.pause();
      audio.current.src = "";
    }
    window.speechSynthesis?.cancel();
  }, []);

  const send = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    stopSpeaking();
    setNotice(null);
    void sendMessage({ text: clean });
    setInput("");
  }, [sendMessage, stopSpeaking]);

  const onClip = useCallback(async (blob: Blob) => {
    setMode("transcribing");
    try {
      const res = await fetch("/api/advisor/transcribe", { method: "POST", credentials: "include", headers: { "content-type": blob.type || "audio/webm" }, body: blob });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "I couldn't hear that.");
      if (data.text) send(data.text);
      else setNotice("I didn't catch anything. Try again.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setMode(current => (current === "transcribing" ? "idle" : current));
    }
  }, [send]);

  const capture = useVoiceCapture(onClip, stopSpeaking); // speaking over the advisor stops it (barge-in)

  // Speak the newest finished answer.
  useEffect(() => {
    if (status !== "ready" || !speakReplies) return;
    const last = [...messages].reverse().find(m => m.role === "assistant");
    if (!last || last.id === lastSpoken.current) return;
    lastSpoken.current = last.id;
    const text = messageText(last);
    if (!text) return;
    setMode("speaking");
    const done = () => setMode("idle");
    if (voice?.enabled) {
      fetch("/api/advisor/speak", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) })
        .then(async res => {
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Voice failed.");
          const url = URL.createObjectURL(await res.blob());
          audio.current ??= new Audio();
          audio.current.src = url;
          audio.current.onended = () => { URL.revokeObjectURL(url); done(); };
          await audio.current.play();
        })
        .catch(err => { setNotice(err instanceof Error ? err.message : String(err)); done(); });
    } else if (window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.onend = done;
      window.speechSynthesis.speak(utterance);
    } else done();
  }, [messages, status, speakReplies, voice]);

  useEffect(() => {
    if (status === "submitted" || status === "streaming") setMode("thinking");
    else if (mode === "thinking") setMode("idle");
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  const startTalking = async () => {
    setNotice(null);
    stopSpeaking();
    if (voice?.enabled) {
      try {
        await capture.start(false);
        setMode("listening");
      } catch {
        setNotice("Microphone access was blocked. Allow the microphone for this site and try again.");
      }
      return;
    }
    const rec = browserRecognizer();
    if (!rec) {
      setNotice("Voice input needs Chrome or Edge, or an administrator can turn on ElevenLabs voice.");
      return;
    }
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (event: any) => send(String(event.results?.[0]?.[0]?.transcript ?? ""));
    rec.onerror = () => setNotice("I couldn't hear that. Try again.");
    rec.onend = () => setMode(current => (current === "listening" ? "idle" : current));
    rec.start();
    setMode("listening");
  };
  const stopTalking = () => {
    if (capture.active) capture.finish();
    setMode(current => (current === "listening" ? "idle" : current));
  };

  const toggleHandsFree = async () => {
    if (handsFree) {
      capture.stop();
      setHandsFree(false);
      setMode("idle");
      return;
    }
    if (!voice?.enabled) {
      setNotice("Hands-free conversation needs the ElevenLabs voice. An administrator can add the key under People & AI → Voice.");
      return;
    }
    try {
      await capture.start(true);
      setHandsFree(true);
      setSpeakReplies(true);
      setNotice("Listening. Just talk; pause when you're done. Talk over me to interrupt.");
    } catch {
      setNotice("Microphone access was blocked. Allow the microphone for this site and try again.");
    }
  };

  useEffect(() => {
    if (!open) {
      capture.stop();
      setHandsFree(false);
      stopSpeaking();
      setMode("idle");
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(input);
  };

  const busy = status === "submitted" || status === "streaming";
  const modeLabel = mode === "listening" ? (handsFree ? "Listening…" : "Listening — tap the mic when you're done") : mode === "transcribing" ? "Turning speech into text…" : mode === "thinking" ? "Thinking…" : mode === "speaking" ? "Speaking — talk to interrupt" : handsFree ? "Listening for you…" : "";

  if (!open)
    return (
      <button className="advisor-launcher" type="button" onClick={() => setOpen(true)} aria-label="Ask the Part 21 Advisor">
        <MessageCircle size={20} />
        <span>Ask the Part 21 Advisor</span>
      </button>
    );

  return (
    <aside className={`advisor-panel ${expanded ? "expanded" : ""}`} aria-label="Part 21 Advisor">
      <header className="advisor-head">
        <div>
          <strong>Part 21 Advisor</strong>
          <small>
            {focus.caseId ? `${focus.caseTitle ?? focus.caseId}${focus.section ? `, ${focus.section}` : ""}` : auditId ? `Using audit ${auditId}` : "General Part 21 help"} · answers cite the regulation
          </small>
        </div>
        <div className="advisor-head-actions">
          <button type="button" onClick={() => setSpeakReplies(v => !v)} aria-label={speakReplies ? "Stop reading answers aloud" : "Read answers aloud"} title={speakReplies ? "Answers are read aloud" : "Answers are silent"}>
            {speakReplies ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button type="button" className="advisor-expand" onClick={() => setExpanded(v => !v)} aria-label={expanded ? "Make smaller" : "Make larger"}>
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close the advisor">
            <X size={17} />
          </button>
        </div>
      </header>

      <div className="advisor-tabs" role="tablist" aria-label="Advisor tools">
        <button type="button" role="tab" aria-selected={tab === "ask"} className={tab === "ask" ? "active" : ""} onClick={() => setTab("ask")}>Ask</button>
        <button type="button" role="tab" aria-selected={tab === "read"} className={tab === "read" ? "active" : ""} onClick={() => setTab("read")}>Read the regulation</button>
        <button type="button" role="tab" aria-selected={tab === "observe"} className={tab === "observe" ? "active" : ""} onClick={() => setTab("observe")}>Report an observation</button>
      </div>
      {tab === "read" && <div className="advisor-messages"><RegulationReader voiceEnabled={Boolean(voice?.enabled)} /></div>}
      {tab === "observe" && <div className="advisor-messages"><ObservationIntake auditId={auditId} voiceEnabled={Boolean(voice?.enabled)} /></div>}
      {tab === "ask" && <>
      <div className="advisor-messages" aria-live="polite">
        {messages.length === 0 && (
          <div className="advisor-empty">
            <p>Ask about any part of 10 CFR Part 21, a deadline, an audit step, or the audit you have open. Type, tap the mic, or start a hands-free conversation.</p>
            <div className="advisor-suggestions">
              {(focus.caseId ? ["Is this automatically a Part 21 defect, and what am I missing in this section?", "What does the regulation require at this step?", ...SUGGESTIONS.slice(0, 2)] : SUGGESTIONS.filter(s => auditId || !s.includes("this audit"))).map(s => (
                <button key={s} type="button" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map(message => {
          const answerIndex = message.role === "assistant" ? messages.filter(m => m.role === "assistant").indexOf(message) : -1;
          const trace = answerIndex >= 0 ? traces[answerIndex] : undefined;
          return (
            <div key={message.id} className={`advisor-msg ${message.role}`}>
              <p>{messageText(message)}</p>
              {trace && (
                <small className={`advisor-trace ${trace.grounding ?? ""}`} title="Every AI answer is recorded with the regulation text, knowledge-graph nodes and ontology version it was grounded on, then verified by a person.">
                  {trace.grounding === "grounded" ? "Grounded in the regulation and audit graph" : trace.grounding === "partially_grounded" ? "Some numbers need checking against the source" : trace.grounding === "ungrounded" ? "Mentions things not in the source; treat with caution" : "Grounding not checked"}
                  {" · "}
                  {trace.traceId ? `Trace ${trace.traceId.slice(0, 12)}…, awaiting human verification` : "Trace not recorded"}
                </small>
              )}
            </div>
          );
        })}
        {busy && <div className="advisor-msg assistant pending"><p>Thinking…</p></div>}
        {error && <p className="advisor-error" role="alert">{error.message.includes("{") ? (() => { try { return JSON.parse(error.message).error; } catch { return error.message; } })() : error.message}</p>}
      </div>

      {(modeLabel || notice) && (
        <div className="advisor-status" role="status">
          {(mode === "listening" || handsFree) && <span className="advisor-level" style={{ transform: `scaleX(${0.15 + capture.level * 0.85})` }} />}
          <span>{notice ?? modeLabel}</span>
        </div>
      )}

      <form className="advisor-input" onSubmit={submit}>
        <button
          type="button"
          className={`advisor-mic ${mode === "listening" && !handsFree ? "on" : ""}`}
          onClick={() => (mode === "listening" && !handsFree ? stopTalking() : void startTalking())}
          aria-label={mode === "listening" ? "Stop and send" : "Talk"}
          disabled={handsFree}
        >
          {mode === "listening" && !handsFree ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <input value={input} onChange={e => setInput(e.target.value)} placeholder="Ask about Part 21 or this audit…" aria-label="Your question" />
        {busy ? (
          <button type="button" onClick={() => stopChat()} aria-label="Stop"><Square size={16} /></button>
        ) : (
          <button type="submit" disabled={!input.trim()} aria-label="Send"><Send size={16} /></button>
        )}
      </form>
      <div className="advisor-foot">
        <button type="button" className={`advisor-handsfree ${handsFree ? "on" : ""}`} onClick={() => void toggleHandsFree()}>
          <Headphones size={14} /> {handsFree ? "End conversation" : "Hands-free conversation"}
        </button>
        {messages.length > 0 && (
          <button type="button" className="advisor-clear" onClick={() => { stopSpeaking(); setMessages([]); setTraces([]); }}>New chat</button>
        )}
      </div>
      </>}
      <p className="advisor-disclaimer">Guidance, not a determination. Every AI answer is recorded and verified by a person; a qualified person and your responsible officer decide reportability.</p>
    </aside>
  );
}
