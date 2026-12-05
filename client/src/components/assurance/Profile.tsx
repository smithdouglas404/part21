import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Brand } from "./Launch";
import { useDemoStories } from "./DemoStory";

export type RosterRole = {
  id: string;
  name: string;
  description: string;
  example: { name: string; title: string } | null;
};
export type MyProfile = {
  user: { name: string | null; email: string | null; isAdmin: boolean };
  profile: {
    jobTitle: string;
    requestedRoleId: string | null;
    approvedRoleId: string | null;
    status: "pending" | "approved" | "declined";
    note: string | null;
  } | null;
  roles: RosterRole[];
  complete: boolean;
};

export function useMyProfile() {
  const [state, setState] = useState<{ data: MyProfile | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const load = useCallback(async () => {
    setState(previous => ({ ...previous, loading: true, error: null }));
    try {
      const res = await fetch("/api/me/profile", { credentials: "include", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Your profile could not be loaded.");
      setState({ data, error: null, loading: false });
      return data as MyProfile;
    } catch (error) {
      setState(previous => ({ ...previous, error: error instanceof Error ? error.message : String(error), loading: false }));
      return null;
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { ...state, refresh: load };
}

export function roleName(roles: RosterRole[], roleId: string | null | undefined) {
  if (!roleId) return null;
  return roles.find(role => role.id === roleId)?.name ?? roleId;
}

export function ProfileSetup({
  me,
  onSaved,
  onCancel,
  onLogout,
}: {
  me: MyProfile;
  onSaved: () => void;
  onCancel?: () => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState(me.user.name ?? "");
  const [jobTitle, setJobTitle] = useState(me.profile?.jobTitle ?? "");
  const [roleId, setRoleId] = useState(me.profile?.requestedRoleId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = Boolean(me.complete);
  const demo = useDemoStories();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError("Enter your full name.");
    if (!roleId) return setError("Choose the role you perform.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/me/profile", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, jobTitle, roleId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Your profile could not be saved.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="launch-shell">
      <div className="launch-topbar">
        <Brand />
        <button className="ghost-button" type="button" onClick={onLogout}>Sign out</button>
      </div>
      <main className="launch-content profile-setup">
        <form className="launch-panel profile-setup-form" onSubmit={submit}>
          <h1>{editing ? "Your profile and role" : "Tell us who you are"}</h1>
          <p className="profile-setup-lede">
            {me.user.isAdmin
              ? "You're an administrator, so the role you choose applies straight away."
              : editing
                ? "If you choose a different role, an administrator confirms it first. Your current role stays in place until then."
                : "Choose the role you perform. An administrator confirms it before you can open audits."}
          </p>
          <div className="profile-setup-fields">
            <label>
              Full name
              <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" required maxLength={120} />
            </label>
            <label>
              Job title <span className="profile-optional">(optional)</span>
              <input
                value={jobTitle}
                onChange={e => setJobTitle(e.target.value)}
                autoComplete="organization-title"
                maxLength={160}
                placeholder="For example, Supplier Quality Engineer"
              />
            </label>
            {me.user.email && <p className="profile-email">Signed in as {me.user.email}</p>}
          </div>
          <fieldset className="profile-roles">
            <legend>Your role</legend>
            {me.roles.map(role => (
              <label key={role.id} className={`profile-role-option ${roleId === role.id ? "active" : ""}`}>
                <input type="radio" name="role" value={role.id} checked={roleId === role.id} onChange={() => setRoleId(role.id)} />
                <span className="profile-role-text">
                  <strong>{role.name}</strong>
                  <small>{role.description}</small>
                  {role.example && (
                    <em>
                      For example, {role.example.name}, {role.example.title}
                    </em>
                  )}
                  {demo?.stories?.[role.id] && roleId === role.id && (
                    <span className="profile-demo-story">In the Apex demo audit: {demo.stories[role.id]}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          {error && <p className="profile-error" role="alert">{error}</p>}
          <div className="profile-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "Saving…" : me.user.isAdmin ? "Save and continue" : editing ? "Save changes" : "Send for approval"}
            </button>
            {onCancel && (
              <button className="ghost-button" type="button" onClick={onCancel}>Cancel</button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}

export function PendingAccess({
  me,
  onEdit,
  onCheck,
  onLogout,
}: {
  me: MyProfile;
  onEdit: () => void;
  onCheck: () => void;
  onLogout: () => void;
}) {
  const declined = me.profile?.status === "declined";
  const requested = roleName(me.roles, me.profile?.requestedRoleId);
  return (
    <div className="launch-shell">
      <div className="launch-topbar">
        <Brand />
        <button className="ghost-button" type="button" onClick={onLogout}>Sign out</button>
      </div>
      <main className="launch-content profile-setup">
        <section className="launch-panel profile-setup-form">
          <h1>{declined ? "Your access request was not approved" : `Thanks, ${me.user.name ?? "there"}`}</h1>
          {declined ? (
            <p className="profile-setup-lede">
              An administrator declined your request for {requested}.
              {me.profile?.note ? ` Their note: ${me.profile.note}` : ""} You can choose a different role and send it again.
            </p>
          ) : (
            <p className="profile-setup-lede">
              Your request to work as <strong>{requested}</strong> is with an administrator.
              Once they confirm it, you'll be able to open the audits you've been given.
            </p>
          )}
          <div className="profile-actions">
            <button className="primary-button" type="button" onClick={onCheck}>Check again</button>
            <button className="ghost-button" type="button" onClick={onEdit}>Change my details</button>
          </div>
        </section>
      </main>
    </div>
  );
}
