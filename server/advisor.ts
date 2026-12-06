import { getRuntimeSetting } from "./runtime-settings";
// The Part 21 Advisor: a conversational helper that explains Part 21 and the open audit.
// It answers from (1) verbatim regulation text from the pinned eCFR snapshot, (2) the
// checked plain-English knowledge base, (3) the live records of the audit the person has open
// and is allowed to read. It runs on the person's own AI key through Nasiko, so cost is
// charged to them. It never decides reportability, starts or stops a clock, or writes records.
import { invokeLLM } from "./_core/llm";
import { assertAuditPermission, type AssurancePrincipal } from "./access-control";
import { regulatoryExcerptsFor } from "./regulatory-context";
import { findKnowledge } from "../shared/part21-knowledge";
import { PART21_AUDIT_CHECKLIST } from "../shared/part21-audit-checklist";
import { getDomainPortfolio, listAudits } from "./domain-store";
import { listPart21Cases } from "./part21-case";
import { checkGrounding, graphGrounding, recordAiTrace, sha256Of } from "./ai-trace";
import { decryptSecret, encryptSecret, getSetting, getUserByOpenId, recordUsage, setSetting } from "./ai-accounts";

export type ChatTurn = { role: "user" | "assistant"; content: string };

const RULES = `You are the Part 21 Advisor inside Part 21 Assurance OS, helping people with 10 CFR Part 21 (U.S. NRC defect evaluation and reporting) and the audit they have open.

How you answer:
- Plain English, short, spoken-friendly: two to six sentences unless the person asks for more. No markdown tables. Lists only if they asked for steps.
- Every regulatory statement names its citation, like "10 CFR 21.21(a)(2)". Quote or rely only on the regulation text, knowledge entries and audit records given to you below. If they don't cover the question, say you don't have that and suggest where to look; never invent a rule, date, number or record.
- Use the audit records to answer questions about the open audit (findings, evidence, deadlines, what each role did). Name record IDs.
- You give guidance, not decisions. Never say something "is" or "is not" reportable; say what the rule requires and that a qualified person and the director or responsible officer decide. Never tell anyone to let a deadline pass while gathering more information.
- Label audit practice (interviews, sampling, closing meetings) as practice, not Part 21 text.
- Part 21 is nuclear only. For other industries say support is coming and their own rules apply.
- The audit's knowledge graph (nodes typed by the controlled ontology, and the edges between them) is given to you. When you state a fact about the audit, name the record ID or graph node it comes from. Don't state relationships that aren't edges in the graph.
- Every answer is recorded and checked against this material, then verified by a person.
- When an open case is given, answer for that case and section and for the person's role (what their role may and may not do). Ask for the facts its open questions list (discovery date, lots and serial numbers, Part 21 on the purchase order, safety function, as-found data, verification, evidence). Say what is missing in plain words. Never tell them what to decide, and never say it is or isn't a defect.`;

function citationsIn(text: string) {
  const found = text.match(/\b21\.\d+(?:\([a-z0-9]+\))*/gi) ?? [];
  return [...new Set(found.map(ref => `10 CFR ${ref}`))].slice(0, 4);
}

async function auditContext(auditId: string, lensId: string, principal: AssurancePrincipal) {
  assertAuditPermission(principal, auditId, false);
  const [audits, portfolio, cases] = await Promise.all([
    listAudits(),
    getDomainPortfolio(auditId).catch(() => null),
    listPart21Cases(auditId, principal).catch(() => []),
  ]);
  const audit = (audits as any[]).find(item => String(item.id) === auditId) ?? {};
  const findings = ((portfolio as any)?.findings ?? []).slice(0, 12).map((f: any) => ({ id: f.id, title: f.title, requirement: f.requirement, status: f.status, severity: f.severity, detail: f.detail, correctiveAction: f.correctiveAction }));
  const controls = ((portfolio as any)?.controls ?? []).slice(0, 10).map((c: any) => ({ id: c.id, title: c.title, status: c.status, signal: c.signal }));
  const evidence = ((portfolio as any)?.evidence ?? []).slice(0, 15).map((e: any) => ({ id: e.id, title: e.title, type: e.type, linkedTo: e.linkedTo }));
  const deadlines = (cases as any[]).slice(0, 6).map(item => ({
    caseId: item.caseId ?? item.facts?.caseId,
    title: item.title ?? item.facts?.title,
    schedule: (item.schedule ?? []).map((row: any) => ({ step: row.label, citation: row.citation, status: row.status, due: row.localDue ?? row.dueAt, note: row.explanation })),
  }));
  return {
    audit: { id: auditId, title: audit.title, status: audit.status, scope: audit.scope, standard: audit.standard, demo: audit.demo === true, disclaimer: audit.disclaimer, outcome: audit.outcome, auditee: audit.auditee, stages: audit.stages, yourRoleInThisAudit: audit.roleStories?.[lensId] },
    findings,
    controls,
    evidence,
    deadlines,
  };
}

export async function advisorReply(input: { messages: ChatTurn[]; auditId?: string; lensId?: string; screen?: string; caseId?: string; section?: string }, principal: AssurancePrincipal) {
  const history = (input.messages ?? []).filter(turn => turn && typeof turn.content === "string" && turn.content.trim()).slice(-12);
  const question = [...history].reverse().find(turn => turn.role === "user")?.content ?? "";
  if (!question.trim()) throw Object.assign(new Error("Ask a question first."), { status: 400 });
  if (question.length > 4000) throw Object.assign(new Error("Keep the question under 4,000 characters."), { status: 400 });

  const knowledge = findKnowledge(question, 3);
  const citations = [...new Set([...citationsIn(question), ...knowledge.flatMap(entry => entry.citations)])].slice(0, 6);

  const wantsChecklist = /checklist|stage|audit step|what does an auditor|walk ?through/i.test(question);
  const audit = input.auditId ? await auditContext(input.auditId, input.lensId ?? "", principal).catch(() => null) : null;

  // Section-aware: when a case is open, use its facts, the checker's open questions and the person's role.
  let openCase: Record<string, unknown> | undefined;
  if (input.auditId && input.caseId) {
    try {
      const { caseWorkView } = await import("./part21-hitl");
      const view: any = await caseWorkView(input.auditId, input.caseId, principal);
      const draft = view.facts?.evaluationDraft ?? {};
      openCase = {
        caseId: view.caseId, title: view.title, section: input.section ?? null,
        yourRoles: view.you?.roles, whatYourRoleMayDo: view.you?.allowed,
        discovery: view.facts?.discovery ? { documentedAt: view.facts.discovery.documentedAt, basis: view.facts.discovery.basis } : null,
        evaluationDraft: { revision: draft.revision, basicComponent: draft.basicComponent, part21OnPurchaseOrder: draft.part21OnPurchaseOrder, outcome: draft.outcome, completedAt: draft.completedAt, asFound: draft.asFound, verification: draft.verification, extentOfCondition: draft.extentOfCondition, safetyFunction: draft.safetyFunction, basis: draft.basis, evidenceIds: draft.evidenceIds },
        openQuestions: (view.completeness?.issues ?? []).map((i: any) => ({ id: i.id, severity: i.severity, message: i.message, ask: i.ask, citation: i.citation })),
        clocks: (view.schedule ?? []).map((row: any) => ({ step: row.label, citation: row.citation, status: row.status, due: row.localDue ?? row.dueAt })),
      };
    } catch (error) {
      openCase = { unavailable: (error as Error).message };
    }
  }
  // Quote the regulation for every citation the open case points to, so the answer can rely on it.
  const caseCitations = openCase ? [...new Set(JSON.stringify(openCase).match(/10 CFR 21\.\d+(?:\([a-z0-9]+\))*/g) ?? [])] : [];
  const allCitations = [...new Set([...citations, ...caseCitations])].slice(0, 10);
  const regulation = allCitations.length ? await regulatoryExcerptsFor(allCitations, 10) : [];
  const graph: import("./ai-trace").GraphGrounding = await graphGrounding(input.auditId, question, citations).catch(error => ({ available: false, reason: String((error as Error).message).slice(0, 200), nodes: [], edges: [] }));
  const grounding = {
    openCase,
    knowledgeGraph: graph.available ? { ontologyVersion: graph.ontologyVersion, nodes: graph.nodes, edges: graph.edges } : undefined,
    regulationText: regulation.filter(item => item.status === "quoted").map(item => ({ citation: item.citation, heading: item.heading, text: item.text, snapshotAsOf: item.sourceAsOf })),
    knowledge: knowledge.map(entry => ({ topic: entry.topic, explanation: entry.answer, citations: entry.citations, practice: entry.practice === true })),
    checklist: wantsChecklist ? PART21_AUDIT_CHECKLIST.map(line => ({ id: line.id, stage: line.stage, clause: line.clause, question: line.question })) : undefined,
    openAudit: audit ?? undefined,
    screen: input.screen,
  };
  const result = await invokeLLM({
    messages: [
      { role: "system", content: `${RULES}\n\nMaterial you may rely on (JSON):\n${JSON.stringify(grounding).slice(0, 24000)}` },
      ...history.map(turn => ({ role: turn.role, content: turn.content })),
    ],
    maxTokens: await getRuntimeSetting("tokenops.advisor_max_tokens"),
    feature: "advisor",
  } as any);
  const content = result?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((part: any) => part?.text ?? "").join("") : "";
  const answer = text.trim() || "I couldn't produce an answer. Try asking again.";
  const packet = JSON.stringify(grounding).slice(0, 24000);
  const check = checkGrounding(answer, { citations: [...grounding.regulationText.map(item => item.citation), ...grounding.knowledge.flatMap(k => k.citations)], text: `${packet} ${question}` });
  let traceId: string | null = null;
  let traceError: string | null = null;
  try {
    const trace = await recordAiTrace({
      kind: "advisor_answer",
      auditId: input.auditId && audit ? input.auditId : null,
      question,
      answer,
      provider: "nasiko",
      model: (result as any)?.model ?? null,
      grounding: { regulation: grounding.regulationText.map(r => ({ citation: r.citation, snapshotAsOf: r.snapshotAsOf })), knowledgeTopics: grounding.knowledge.map(k => k.topic), graph, packetSha256: sha256Of(packet), packetChars: packet.length },
      check,
    }, principal);
    traceId = trace.id;
  } catch (error) {
    traceError = (error as Error).message;
    console.error("[advisor] trace write failed", traceError);
  }
  return { text: answer, citations: grounding.regulationText.map(item => item.citation), traceId, traceError, check };
}

// ── Voice (ElevenLabs), company key set by an administrator ─────────────────
const VOICE_SETTING = "advisor.voice";
type VoiceSetting = { voiceId: string; ttsModel: string; sttModel: string; keyCipher?: string; updatedBy?: string };
const DEFAULT_VOICE = { voiceId: process.env.ELEVENLABS_VOICE_ID || "odA8FD1qaXhU4I3RXnQF", ttsModel: process.env.ELEVENLABS_TTS_MODEL || "eleven_multilingual_v2", sttModel: process.env.ELEVENLABS_STT_MODEL || "scribe_v2" };

async function voiceSetting(): Promise<VoiceSetting> {
  const saved = await getSetting<VoiceSetting>(VOICE_SETTING).catch(() => null);
  return { ...DEFAULT_VOICE, ...(saved ?? {}) };
}
async function voiceKey() {
  const setting = await voiceSetting();
  if (setting.keyCipher) return decryptSecret(setting.keyCipher);
  return process.env.ELEVENLABS_API_KEY || "";
}
export async function voiceStatus() {
  const setting = await voiceSetting();
  const key = await voiceKey().catch(() => "");
  return { enabled: Boolean(key), voiceId: setting.voiceId, ttsModel: setting.ttsModel, sttModel: setting.sttModel, keyLast4: key ? key.slice(-4) : null };
}
export async function saveVoiceSetting(input: { apiKey?: unknown; voiceId?: unknown; ttsModel?: unknown; sttModel?: unknown; removeKey?: unknown }, actor: string) {
  const current = await voiceSetting();
  const next: VoiceSetting = { ...current, updatedBy: actor };
  if (typeof input.voiceId === "string" && input.voiceId.trim()) next.voiceId = input.voiceId.trim();
  if (typeof input.ttsModel === "string" && input.ttsModel.trim()) next.ttsModel = input.ttsModel.trim();
  if (typeof input.sttModel === "string" && input.sttModel.trim()) next.sttModel = input.sttModel.trim();
  if (input.removeKey === true) delete next.keyCipher;
  if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    const key = input.apiKey.trim();
    const check = await fetch("https://api.elevenlabs.io/v1/user", { headers: { "xi-api-key": key } });
    if (check.status === 401) throw Object.assign(new Error("ElevenLabs didn't accept that key. Check it and try again."), { status: 400 });
    next.keyCipher = encryptSecret(key);
  }
  await setSetting(VOICE_SETTING, next, actor);
  return voiceStatus();
}

async function chargeVoice(principal: AssurancePrincipal, feature: string, model: string, units: number, ok: boolean, error?: string) {
  const user = await getUserByOpenId(principal.id).catch(() => null);
  await recordUsage({ principalId: principal.id, actor: user?.name ?? principal.actor, email: user?.email ?? null, feature, provider: "elevenlabs", model, promptTokens: units, completionTokens: 0, costUsd: null, paidBy: "company", succeeded: ok, error: error ?? null });
}

export async function speak(text: string, principal: AssurancePrincipal) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 2500);
  if (!clean) throw Object.assign(new Error("Nothing to say."), { status: 400 });
  const key = await voiceKey();
  if (!key) throw Object.assign(new Error("Voice isn't set up yet. An administrator adds the ElevenLabs key under People & AI → Voice."), { status: 503 });
  const setting = await voiceSetting();
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(setting.voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text: clean, model_id: setting.ttsModel }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    await chargeVoice(principal, "advisor-voice", setting.ttsModel, clean.length, false, `${res.status} ${detail.slice(0, 200)}`);
    throw Object.assign(new Error(res.status === 401 ? "The ElevenLabs key was rejected. Ask an administrator to update it." : `Voice failed (${res.status}).`), { status: 502 });
  }
  await chargeVoice(principal, "advisor-voice", setting.ttsModel, clean.length, true);
  return Buffer.from(await res.arrayBuffer());
}

export async function transcribe(audio: Buffer, mediaType: string, principal: AssurancePrincipal) {
  if (!audio.length) throw Object.assign(new Error("No audio received."), { status: 400 });
  const key = await voiceKey();
  if (!key) throw Object.assign(new Error("Voice isn't set up yet."), { status: 503 });
  const setting = await voiceSetting();
  const attempt = async (model: string) => {
    const form = new FormData();
    form.append("model_id", model);
    form.append("file", new Blob([new Uint8Array(audio)], { type: mediaType || "audio/webm" }), `speech.${(mediaType || "audio/webm").includes("mp4") ? "m4a" : "webm"}`);
    return fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key }, body: form });
  };
  let model = setting.sttModel;
  let res = await attempt(model);
  if (res.status === 400 || res.status === 422) {
    model = "scribe_v1";
    res = await attempt(model);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    await chargeVoice(principal, "advisor-transcribe", model, audio.length, false, `${res.status} ${detail.slice(0, 200)}`);
    throw Object.assign(new Error(`Transcription failed (${res.status}).`), { status: 502 });
  }
  const data: any = await res.json();
  await chargeVoice(principal, "advisor-transcribe", model, audio.length, true);
  return String(data?.text ?? "").trim();
}
