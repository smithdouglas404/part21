import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  GitCompare,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Route,
  Save,
  Scale,
  ShieldCheck,
  Trash2,
  UserCheck,
  Workflow,
  X,
} from "lucide-react";
import {
  Badge,
  Empty,
  ErrorNotice,
  Json,
  Panel,
  ResourceState,
} from "./Common";
import { AgentResponse } from "./Board";
import {
  id,
  label,
  payload,
  request,
  rows,
  scoped,
  text,
  useAction,
  useConfigurations,
  useResource,
  type Row,
} from "./api";

function hasAnswer(value: any) {
  return Array.isArray(value)
    ? value.length > 0
    : typeof value === "string"
      ? Boolean(value.trim())
      : value != null;
}

function SkillRegistryPanel() {
  const registry = useResource("/api/skills/registry");
  const provenance = useResource("/api/skills/provenance");
  const counts = (registry.data?.counts ?? {}) as Row;
  const claude = (registry.data?.claude ?? {}) as Row;
  const modes: Row[] = Array.isArray(claude.modes) ? claude.modes : [];
  const source = (provenance.data ?? {}) as Row;
  const exportInfo = (source.export ?? {}) as Row;
  const coverage = Number(counts.claudeModesCovered ?? 0);
  const totalModes = Number(counts.claudeModes ?? 11);
  const activeGoverned = Number(counts.activeGoverned ?? 0);
  const activeSkills = Number(counts.activeSkills ?? 0);
  const complete = coverage === totalModes && activeGoverned === activeSkills && activeSkills > 0;
  return (
    <Panel
      title="Claude Part 21 skill registry"
      subtitle="The exact uploaded Claude source, every registered mode, its governed revision and hash, and the importable package returned to Claude."
      actions={
        <Badge tone={complete ? "ok" : "warn"}>
          {coverage}/{totalModes} modes · {activeGoverned}/{activeSkills} governed
        </Badge>
      }
    >
      <ResourceState resource={registry} />
      <ResourceState resource={provenance} />
      <div className="run-summary-grid">
        <div className="run-summary">
          <div>
            <strong>
              {coverage}/{totalModes}
            </strong>
            <Badge tone={coverage === totalModes ? "ok" : "warn"}>
              Claude modes
            </Badge>
          </div>
          <small>
            Each mode is a separately governed skill contract with questions,
            evidence, a human gate and an executable agent route.
          </small>
        </div>
        <div className="run-summary">
          <div>
            <strong>
              {activeGoverned}/{activeSkills}
            </strong>
            <Badge tone={complete ? "ok" : "warn"}>
              Governance proof
            </Badge>
          </div>
          <small>
            Active skills with matching payload digests, reviews, activation
            events and executable handlers.
          </small>
        </div>
        <div className="run-summary">
          <div>
            <strong>{String(source.sourceSha256 ?? "not recorded").slice(0, 12)}…</strong>
            <Badge tone={source.sourceHashMatches ? "ok" : "danger"}>
              Claude source
            </Badge>
          </div>
          <small>
            {source.sourceBytes ?? 0} bytes retained exactly. Hash{" "}
            {source.sourceHashMatches ? "matches the uploaded package." : "does not match the uploaded package."}
          </small>
        </div>
        <div className="run-summary">
          <div>
            <strong>{exportInfo.skillPresent ? "Ready" : "Not generated"}</strong>
            <Badge tone={exportInfo.skillPresent ? "ok" : "warn"}>
              Claude export
            </Badge>
          </div>
          <small>
            {exportInfo.skillBytes ?? 0} byte .skill package with the exact
            source, Part C integration, references and manifest.
          </small>
        </div>
      </div>
      <div className="skill-card-grid">
        {modes.map(mode => {
          const ready =
            mode.registered &&
            mode.active &&
            mode.governanceVerified &&
            mode.digestValid &&
            mode.handlerPresent;
          return (
            <div className="skill-card" key={String(mode.mode)}>
              <div className="skill-card-top">
                <ShieldCheck size={14} />
                <Badge tone={ready ? "ok" : "danger"}>
                  Mode {String(mode.mode)}
                </Badge>
              </div>
              <strong>{text(mode.name)}</strong>
              <small>
                {text(mode.skillId)} · {text(mode.version)}
              </small>
              <small>
                {mode.questionCount ?? 0} questions ·{" "}
                {Array.isArray(mode.requiredEvidence)
                  ? mode.requiredEvidence.length
                  : 0}{" "}
                evidence requirements
              </small>
              <small>
                Route {text(mode.route)} · {ready ? "governed and executable" : "not ready"}
              </small>
            </div>
          );
        })}
      </div>
      <div className="assurance-form">
        <p className="muted-copy">
          The export preserves the uploaded Claude source byte-for-byte and adds
          a Part C implementation record covering the eleven modes, the live
          application endpoints, the MCP tool families, the evidence contract,
          the human gates and the method binding. The package is importable as a
          Claude skill and is safe to send back for review.
        </p>
        <div>
          <a className="primary-button" href="/api/skills/claude-export">
            <Download size={13} /> Download .skill
          </a>{" "}
          <a className="ghost-button" href="/api/skills/claude-export.zip">
            <Download size={13} /> Download .zip
          </a>
        </div>
        <small>
          Export SHA-256: {text(exportInfo.skillSha256, "not generated")} ·
          Source SHA-256: {text(source.sourceSha256, "not recorded")}
        </small>
      </div>
      <details className="technical-details">
        <summary>
          Exact registry proof, provenance record and draft history
        </summary>
        <Json value={registry.data} title="Live governed skill registry" />
        <Json value={provenance.data} title="Claude source provenance and export hashes" />
      </details>
    </Panel>
  );
}

function asList(value: any): string[] {
  if (Array.isArray(value)) {
    return value
      .map(item => (typeof item === "string" ? item : JSON.stringify(item)))
      .map(item => item.trim())
      .filter(Boolean);
  }
  return typeof value === "string" && value.trim() ? [value.trim()] : [];
}

function splitLines(value: string) {
  return value
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);
}

function splitCsv(value: string) {
  return value
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
}

type QuestionForm = {
  id: string;
  prompt: string;
  helper: string;
  evidenceHint: string;
  input: string;
  required: boolean;
  options: string;
  original: Row;
};

type SkillForm = {
  name: string;
  purpose: string;
  description: string;
  phase: string;
  domain: string;
  humanGate: string;
  completionSignal: string;
  approvalBasis: string;
  appliesWithin: string;
  scope: string;
  route: string;
  agent: string;
  skillContract: string;
  part21Sections: string;
  appendixBCriteria: string;
  regulatoryRefs: string;
  requiredEvidence: string;
  questions: QuestionForm[];
};

function formFromSkill(skill: Row): SkillForm {
  const questions = Array.isArray(skill.questions)
    ? skill.questions
        .filter((question: any) => question && typeof question === "object")
        .map((question: Row) => ({
          id: String(question.id ?? ""),
          prompt: String(question.prompt ?? ""),
          helper: String(question.helper ?? ""),
          evidenceHint: String(question.evidenceHint ?? ""),
          input: String(question.input ?? "text"),
          required: question.required === true,
          options: asList(question.options).join(", "),
          original: question,
        }))
    : [];
  return {
    name: String(skill.name ?? ""),
    purpose: String(skill.purpose ?? ""),
    description: String(skill.description ?? ""),
    phase: String(skill.phase ?? ""),
    domain: String(skill.domain ?? ""),
    humanGate: String(skill.humanGate ?? ""),
    completionSignal: String(skill.completionSignal ?? ""),
    approvalBasis: String(skill.approvalBasis ?? ""),
    appliesWithin: String(skill.appliesWithin ?? ""),
    scope: String(skill.scope ?? ""),
    route: String(skill.route ?? ""),
    agent: String(skill.agent ?? ""),
    skillContract: String(skill.skillContract ?? ""),
    part21Sections: asList(skill.part21Sections).join("\n"),
    appendixBCriteria: asList(skill.appendixBCriteria).join("\n"),
    regulatoryRefs: asList(skill.regulatoryRefs).join("\n"),
    requiredEvidence: asList(skill.requiredEvidence).join("\n"),
    questions,
  };
}

function payloadFromForm(base: Row, form: SkillForm): Row {
  const payload: Row = { ...base };
  const put = (key: string, value: string) => {
    const trimmed = value.trim();
    if (trimmed) payload[key] = trimmed;
    else delete payload[key];
  };
  put("name", form.name);
  put("purpose", form.purpose);
  put("description", form.description);
  put("phase", form.phase);
  put("domain", form.domain);
  put("humanGate", form.humanGate);
  put("completionSignal", form.completionSignal);
  put("approvalBasis", form.approvalBasis);
  put("appliesWithin", form.appliesWithin);
  put("scope", form.scope);
  put("route", form.route);
  put("agent", form.agent);
  put("skillContract", form.skillContract);
  const putList = (key: string, value: string) => {
    const list = splitLines(value);
    if (list.length) payload[key] = list;
    else delete payload[key];
  };
  putList("part21Sections", form.part21Sections);
  putList("appendixBCriteria", form.appendixBCriteria);
  putList("regulatoryRefs", form.regulatoryRefs);
  putList("requiredEvidence", form.requiredEvidence);
  payload.questions = form.questions.map(question => {
    const row: Row = {
      ...question.original,
      id: question.id.trim(),
      prompt: question.prompt.trim(),
      input: question.input,
      required: question.required,
    };
    if (question.helper.trim()) row.helper = question.helper.trim();
    else delete row.helper;
    if (question.evidenceHint.trim()) row.evidenceHint = question.evidenceHint.trim();
    else delete row.evidenceHint;
    const options = splitCsv(question.options);
    if (options.length) row.options = options;
    else delete row.options;
    return row;
  });
  return payload;
}

function nextSkillVersion(current: string, existing: Set<string>) {
  const match = current.match(/^(.*\.)(\d+)$/);
  const prefix = match ? match[1] : `${current || "skill-draft"}.`;
  let number = match ? Number(match[2]) + 1 : 1;
  let candidate = `${prefix}${number}`;
  while (existing.has(candidate)) {
    number += 1;
    candidate = `${prefix}${number}`;
  }
  return candidate;
}

function shortValue(value: any) {
  if (value === undefined || value === null) return "—";
  const rendered = typeof value === "string" ? value : JSON.stringify(value);
  return rendered.length > 140 ? `${rendered.slice(0, 137)}…` : rendered;
}

function DiffList({ changes }: { changes: Row[] }) {
  if (!changes.length) {
    return <p className="muted-copy">No payload difference was returned between these two revisions.</p>;
  }
  return (
    <div className="ecc-contract-card">
      {changes.slice(0, 60).map((change, index) => (
        <div key={`${String(change.path)}-${index}`} className="skill-diff-row">
          <span>{text(change.path)}</span>
          <strong>
            {shortValue(change.before)} → {shortValue(change.after)}
          </strong>
        </div>
      ))}
      {changes.length > 60 && (
        <small>{changes.length - 60} additional changes are retained in the exact server diff.</small>
      )}
    </div>
  );
}

function SkillEditor({
  skill,
  baseVersion,
  suggestedVersion,
  existingVersions,
  knownRoutes,
  onClose,
  onSaved,
  onOpenConfiguration,
}: {
  skill: Row;
  baseVersion: string;
  suggestedVersion: string;
  existingVersions: Set<string>;
  knownRoutes: string[];
  onClose: () => void;
  onSaved: () => void;
  onOpenConfiguration?: () => void;
}) {
  const [form, setForm] = useState<SkillForm>(() => formFromSkill(skill));
  const [version, setVersion] = useState(suggestedVersion);
  const [created, setCreated] = useState<Row | null>(null);
  const [changes, setChanges] = useState<Row[] | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const action = useAction();
  const routeKnown = knownRoutes.length === 0 || knownRoutes.includes(form.route.trim());

  const setField = (key: keyof SkillForm, value: string) =>
    setForm(previous => ({ ...previous, [key]: value }));

  const updateQuestion = (index: number, key: keyof QuestionForm, value: any) =>
    setForm(previous => ({
      ...previous,
      questions: previous.questions.map((question, questionIndex) =>
        questionIndex === index ? { ...question, [key]: value } : question
      ),
    }));

  const addQuestion = () =>
    setForm(previous => ({
      ...previous,
      questions: [
        ...previous.questions,
        {
          id: `question-${previous.questions.length + 1}`,
          prompt: "",
          helper: "",
          evidenceHint: "",
          input: "text",
          required: true,
          options: "",
          original: {},
        },
      ],
    }));

  const removeQuestion = (index: number) =>
    setForm(previous => ({
      ...previous,
      questions: previous.questions.filter((_, questionIndex) => questionIndex !== index),
    }));

  const save = () => {
    setLocalError(null);
    const nextVersion = version.trim();
    if (!nextVersion) {
      setLocalError("A new immutable version identifier is required.");
      return;
    }
    if (existingVersions.has(nextVersion)) {
      setLocalError(`Version ${nextVersion} already exists. Configuration versions are immutable; choose a new version.`);
      return;
    }
    if (!form.name.trim() || !form.purpose.trim() || !form.description.trim() || !form.phase.trim() || !form.route.trim() || !form.agent.trim() || !form.humanGate.trim() || !form.completionSignal.trim()) {
      setLocalError("Name, purpose, description, phase, route, agent, human gate and completion signal are required for an executable skill contract.");
      return;
    }
    const invalidQuestion = form.questions.find(question => !question.id.trim() || !question.prompt.trim());
    if (invalidQuestion) {
      setLocalError("Every question needs an ID and a prompt. Question IDs key answers, evidence and execution traces.");
      return;
    }
    const payload = payloadFromForm(skill, form);
    void action.run(async () => {
      const saved = await request("/api/configuration/drafts", {
        kind: "skill",
        configId: String(skill.id),
        version: nextVersion,
        payload,
      });
      const comparison = await request(
        `/api/configuration/diff?kind=skill&configId=${encodeURIComponent(String(skill.id))}&beforeVersion=${encodeURIComponent(baseVersion)}&afterVersion=${encodeURIComponent(nextVersion)}`
      );
      setCreated(saved as Row);
      setChanges(Array.isArray(comparison?.changes) ? comparison.changes : []);
      onSaved();
      return saved;
    });
  };

  return (
    <div className="skill-editor">
      <div className="skill-detail-head">
        <div>
          <span className="tiny-label">GOVERNED DRAFT · IMMUTABLE REVISION</span>
          <h3>Edit {text(skill.name, String(skill.id))}</h3>
          <p>
            You are editing a copy of revision {baseVersion}. Saving creates a new draft version and
            never mutates the active skill. Review and activation remain separate decisions by a
            different qualified person.
          </p>
        </div>
        <button className="ghost-button" onClick={onClose} aria-label="Close skill editor">
          <X size={14} /> Close
        </button>
      </div>

      <ErrorNotice error={localError ?? action.error} />

      {created ? (
        <div className="skill-draft-created">
          <h4><ShieldCheck size={15} /> Draft created, not active</h4>
          <p>
            Revision {text(created.version, version)} was written to controlled configuration with
            status {text(created.status, "draft")}. It is inspectable and diffable, but the runtime
            cannot execute it until a different qualified reviewer approves the exact digest and an
            authorized person activates it.
          </p>
          <div className="ecc-contract-card">
            <div><span>Draft version</span><strong>{text(created.version, version)}</strong></div>
            <div><span>Status</span><strong>{text(created.status, "draft")}</strong></div>
            <div><span>Payload SHA-256</span><strong>{text(created.sourceSha256, "returned on detail")}</strong></div>
            <div><span>Authored by</span><strong>{text(created.createdBy, "authenticated principal")}</strong></div>
          </div>
          <h4><GitCompare size={15} /> Changes against active revision {baseVersion}</h4>
          <DiffList changes={changes ?? []} />
          <div className="skill-draft-requirements">
            <strong>Review and activation requirements</strong>
            <p>
              Separation of duties prevents the author from approving this draft. A different named,
              non-synthetic person with a current audit access grant bound to retained qualification
              evidence must review the exact digest. Activation also requires that reviewer&apos;s
              recorded approval ID and the expected active version. Those controls are enforced by the
              server, not by this screen.
            </p>
          </div>
          <div className="skill-editor-actions">
            {onOpenConfiguration && (
              <button className="primary-button" onClick={onOpenConfiguration}>
                <ShieldCheck size={13} /> Open configuration administration
              </button>
            )}
            <button className="ghost-button" onClick={onClose}>Close editor</button>
          </div>
        </div>
      ) : (
        <div className="assurance-form">
          <div className="skill-editor-grid">
            <label>
              New immutable version
              <input value={version} onChange={event => setVersion(event.target.value)} />
            </label>
            <label>
              Skill contract ID
              <input value={form.skillContract} onChange={event => setField("skillContract", event.target.value)} />
            </label>
            <label>
              Name
              <input value={form.name} onChange={event => setField("name", event.target.value)} />
            </label>
            <label>
              Phase
              <input value={form.phase} onChange={event => setField("phase", event.target.value)} />
            </label>
            <label>
              Domain
              <input value={form.domain} onChange={event => setField("domain", event.target.value)} />
            </label>
            <label>
              Applies within
              <input value={form.appliesWithin} onChange={event => setField("appliesWithin", event.target.value)} />
            </label>
          </div>

          <label>
            Purpose
            <textarea rows={2} value={form.purpose} onChange={event => setField("purpose", event.target.value)} />
          </label>
          <label>
            Description
            <textarea rows={3} value={form.description} onChange={event => setField("description", event.target.value)} />
          </label>
          <label>
            Human gate
            <textarea rows={2} value={form.humanGate} onChange={event => setField("humanGate", event.target.value)} />
          </label>
          <label>
            Completion signal
            <textarea rows={2} value={form.completionSignal} onChange={event => setField("completionSignal", event.target.value)} />
          </label>
          <label>
            Approval basis
            <textarea rows={2} value={form.approvalBasis} onChange={event => setField("approvalBasis", event.target.value)} />
          </label>

          <div className="skill-editor-grid">
            <label>
              Executable route
              <input value={form.route} onChange={event => setField("route", event.target.value)} />
              <small className={routeKnown ? "muted-copy" : "skill-route-warning"}>
                {routeKnown
                  ? "This route must have a real handler before review or activation. The server verifies it."
                  : "No current runtime handler advertises this route. You may save a draft, but review and activation will be blocked until the handler is deployed."}
              </small>
            </label>
            <label>
              Agent
              <input value={form.agent} onChange={event => setField("agent", event.target.value)} />
            </label>
          </div>

          <div className="skill-editor-grid">
            <label>
              Part 21 sections (one per line)
              <textarea rows={3} value={form.part21Sections} onChange={event => setField("part21Sections", event.target.value)} />
            </label>
            <label>
              Appendix B criteria (one per line)
              <textarea rows={3} value={form.appendixBCriteria} onChange={event => setField("appendixBCriteria", event.target.value)} />
            </label>
          </div>
          <label>
            Regulatory references (one per line)
            <textarea rows={3} value={form.regulatoryRefs} onChange={event => setField("regulatoryRefs", event.target.value)} />
          </label>
          <label>
            Required evidence (one per line)
            <textarea rows={3} value={form.requiredEvidence} onChange={event => setField("requiredEvidence", event.target.value)} />
          </label>
          <label>
            Applicability scope
            <textarea rows={2} value={form.scope} onChange={event => setField("scope", event.target.value)} />
          </label>

          <div className="skill-editor-questions">
            <div className="skill-editor-questions-head">
              <div>
                <span className="tiny-label">EXECUTION CONTRACT</span>
                <h4><ListChecks size={15} /> Questions the agent asks</h4>
                <p>
                  These are not help text. Required answers and evidence bindings determine whether a
                  run can reach the human gate. Question IDs are persisted in execution traces.
                </p>
              </div>
              <button className="ghost-button" onClick={addQuestion}><Plus size={13} /> Add question</button>
            </div>
            {form.questions.map((question, index) => (
              <div className="skill-question-editor" key={`${question.id}-${index}`}>
                <div className="skill-question-editor-head">
                  <strong>Question {index + 1}</strong>
                  <button className="ghost-button" onClick={() => removeQuestion(index)}>
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
                <div className="skill-editor-grid">
                  <label>
                    Question ID
                    <input value={question.id} onChange={event => updateQuestion(index, "id", event.target.value)} />
                  </label>
                  <label>
                    Input type
                    <select value={question.input} onChange={event => updateQuestion(index, "input", event.target.value)}>
                      <option value="text">Text</option>
                      <option value="choice">Choice</option>
                      <option value="checklist">Checklist</option>
                    </select>
                  </label>
                </div>
                <label>
                  Prompt
                  <textarea rows={2} value={question.prompt} onChange={event => updateQuestion(index, "prompt", event.target.value)} />
                </label>
                <div className="skill-editor-grid">
                  <label>
                    Helper
                    <input value={question.helper} onChange={event => updateQuestion(index, "helper", event.target.value)} />
                  </label>
                  <label>
                    Evidence hint
                    <input value={question.evidenceHint} onChange={event => updateQuestion(index, "evidenceHint", event.target.value)} />
                  </label>
                </div>
                {(question.input === "choice" || question.input === "checklist") && (
                  <label>
                    Options (comma-separated)
                    <input value={question.options} onChange={event => updateQuestion(index, "options", event.target.value)} />
                  </label>
                )}
                <label className="skill-required-toggle">
                  <input
                    type="checkbox"
                    checked={question.required}
                    onChange={event => updateQuestion(index, "required", event.target.checked)}
                  />
                  Required answer before the skill can reach its human gate
                </label>
              </div>
            ))}
            {!form.questions.length && (
              <Empty>No questions are defined. A governed skill cannot be activated without at least one executable question.</Empty>
            )}
          </div>

          <div className="skill-editor-actions">
            <button className="primary-button" disabled={action.busy} onClick={save}>
              <Save size={13} /> {action.busy ? "Creating immutable draft…" : "Save as governed draft"}
            </button>
            <button className="ghost-button" disabled={action.busy} onClick={onClose}>Cancel</button>
          </div>
          <p className="muted-copy">
            Saving does not activate or execute this skill. The active revision remains unchanged.
          </p>
        </div>
      )}
    </div>
  );
}

export function Skills({
  auditId,
  findingId,
  canWrite,
  isAdmin,
  initialSkillId,
  onOpenConfiguration,
}: {
  auditId: string;
  findingId: string;
  canWrite: boolean;
  isAdmin: boolean;
  initialSkillId?: string;
  onOpenConfiguration?: () => void;
}) {
  const library = useResource("/api/nuclear/skills");
  const registry = useResource("/api/skills/registry");
  const catalog = useResource("/api/configuration/catalog?kind=skill");
  const configuredPhases = useConfigurations("skill");
  const activity = useResource(scoped("/api/agentkit/activity", auditId));
  const board = useResource(scoped("/api/kanban", auditId));
  const [selectedId, setSelectedId] = useState("");
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [phase, setPhase] = useState("");
  const [editing, setEditing] = useState(false);
  const action = useAction();
  const libraryRows = rows(library.data, "skills");
  const skills = libraryRows.filter(envelope => {
    const value = payload(envelope);
    return Array.isArray(value.questions) || value.route || value.skillContract;
  });
  const phaseGuide = libraryRows.find(
    envelope => id(envelope) === "audit-phases"
  );
  const selectedEnvelope = skills.find(
    envelope =>
      `${id(envelope)}@${envelope.version ?? payload(envelope).version ?? ""}` ===
      selectedId
  );
  const selected = selectedEnvelope ? payload(selectedEnvelope) : null;
  const skillId = selected
    ? String(selected.id ?? selectedEnvelope?.configId ?? "")
    : "";
  const skillVersion = selectedEnvelope?.version ?? selected?.version;
  const skillStatus = selectedEnvelope?.status ?? selected?.status;
  const questions = selected ? rows(selected.questions, "questions") : [];
  const registryRows = rows(registry.data, "skills");
  const registryProof = registryRows.find(
    row =>
      String(row.id ?? "") === skillId &&
      String(row.version ?? "") === String(skillVersion ?? "")
  ) ?? registryRows.find(row => String(row.id ?? "") === skillId);
  const catalogRows = rows(catalog.data, "configurations");
  const existingVersions = new Set(
    catalogRows
      .filter(row => String(row.configId ?? "") === skillId)
      .map(row => String(row.version ?? ""))
      .filter(Boolean)
  );
  const knownRoutes = [...new Set(registryRows.map(row => String(row.route ?? "")).filter(Boolean))];
  const missing = questions.filter(
    question => question.required && !hasAnswer(answers[String(question.id)])
  );
  const guidePayload = phaseGuide ? payload(phaseGuide) : null;
  const controlledPhases: Row[] =
    guidePayload && typeof guidePayload === "object" && !Array.isArray(guidePayload)
      ? Object.entries(guidePayload)
          .filter(
            ([key, value]) =>
              /^\d+$/.test(key) && value && typeof value === "object"
          )
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, value]) => value as Row)
      : [];
  const storedPhases: Row[] = controlledPhases.length
    ? controlledPhases
    : configuredPhases.data.flatMap(envelope => {
        if (Array.isArray(envelope.payload)) return envelope.payload;
        const p = payload(envelope);
        return rows(p.phases, "phases");
      });
  const phases: Row[] = storedPhases.length
    ? storedPhases
    : [
        ...new Set(
          skills.map(envelope => payload(envelope).phase).filter(Boolean)
        ),
      ].map(name => ({ id: name, label: name }));
  const runs = rows(activity.data, "runs", "activity", "agents", "items");
  const baselineCards = rows(board.data, "items")
    .filter(item =>
      String(item.sourceRecordId ?? "").startsWith("AUDIT-BASELINE:")
    )
    .sort(
      (a, b) =>
        (Number.parseInt(String(a.title), 10) || 0) -
        (Number.parseInt(String(b.title), 10) || 0)
    );
  const phaseState = (index: number) => {
    const card = baselineCards[index];
    if (!card) return { tone: "gray", label: "Not started", skill: "" };
    const activation = (card.skillActivation ?? {}) as Row;
    const completion = Number(activation.completion ?? 0);
    const runStatus = String(activation.runStatus ?? "");
    const skill = String(card.activeSkillId ?? "No skill bound");
    if (card.status === "blocked" || runStatus === "failed")
      return { tone: "red", label: "Blocked", skill };
    if (runStatus === "ready_for_human_gate" && completion >= 100)
      return {
        tone: "green",
        label: `Skill complete · ${completion}% · human gate pending`,
        skill,
      };
    if (
      activation.status === "executed" ||
      card.status === "in_progress" ||
      card.status === "review"
    )
      return {
        tone: "amber",
        label:
          activation.status === "executed"
            ? `More context required${completion ? ` · ${completion}%` : ""}`
            : "Skill active · questions pending",
        skill,
      };
    return { tone: "gray", label: "Not started", skill };
  };
  useEffect(() => {
    setAnswers({});
  }, [selectedId, findingId]);
  const select = (envelope: Row) => {
    setEditing(false);
    setSelectedId(
      `${id(envelope)}@${envelope.version ?? payload(envelope).version ?? ""}`
    );
  };
  useEffect(() => {
    if (!initialSkillId) return;
    const match = skills.find(envelope => id(envelope) === initialSkillId);
    if (match) select(match);
    // The library is loaded asynchronously; selecting is intentionally one-way
    // and does not override a later manual choice by the auditor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSkillId, library.data]);
  return (
    <div className="view-stack">
      <SkillRegistryPanel />
      <Panel
        title="Audit phase flow / PERT"
        subtitle="Phases and dependencies are read from controlled configuration. Presence in the library does not mean executed or complete."
        actions={
          <Badge>
            {baselineCards.filter(
              card =>
                (card.skillActivation as Row | undefined)?.runStatus ===
                "ready_for_human_gate"
            ).length}{" "}
            complete ·{" "}
            {baselineCards.filter(
              card =>
                card.status === "in_progress" ||
                (card.skillActivation as Row | undefined)?.status === "executed"
            ).length}{" "}
            active
          </Badge>
        }
      >
        <ResourceState resource={configuredPhases} />
        <ResourceState resource={board} />
        <div className="assurance-phase-flow">
          {phases.map((p, index) => {
            const state = phaseState(index);
            return (
              <div className="assurance-phase-unit" key={id(p) || index}>
                <button
                  className={`assurance-phase ${phase === id(p) ? "active" : ""} ${state.tone}`}
                  onClick={() => setPhase(phase === id(p) ? "" : id(p))}
                >
                  <Workflow size={15} />
                  <strong>{label(p)}</strong>
                  <small>{text(p.description, "Configured phase")}</small>
                  <small>
                    Governed skill: {state.skill || "not bound"}
                  </small>
                  <span className={`phase-state ${state.tone}`}>
                    {state.label}
                  </span>
                </button>
                {index < phases.length - 1 && (
                  <span className="assurance-phase-arrow">→</span>
                )}
              </div>
            );
          })}
        </div>
        {!phases.length && !configuredPhases.loading && (
          <Empty>No phase flow is configured.</Empty>
        )}
        <Json
          value={{
            phases: storedPhases,
            skillPhaseGroups: phases,
            actualRuns: runs,
          }}
          title="Exact phase dependencies and persisted execution evidence"
        />
      </Panel>
      <Panel
        title="Governed assurance skill library"
        subtitle={`Audit ${auditId} · finding ${findingId || "Not selected"}. Exact skill ID and revision are sent to the execution service.`}
        actions={<Badge>{skills.length} returned contracts</Badge>}
      >
        <ResourceState resource={library} />
        {!library.loading && !library.error && !skills.length && (
          <Empty>
            No configured skills available. Drafts are inspectable but cannot be
            run.
          </Empty>
        )}
        <div className="skill-library-layout">
          <div className="skill-card-grid">
            {skills
              .filter(envelope => !phase || payload(envelope).phase === phase)
              .map(envelope => {
                const skill = payload(envelope);
                const key = `${id(envelope)}@${envelope.version ?? skill.version ?? ""}`;
                return (
                  <button
                    className={`skill-card ${key === selectedId ? "active" : ""}`}
                    key={key}
                    onClick={() => select(envelope)}
                  >
                    <div className="skill-card-top">
                      <Workflow size={14} />
                      <Badge>{text(envelope.status ?? skill.status)}</Badge>
                    </div>
                    <strong>{label(skill)}</strong>
                    <p>{text(skill.purpose, "No purpose returned")}</p>
                    <small>
                      {id(envelope)} · {text(envelope.version ?? skill.version)}
                    </small>
                  </button>
                );
              })}
          </div>
          <div className="skill-detail">
            {selected ? (
              <>
                <div className="skill-detail-head">
                  <div>
                    <span className="tiny-label">
                      {skillId} · revision {text(skillVersion)}
                    </span>
                    <h3>{label(selected)}</h3>
                    <p>{text(selected.purpose, "")}</p>
                  </div>
                  <Badge>{text(selectedEnvelope?.status)}</Badge>
                </div>
                <div className="skill-logic-grid">
                  <article className="skill-logic-card">
                    <span className="tiny-label">What this skill does</span>
                    <p>{text(selected.purpose, "No purpose was returned for this contract.")}</p>
                  </article>
                  <article className="skill-logic-card">
                    <span className="tiny-label">How it guides the auditor</span>
                    <p>{text(selected.description, "No procedure text was returned.")}</p>
                  </article>
                  <article className="skill-logic-card">
                    <span className="tiny-label">When it applies</span>
                    <p>{text(selected.appliesWithin ?? selected.scope, "No applicability statement was returned.")}</p>
                  </article>
                  <article className="skill-logic-card">
                    <span className="tiny-label">Execution path</span>
                    <p>
                      <strong>{text(selected.route)}</strong> in phase{" "}
                      <strong>{text(selected.phase)}</strong>, domain{" "}
                      <strong>{text(selected.domain)}</strong>, executed by{" "}
                      <strong>{text(selected.agent)}</strong>.
                    </p>
                    <div className="skill-chip-row">
                      <Badge tone={registryProof?.handlerPresent ? "ok" : "warn"}>
                        {registryProof?.handlerPresent ? "Handler present" : "Handler proof unavailable"}
                      </Badge>
                      <Badge tone={registryProof?.digestValid ? "ok" : "warn"}>
                        {registryProof?.digestValid ? "Digest valid" : "Digest proof unavailable"}
                      </Badge>
                      <Badge tone={registryProof?.governanceVerified ? "ok" : "warn"}>
                        {registryProof?.governanceVerified ? "Governance verified" : "Governance proof unavailable"}
                      </Badge>
                    </div>
                  </article>
                  <article className="skill-logic-card">
                    <span className="tiny-label">Human decision gate</span>
                    <p>{text(selected.humanGate, "No human gate was returned.")}</p>
                    <small>{text(selected.approvalBasis, "No approval basis was returned.")}</small>
                  </article>
                  <article className="skill-logic-card">
                    <span className="tiny-label">Completion signal</span>
                    <p>{text(selected.completionSignal, "No completion signal was returned.")}</p>
                  </article>
                </div>
                <div className="skill-chip-row">
                  {asList(selected.regulatoryRefs).map(ref => (
                    <span className="skill-chip" key={ref}>
                      <Scale size={12} /> {ref}
                    </span>
                  ))}
                  {asList(selected.part21Sections).map(ref => (
                    <span className="skill-chip" key={`part21-${ref}`}>
                      10 CFR {ref}
                    </span>
                  ))}
                  {asList(selected.appendixBCriteria).map(ref => (
                    <span className="skill-chip" key={`appendix-${ref}`}>
                      Appendix B {ref}
                    </span>
                  ))}
                </div>
                <div className="skill-governance-path">
                  <div>
                    <span className="tiny-label">Governing revision</span>
                    <strong>{text(skillVersion)}</strong>
                  </div>
                  <div>
                    <span className="tiny-label">Status</span>
                    <strong>{text(skillStatus)}</strong>
                  </div>
                  <div>
                    <span className="tiny-label">Approval decision</span>
                    <strong>{text(registryProof?.approvalDecisionId, "Not returned")}</strong>
                  </div>
                  <div>
                    <span className="tiny-label">Payload SHA-256</span>
                    <strong className="skill-hash">
                      {text(
                        selectedEnvelope?.sourceSha256 ??
                          selectedEnvelope?.payloadSha256 ??
                          registryProof?.sourceSha256,
                        "Not returned"
                      )}
                    </strong>
                  </div>
                </div>
                <div className="skill-detail-actions">
                  <button
                    className="ghost-button"
                    onClick={() => setEditing(value => !value)}
                    disabled={!isAdmin}
                    title={
                      isAdmin
                        ? "Create a governed draft revision from this active contract."
                        : "Administrator access is required to create a governed configuration draft."
                    }
                  >
                    <Pencil size={13} />
                    {editing ? "Close editor" : "Edit as governed draft"}
                  </button>
                  {!isAdmin && (
                    <small>
                      You can inspect the full logic, questions, evidence and governance proof. Creating a draft revision is restricted to administrators so the active contract cannot be changed in place.
                    </small>
                  )}
                </div>
                {editing && isAdmin && (
                  <SkillEditor
                    skill={selected}
                    baseVersion={String(skillVersion ?? "")}
                    suggestedVersion={nextSkillVersion(String(skillVersion ?? ""), existingVersions)}
                    existingVersions={existingVersions}
                    knownRoutes={knownRoutes}
                    onClose={() => setEditing(false)}
                    onSaved={() => {
                      library.refresh();
                      catalog.refresh();
                      registry.refresh();
                    }}
                    onOpenConfiguration={onOpenConfiguration}
                  />
                )}
                <div className="skill-required-evidence">
                  <span className="tiny-label">Evidence required before the human gate</span>
                  {asList(selected.requiredEvidence).length ? (
                    <ul>
                      {asList(selected.requiredEvidence).map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      This active revision does not declare retained-evidence requirements. Adding them
                      requires a governed draft, review and activation; the active revision remains
                      unchanged until that decision is recorded.
                    </p>
                  )}
                </div>
                <h4 className="skill-question-heading">
                  Guided questions <Badge>{questions.length}</Badge>
                </h4>
                <div className="assurance-form">
                  {questions.map(question => {
                    const key = String(question.id);
                    const options = Array.isArray(question.options)
                      ? question.options.map(String)
                      : [];
                    return (
                      <label key={key}>
                        {text(question.prompt)}
                        {question.required ? " *" : " (optional)"}
                        {question.input === "choice" ? (
                          <select
                            value={answers[key] ?? ""}
                            onChange={e =>
                              setAnswers({ ...answers, [key]: e.target.value })
                            }
                          >
                            <option value="">Select an answer</option>
                            {options.map(option => (
                              <option key={option}>{option}</option>
                            ))}
                          </select>
                        ) : question.input === "checklist" ? (
                          <div className="assurance-checklist">
                            {options.map(option => {
                              const chosen = Array.isArray(answers[key])
                                ? answers[key]
                                : [];
                              return (
                                <label key={option}>
                                  <input
                                    type="checkbox"
                                    checked={chosen.includes(option)}
                                    onChange={e =>
                                      setAnswers({
                                        ...answers,
                                        [key]: e.target.checked
                                          ? [...chosen, option]
                                          : chosen.filter(
                                              (v: string) => v !== option
                                            ),
                                      })
                                    }
                                  />
                                  {option}
                                </label>
                              );
                            })}
                          </div>
                        ) : (
                          <textarea
                            value={answers[key] ?? ""}
                            onChange={e =>
                              setAnswers({ ...answers, [key]: e.target.value })
                            }
                            rows={3}
                          />
                        )}
                        <small>
                          {text(question.helper, "")}{" "}
                          {text(question.evidenceHint, "")}
                        </small>
                      </label>
                    );
                  })}
                  <ErrorNotice error={action.error} />
                  {missing.length > 0 && (
                    <small>
                      {missing.length} mandatory responses missing. Optional
                      answers cannot substitute.
                    </small>
                  )}
                  {!findingId && (
                    <Empty>
                      Select a real finding in the audit context bar before
                      running a finding-bound skill.
                    </Empty>
                  )}
                  <button
                    className="primary-button"
                    disabled={
                      action.busy ||
                      !canWrite ||
                      !findingId ||
                      !skillId ||
                      !skillVersion ||
                      skillStatus !== "active" ||
                      missing.length > 0
                    }
                    onClick={() =>
                      action.run(async () => {
                        const result = await request("/api/agentkit/run", {
                          auditId,
                          findingId,
                          skillId,
                          skillVersion,
                          answers,
                        });
                        activity.refresh();
                        return result;
                      })
                    }
                  >
                    <Play size={13} />
                    {action.busy
                      ? "Running exact revision…"
                      : "Run selected skill"}
                  </button>
                  {skillStatus !== "active" && (
                    <small>
                      This contract is not active. No execution is authorized by
                      viewing a draft.
                    </small>
                  )}
                </div>
                <AgentResponse response={action.result} />
              </>
            ) : (
              <Empty>
                Select a returned skill to inspect its exact version, questions,
                applicability, required evidence and human gate.
              </Empty>
            )}
          </div>
        </div>
      </Panel>
      <Panel
        title="Persisted AgentKit execution traces"
        subtitle="No simulation or phase completion is inferred."
      >
        <ResourceState resource={activity} />
        {!activity.loading && !activity.error && !runs.length && (
          <Empty>No persisted runs for this audit.</Empty>
        )}
        {runs.length > 0 && (
          <>
            <p className="muted-copy">
              Showing the {Math.min(runs.length, 6)} most recent of {runs.length}{" "}
              persisted runs. Each run is tied to an audit, a governed skill
              revision and a human gate. The full trace records remain available
              below for audit.
            </p>
            <div className="run-summary-grid">
              {runs.slice(0, 6).map((run, index) => {
                const status = String(run.status ?? "unknown");
                const tone =
                  status === "ready_for_human_gate"
                    ? "ok"
                    : status === "failed"
                      ? "danger"
                      : status === "needs_more_context"
                        ? "warn"
                        : "info";
                return (
                  <div
                    className="run-summary"
                    key={`${id(run)}-${index}`}
                  >
                    <div>
                      <strong>{text(run.skillId, "Governed skill run")}</strong>
                      <Badge tone={tone}>
                        {status.replaceAll("_", " ")}
                      </Badge>
                    </div>
                    <small>
                      {text(run.actor, "Unknown actor")} ·{" "}
                      {text(
                        run.completedAt ?? run.startedAt,
                        "time not recorded"
                      )}
                    </small>
                    <small>
                      Trace {text(run.traceId ?? run.id, "not recorded")} ·
                      completion {text(run.completion, "0")}% · human gate{" "}
                      {text(run.humanGate?.status, "pending")}
                    </small>
                  </div>
                );
              })}
            </div>
            <details className="technical-details">
              <summary>
                Technical trace records ({runs.length}) and complete activity
                response
              </summary>
              {runs.map((run, index) => (
                <Json
                  value={run}
                  key={`${id(run)}-${index}`}
                  title={`${label(run, "Execution trace")} · ${text(run.traceId ?? run.id)} · ${text(run.status)}`}
                />
              ))}
              {activity.data && (
                <Json value={activity.data} title="Complete activity response" />
              )}
            </details>
          </>
        )}
      </Panel>
    </div>
  );
}
export function GroundedChat({
  auditId,
  findingId,
}: {
  auditId: string;
  findingId: string;
}) {
  const [question, setQuestion] = useState("");
  const action = useAction();
  const status = useResource("/api/ai/status");
  return (
    <div className="ai-chat-panel">
      <div className="ai-chat-intro">
        <div>
          <span className="tiny-label">LIVE GROUNDED ASSURANCE</span>
          <strong>Ask within the current audit and finding.</strong>
          <p>
            Audit {auditId} · finding {findingId || "Not selected"}. No
            alternate audit or default finding is permitted.
          </p>
        </div>
      </div>
      <ResourceState resource={status} />
      {status.data && (
        <Json value={status.data} title="Actual existing LLM/provider status" />
      )}
      <div className="chat-input-row">
        <textarea
          aria-label="Live graph question"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          rows={3}
          placeholder="Ask about the selected finding, evidence or temporal changes."
        />
        <button
          className="primary-button"
          disabled={action.busy || !findingId || !question.trim()}
          onClick={() =>
            action.run(() =>
              request("/api/ai/ask", {
                auditId,
                findingId,
                question,
                mode: "live",
              })
            )
          }
        >
          {action.busy ? "Requesting live model…" : "Ask live agent"}
        </button>
      </div>
      {!findingId && (
        <Empty>
          Select a persisted finding in this audit. Use card dialogue for
          unlinked intake work.
        </Empty>
      )}
      <ErrorNotice error={action.error} />
      <AgentResponse response={action.result} />
      {Array.isArray(action.result?.followUpQuestions) && (
        <div className="chat-followups">
          {action.result.followUpQuestions.map((q: any, index: number) => (
            <button key={index} onClick={() => setQuestion(text(q))}>
              {text(q)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
