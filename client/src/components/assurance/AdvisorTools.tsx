// Two Advisor tools that sit beside the chat:
//  - Read the regulation: the exact eCFR text for a section, shown and read aloud. No AI.
//  - Report an observation: voice, photo or text from the floor, saved as a raw observation.
//    It is not a discovery date; engineering or QA screen it.
import { useRef, useState } from "react";
import { Camera, Mic, MicOff, Square, Volume2 } from "lucide-react";
import { fileBase64 } from "./api";

async function postJson(path: string, body: unknown) {
  const res = await fetch(path, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

function recognizer() {
  const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

/** Plays text with the company voice if it is set up, otherwise the browser's voice. */
export function useReadAloud(voiceEnabled: boolean) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const stop = () => {
    audio.current?.pause();
    window.speechSynthesis?.cancel();
    setPlaying(false);
  };
  const play = async (text: string) => {
    stop();
    if (!text) return;
    setPlaying(true);
    try {
      if (voiceEnabled) {
        const res = await fetch("/api/advisor/speak", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 2500) }) });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Voice failed.");
        const url = URL.createObjectURL(await res.blob());
        audio.current ??= new Audio();
        audio.current.src = url;
        audio.current.onended = () => { URL.revokeObjectURL(url); setPlaying(false); };
        await audio.current.play();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.onend = () => setPlaying(false);
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      setPlaying(false);
      throw error;
    }
  };
  return { play, stop, playing };
}

/** Listens and returns the words. Uses the company voice service (ElevenLabs) when it is set up,
 *  which works in every browser; otherwise the browser's own speech recognition. */
function useDictation(onText: (text: string) => void, serverVoice = false) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const rec = useRef<any>(null);
  const media = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  const start = async () => {
    const browser = recognizer();
    if (serverVoice || !browser) {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("This browser can't record audio. You can type instead.");
      if (!serverVoice) throw new Error("Speaking needs Chrome, Edge or Safari, or an administrator can turn on the company voice service. You can type instead.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => (MediaRecorder as any).isTypeSupported?.(t)) ?? "";
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setBusy(true);
        try {
          const res = await fetch("/api/advisor/transcribe", { method: "POST", credentials: "include", headers: { "content-type": blob.type || "audio/webm" }, body: blob });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "I couldn't hear that.");
          if (data.text) onText(String(data.text));
        } finally {
          setBusy(false);
        }
      };
      recorder.start();
      media.current = { recorder, stream, chunks };
      setOn(true);
      return;
    }
    browser.lang = "en-US";
    browser.interimResults = false;
    browser.continuous = false;
    browser.onresult = (e: any) => onText(String(e.results?.[0]?.[0]?.transcript ?? ""));
    browser.onend = () => setOn(false);
    browser.onerror = () => setOn(false);
    browser.start();
    rec.current = browser;
    setOn(true);
  };
  const stop = () => {
    rec.current?.stop();
    if (media.current && media.current.recorder.state !== "inactive") media.current.recorder.stop();
    media.current = null;
    setOn(false);
  };
  return { on, busy, start, stop };
}

type Reading = { matchedBy: string; topic: { title: string; explanation: string; note: string } | null; excerpts: { citation: string; heading?: string; text: string; truncated: boolean; sourceAsOf?: string }[]; unresolved: string[]; readAloud: string; source: string };

export function RegulationReader({ voiceEnabled }: { voiceEnabled: boolean }) {
  const [query, setQuery] = useState("");
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const voice = useReadAloud(voiceEnabled);
  const read = async (q: string, speak: boolean) => {
    setNotice(null);
    setBusy(true);
    try {
      const data = (await postJson("/api/advisor/read", { query: q })) as Reading;
      setReading(data);
      if (!data.excerpts.length) setNotice("I couldn't match that to a section. Try a citation like 21.21(a)(2), or a topic like postings or retention.");
      else if (speak) await voice.play(data.readAloud).catch(e => setNotice(e.message));
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const dictation = useDictation(text => { setQuery(text); void read(text, true); }, voiceEnabled);
  return (
    <div className="advisor-tool">
      <p className="advisor-tool-intro">Say or type a section and hear the regulation's own words from the pinned eCFR text. Nothing here is written by AI.</p>
      <form className="advisor-input inline" onSubmit={e => { e.preventDefault(); if (query.trim()) void read(query, true); }}>
        <button type="button" className={`advisor-mic ${dictation.on ? "on" : ""}`} disabled={dictation.busy} onClick={() => { if (dictation.on) dictation.stop(); else dictation.start().catch(e => setNotice((e as Error).message)); }} aria-label={dictation.on ? "Stop listening" : "Say a section"}>
          {dictation.on ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="21.21(a)(2), postings, retention…" aria-label="Section or topic" />
        <button type="submit" disabled={busy || !query.trim()} aria-label="Read">{busy ? "…" : "Read"}</button>
      </form>
      <div className="advisor-chips">
        {["21.21(a)(1)", "21.21(a)(2)", "21.21(d)(3)(i)", "21.6", "21.51"].map(c => (
          <button key={c} type="button" onClick={() => { setQuery(c); void read(c, true); }}>{c}</button>
        ))}
      </div>
      {notice && <p className="advisor-error" role="status">{notice}</p>}
      {reading && reading.excerpts.length > 0 && (
        <div className="advisor-reading">
          <div className="advisor-reading-actions">
            {voice.playing ? (
              <button type="button" onClick={voice.stop}><Square size={14} /> Stop reading</button>
            ) : (
              <button type="button" onClick={() => void voice.play(reading.readAloud).catch(e => setNotice(e.message))}><Volume2 size={14} /> Read aloud</button>
            )}
            <span>{reading.source}</span>
          </div>
          {reading.topic && (
            <div className="advisor-topic">
              <strong>{reading.topic.title}</strong>
              <p>{reading.topic.explanation}</p>
              <small>{reading.topic.note}</small>
            </div>
          )}
          {reading.excerpts.map(ex => (
            <blockquote key={ex.citation}>
              <cite>{ex.citation}{ex.heading && !ex.citation.includes(ex.heading.replace(/^§\s*/, "")) ? `, ${ex.heading}` : ""}</cite>
              <p>{ex.text}</p>
              {ex.truncated && <small>Shortened. See the full section in the eCFR.</small>}
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}

export function ObservationIntake({ auditId, voiceEnabled = false }: { auditId?: string; voiceEnabled?: boolean }) {
  const [text, setText] = useState("");
  const [lot, setLot] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [spoken, setSpoken] = useState(false);
  const dictation = useDictation(words => { setText(t => (t ? `${t} ${words}` : words)); setSpoken(true); }, voiceEnabled);
  if (!auditId) return <div className="advisor-tool"><p className="advisor-tool-intro">Open an audit to report an observation against it.</p></div>;
  const submit = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const documentIds: string[] = [];
      for (const file of photos) {
        const doc = await postJson("/api/documents", { auditId, auditIds: [auditId], title: file.name, documentNumber: file.name.replace(/\.[^.]+$/, ""), revision: "As captured", source: "Observation from the floor", mimeType: file.type || "application/octet-stream", tags: ["observation"], base64: await fileBase64(file) });
        const id = doc?.document?.id ?? doc?.id;
        if (id) documentIds.push(String(id));
      }
      const result = await postJson("/api/part21/observations", { auditId, kind: photos.length && !text ? "photo" : spoken ? "voice" : "text", text, transcript: spoken ? text : undefined, lot, documentIds });
      setSaved(result.observation?.id ?? "saved");
      setText(""); setLot(""); setPhotos([]); setSpoken(false);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="advisor-tool">
      <p className="advisor-tool-intro">Tell us what you saw. This is saved as a raw observation. It isn't a Part 21 discovery date: engineering or QA screen it and record discovery if it's a potential deviation.</p>
      <label className="advisor-field">What did you see?
        <textarea rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="For example: bench power supply calibration sticker expired 14 days ago, lot RL-2026-088 was tested on it." />
      </label>
      <div className="advisor-row">
        <button type="button" className={`advisor-mic ${dictation.on ? "on" : ""}`} disabled={dictation.busy} onClick={() => { if (dictation.on) dictation.stop(); else dictation.start().catch(e => setNotice((e as Error).message)); }} aria-label={dictation.on ? "Stop listening" : "Speak your observation"}>
          {dictation.on ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        {dictation.on && <span className="advisor-ok">Listening… tap the mic when you're done.</span>}
        {dictation.busy && <span className="advisor-ok">Turning speech into text…</span>}
        <label className="advisor-photo"><Camera size={16} /> {photos.length ? `${photos.length} attached` : "Add photos or files"}
          <input type="file" multiple accept="image/*,application/pdf,*/*" capture="environment" onChange={e => setPhotos([...(e.target.files ?? [])])} />
        </label>
      </div>
      <label className="advisor-field">Lot, part or work order (optional)
        <input value={lot} onChange={e => setLot(e.target.value)} placeholder="RL-2026-088" />
      </label>
      <button type="button" className="advisor-primary" disabled={busy || (!text.trim() && !photos.length)} onClick={() => void submit()}>{busy ? "Saving…" : "Save observation"}</button>
      {saved && <p className="advisor-ok" role="status">Saved as {saved}. It's waiting for screening; no clock has started.</p>}
      {notice && <p className="advisor-error" role="alert">{notice}</p>}
    </div>
  );
}
