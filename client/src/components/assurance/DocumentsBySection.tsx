import { useMemo, useState } from "react";
import { fileBase64, request, rows, scoped, useAction, useResource, type Row } from "./api";
import { ErrorNotice } from "./Common";
import { ALL_SECTION_TAGS, CHECKLIST_TAGS, REGULATION_TAGS, tagLabel } from "@shared/part21-sections";
import "./casework.css";

const MAX_BYTES = 30 * 1024 * 1024;
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function TagPicker({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [query, setQuery] = useState("");
  const toggle = (tag: string) => onChange(value.includes(tag) ? value.filter(t => t !== tag) : [...value, tag]);
  const match = (t: { tag: string; label: string }) => !query || `${t.tag} ${t.label}`.toLowerCase().includes(query.toLowerCase());
  const groups = useMemo(() => {
    const out = new Map<string, typeof ALL_SECTION_TAGS>();
    for (const t of ALL_SECTION_TAGS.filter(match)) out.set(t.group, [...(out.get(t.group) ?? []), t]);
    return [...out.entries()];
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="tagpicker">
      <input placeholder="Find a section or checklist line" value={query} onChange={e => setQuery(e.target.value)} aria-label="Find a section" />
      <div className="tagpicker-list">
        {groups.map(([group, tags]) => (
          <fieldset key={group}>
            <legend>{group}</legend>
            {tags.map(t => (
              <label key={t.tag} className={value.includes(t.tag) ? "on" : ""}>
                <input type="checkbox" checked={value.includes(t.tag)} onChange={() => toggle(t.tag)} />
                <span><strong>{t.tag.replace("checklist:", "")}</strong> {t.group === "10 CFR Part 21" ? t.label : t.label.replace(/^\S+\s/, "")}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {value.length > 0 && <p className="cw-muted">{value.length} section{value.length === 1 ? "" : "s"} selected</p>}
    </div>
  );
}

/** Documents of any format, several per section, each tagged to the Part 21 sections and checklist lines it supports. */
export function DocumentsBySection({ auditId, canWrite }: { auditId: string; canWrite: boolean }) {
  const docs = useResource(scoped("/api/documents", auditId));
  const [files, setFiles] = useState<File[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [source, setSource] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [view, setView] = useState<"regulation" | "checklist">("regulation");
  const [progress, setProgress] = useState("");
  const upload = useAction();
  const retag = useAction();
  const list = rows(docs.data, "documents");

  const bySection = useMemo(() => {
    const out = new Map<string, Row[]>();
    for (const doc of list) for (const tag of (Array.isArray(doc.tags) ? doc.tags : []) as string[]) out.set(tag, [...(out.get(tag) ?? []), doc]);
    return out;
  }, [list]);
  const untagged = list.filter(doc => !Array.isArray(doc.tags) || !(doc.tags as string[]).some(t => ALL_SECTION_TAGS.some(s => s.tag === t)));
  const sections = view === "regulation" ? REGULATION_TAGS : CHECKLIST_TAGS;

  const send = () =>
    upload.run(async () => {
      if (!files.length) throw new Error("Choose one or more files.");
      if (!tags.length) throw new Error("Pick at least one section the documents support.");
      const tooBig = files.find(f => f.size > MAX_BYTES);
      if (tooBig) throw new Error(`${tooBig.name} is ${size(tooBig.size)}. Files can be up to 30 MB each.`);
      for (const [index, file] of files.entries()) {
        setProgress(`Uploading ${index + 1} of ${files.length}: ${file.name}`);
        await request("/api/documents", {
          auditId,
          auditIds: [auditId],
          title: file.name,
          documentNumber: file.name.replace(/\.[^.]+$/, ""),
          revision: "As received",
          source: source.trim() || "Uploaded for audit review",
          mimeType: file.type || "application/octet-stream",
          tags,
          base64: await fileBase64(file),
        });
      }
      setProgress("");
      setFiles([]);
      await docs.refresh();
      return true;
    });

  return (
    <div className="docsec">
      <section className="docsec-upload">
        <h3>Add documents for review</h3>
        <p className="cw-muted">Any file type, several at once. Tag each upload to every Part 21 section or checklist line it supports; a section can hold as many documents as you need. The original file is kept unchanged with its SHA-256 fingerprint.</p>
        <div className="docsec-grid">
          <div>
            <label className="cw-label">Files
              <input type="file" multiple disabled={!canWrite || upload.busy} onChange={e => setFiles([...(e.target.files ?? [])])} />
            </label>
            {files.length > 0 && <ul className="docsec-files">{files.map(f => <li key={f.name}>{f.name} <span className="cw-muted">{size(f.size)}</span></li>)}</ul>}
            <label className="cw-label">Where it came from (optional)
              <input value={source} onChange={e => setSource(e.target.value)} placeholder="For example, Apex QA records system" />
            </label>
            <button type="button" className="primary-button" disabled={!canWrite || upload.busy || !files.length || !tags.length} onClick={() => void send()}>
              {upload.busy ? progress || "Uploading…" : `Upload ${files.length || ""} document${files.length === 1 ? "" : "s"}`}
            </button>
            {!canWrite && <p className="cw-muted">You can view documents for this audit but not add them.</p>}
            <ErrorNotice error={upload.error} />
          </div>
          <div>
            <span className="cw-label">Sections these documents support</span>
            <TagPicker value={tags} onChange={setTags} />
          </div>
        </div>
      </section>

      <section className="docsec-list">
        <div className="docsec-list-head">
          <h3>Documents by section</h3>
          <div className="prep-filters">
            <button type="button" className={view === "regulation" ? "active" : ""} onClick={() => setView("regulation")}>Part 21 sections</button>
            <button type="button" className={view === "checklist" ? "active" : ""} onClick={() => setView("checklist")}>Audit checklist lines</button>
          </div>
        </div>
        {docs.loading && !docs.data && <p className="cw-muted">Loading documents…</p>}
        {sections.map(section => {
          const items = bySection.get(section.tag) ?? [];
          return (
            <div key={section.tag} className={`docsec-section ${items.length ? "" : "empty"}`}>
              <div className="docsec-section-head">
                <strong>{section.tag.replace("checklist:", "")}</strong>
                <span>{section.group === "10 CFR Part 21" ? section.label : section.label.replace(/^\S+\s/, "")}</span>
                <em>{items.length ? `${items.length} document${items.length === 1 ? "" : "s"}` : "No documents yet"}</em>
              </div>
              {items.map(doc => (
                <div key={String(doc.id)} className="docsec-doc">
                  <a href={`/api/evidence/assets/${encodeURIComponent(String(doc.assetId ?? doc.id))}/download?auditId=${encodeURIComponent(auditId)}`}>{String(doc.title)}</a>
                  <span className="cw-muted">{String(doc.mimeType ?? "")} · {doc.sizeBytes ? size(Number(doc.sizeBytes)) : ""} · {doc.receivedAt ? new Date(String(doc.receivedAt)).toLocaleDateString() : ""}</span>
                  {canWrite && <button type="button" className="text-button" onClick={() => { setEditing(doc); setEditTags((doc.tags as string[]) ?? []); }}>Change sections</button>}
                </div>
              ))}
            </div>
          );
        })}
        {untagged.length > 0 && (
          <div className="docsec-section">
            <div className="docsec-section-head"><strong>Not tagged</strong><span>Documents not linked to a section yet</span><em>{untagged.length}</em></div>
            {untagged.map(doc => (
              <div key={String(doc.id)} className="docsec-doc">
                <a href={`/api/evidence/assets/${encodeURIComponent(String(doc.assetId ?? doc.id))}/download?auditId=${encodeURIComponent(auditId)}`}>{String(doc.title)}</a>
                {canWrite && <button type="button" className="text-button" onClick={() => { setEditing(doc); setEditTags((doc.tags as string[]) ?? []); }}>Add sections</button>}
              </div>
            ))}
          </div>
        )}
      </section>

      {editing && (
        <div className="cw-modal" role="dialog" aria-label="Change sections">
          <div className="cw-modal-body">
            <h3>Sections for {String(editing.title)}</h3>
            <p className="cw-muted">Changing sections is saved as a new revision of the document record. The file itself doesn't change.</p>
            <TagPicker value={editTags} onChange={setEditTags} />
            <ErrorNotice error={retag.error} />
            <div className="cw-actions">
              <button type="button" className="primary-button" disabled={retag.busy} onClick={() => void retag.run(async () => { await request(`/api/documents/${encodeURIComponent(String(editing.id))}/tags`, { auditId, tags: editTags }); setEditing(null); await docs.refresh(); return true; })}>Save sections</button>
              <button type="button" className="ghost-button" onClick={() => setEditing(null)}>Cancel</button>
            </div>
            {editTags.length > 0 && <p className="cw-muted">{editTags.map(tagLabel).join(" · ")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
