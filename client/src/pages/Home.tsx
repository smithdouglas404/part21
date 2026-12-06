import { useEffect, useState } from "react";
import AuditAlerts from "@/components/AuditAlerts";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { Admin } from "@/components/assurance/Admin";
import { PlanBanner } from "@/components/assurance/PlanBanner";
import { RbacAdmin } from "@/components/assurance/Rbac";
import {
  Empty,
  ErrorNotice,
  Inspector,
  Panel,
  ResourceState,
} from "@/components/assurance/Common";
import { Brand, Launch } from "@/components/assurance/Launch";
import { Landing } from "@/components/assurance/Landing";
import { Advisor } from "@/components/assurance/Advisor";
import { PendingAccess, ProfileSetup, roleName, useMyProfile } from "@/components/assurance/Profile";
import { Workspace } from "@/components/assurance/Workspace";
import {
  ApiError,
  id,
  rows,
  storageGet,
  storageSet,
  useConfigurations,
  useResource,
  type Principal,
  type Row,
} from "@/components/assurance/api";
import "@/components/assurance/assurance.css";

function AuthenticatedHome({
  principal,
  onLogout,
  refreshSession,
}: {
  principal: Principal;
  onLogout: () => void;
  refreshSession: () => Promise<boolean>;
}) {
  const audits = useResource("/api/domain/audits");
  const personas = useConfigurations("persona");
  const me = useMyProfile();
  const [editProfile, setEditProfile] = useState(false);
  const prefix = `assurance:${principal.id}`;
  const [auditId, setAuditId] = useState(() => storageGet(`${prefix}:audit`));
  const [lensId, setLensId] = useState(() => storageGet(`${prefix}:lens`));
  const [entered, setEntered] = useState(
    () => storageGet(`${prefix}:entered`) === "true"
  );
  const [admin, setAdmin] = useState(false);
  const [roles, setRoles] = useState(false);
  const [refreshState, setRefreshState] = useState<
    "idle" | "refreshing" | "done" | "failed"
  >("idle");
  const [refreshAt, setRefreshAt] = useState("");
  // The server filters the register by the caller's persisted grants on every request. Filtering
  // again from the session snapshot hid audits granted after the page loaded.
  const list = rows(audits.data, "audits");
  const validAudit = list.some(row => id(row) === auditId);
  const validLens = personas.data.some(row => id(row) === lensId);
  const onAudit = (value: string) => {
    setAuditId(value);
    storageSet(`${prefix}:audit`, value);
  };
  const onLens = (value: string) => {
    setLensId(value);
    storageSet(`${prefix}:lens`, value);
  };
  const onCreated = (audit: Row) => {
    onAudit(id(audit));
    audits.refresh();
  };
  const refreshScope = async () => {
    if (refreshState === "refreshing") return false;
    setRefreshState("refreshing");
    const sessionOk = await refreshSession();
    if (!sessionOk) {
      setRefreshState("failed");
      return false;
    }
    const [nextAudits, nextPersonas] = await Promise.all([
      audits.refresh(),
      personas.refresh(),
    ]);
    if (nextAudits === null || nextPersonas === null) {
      setRefreshState("failed");
      return false;
    }
    setRefreshAt(
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date())
    );
    setRefreshState("done");
    return true;
  };
  const myRoleId = me.data?.profile?.approvedRoleId ?? null;
  useEffect(() => {
    // Start in the lens that matches the person's own role, unless they already chose one.
    if (!myRoleId || lensId || !personas.data.some(row => id(row) === myRoleId)) return;
    onLens(myRoleId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myRoleId, personas.data, lensId]);
  if (me.loading && !me.data)
    return (
      <div className="launch-shell">
        <main className="launch-content">
          <Panel title="Loading your profile…">
            <Empty>Checking your name and role.</Empty>
          </Panel>
        </main>
      </div>
    );
  if (me.data && (!me.data.complete || editProfile))
    return (
      <ProfileSetup
        me={me.data}
        onSaved={() => {
          setEditProfile(false);
          void me.refresh().then(() => refreshSession());
        }}
        onCancel={me.data.complete ? () => setEditProfile(false) : undefined}
        onLogout={onLogout}
      />
    );
  if (me.data && !me.data.user.isAdmin && me.data.profile?.status !== "approved")
    return (
      <PendingAccess
        me={me.data}
        onEdit={() => setEditProfile(true)}
        onCheck={() => void me.refresh().then(() => refreshSession())}
        onLogout={onLogout}
      />
    );
  if (
    entered &&
    ((audits.loading && audits.data == null) ||
      (personas.loading && personas.data == null))
  )
    return (
      <div className="launch-shell">
        <main className="launch-content">
          <Panel title="Reloading authenticated workspace">
            <ResourceState resource={audits} />
            <ResourceState resource={personas} />
          </Panel>
        </main>
      </div>
    );
  if (entered && (audits.error || personas.error))
    return (
      <div className="launch-shell">
        <main className="launch-content">
          <Panel
            title="Authenticated scope could not be loaded"
            subtitle="The workspace is blocked rather than entering with a stale lens or audit list."
          >
            <ResourceState resource={audits} />
            <ResourceState resource={personas} />
          </Panel>
        </main>
      </div>
    );
  if (entered && validAudit && validLens)
    return (
      <>
      <PlanBanner />
      <Advisor auditId={auditId} lensId={lensId} screen="audit workspace" />
      <Workspace
        key={auditId}
        principal={principal}
        auditId={auditId}
        auditList={list}
        personas={personas.data}
        lensId={lensId}
        onLens={onLens}
        onAudit={onAudit}
        onCreated={onCreated}
        onLogout={onLogout}
        refreshSession={refreshScope}
      />
      </>
    );
  return (
    <>
      <PlanBanner />
      <Advisor auditId={validAudit ? auditId : undefined} lensId={lensId} screen="audit selection" />
      <div className="assurance-launch-actions">
        <details className="profile-menu">
          <summary className="ghost-button" aria-label="Profile menu">
            <span className="profile-avatar" aria-hidden="true">
              {(principal.actor || "?").trim().charAt(0).toUpperCase()}
            </span>
            <span className="profile-name">{principal.actor}</span>
            <span className="profile-role">
              {roleName(me.data?.roles ?? [], myRoleId) ?? (principal.isAdmin ? "Administrator" : "Member")}
            </span>
          </summary>
          <div className="profile-menu-panel" role="menu">
            <p className="profile-menu-heading">My profile</p>
            <button role="menuitem" type="button" onClick={() => setEditProfile(true)}>
              My name &amp; role
            </button>
            <a role="menuitem" href="/org/setup.html">My organization</a>
            <a role="menuitem" href="/why.html">What sets us apart</a>
            <a role="menuitem" href="/me/plan.html">Plan &amp; identity</a>
            <a role="menuitem" href="/me/ai-keys.html">My AI keys &amp; usage</a>
            <button
              role="menuitem"
              type="button"
              onClick={() => void refreshScope()}
              disabled={refreshState === "refreshing"}
            >
              <RefreshCw size={13} className={refreshState === "refreshing" ? "spin" : undefined} />
              {refreshState === "refreshing" ? "Refreshing access…" : "Refresh my access"}
            </button>
            {principal.isAdmin && (
              <>
                <p className="profile-menu-heading">Administration</p>
                <a role="menuitem" href="/admin/ai.html#people">People</a>
                <a role="menuitem" href="/admin/access.html">Access policy &amp; plans</a>
                <button role="menuitem" type="button" onClick={() => setRoles(true)}>
                  Roles &amp; permissions
                </button>
                <button role="menuitem" type="button" onClick={() => setAdmin(true)}>
                  Audit access, rule sets &amp; settings
                </button>
                <a role="menuitem" href="/admin/ai.html#company">Company AI key</a>
                <a role="menuitem" href="/admin/ai.html#usage">AI usage &amp; chargeback</a>
                <a role="menuitem" href="/admin/ai.html#voice">Advisor voice</a>
              </>
            )}
            <hr />
            <button role="menuitem" type="button" onClick={onLogout}>Sign out</button>
          </div>
        </details>
        {refreshState !== "idle" && (
          <span
            role="status"
            aria-live="polite"
            className={`session-refresh-note is-${refreshState}`}
          >
            {refreshState === "refreshing"
              ? "Checking the server for updated identity, grants, audits and lenses…"
              : refreshState === "done"
                ? `Session and audit scope refreshed at ${refreshAt}.`
                : "Session refresh failed. Sign in again or check the server."}
          </span>
        )}
      </div>
      {auditId && entered && (
        <AuditAlerts
          auditId={auditId}
          canWrite={
            principal.isAdmin ||
            (principal.access !== "look_only" &&
              principal.auditWriteIds?.includes(auditId) === true)
          }
        />
      )}
      <Launch
        principal={principal}
        roster={me.data?.roles ?? []}
        myRoleId={myRoleId}
        isAdmin={principal.isAdmin}
        audits={audits}
        personas={personas}
        selectedAudit={auditId}
        selectedLens={lensId}
        onAudit={onAudit}
        onLens={onLens}
        onCreated={onCreated}
        refreshAudits={audits.refresh}
        onEnter={() => {
          setEntered(true);
          storageSet(`${prefix}:entered`, "true");
        }}
      />
      {entered &&
        (!validAudit || !validLens) &&
        !audits.loading &&
        !personas.loading && (
          <div className="assurance-scope-notice">
            The saved audit or persona is no longer available. Select an
            authorized audit and active lens; no fallback context is used.
          </div>
        )}
      {!principal.isAdmin &&
        !audits.loading &&
        !audits.error &&
        !list.length && (
          <div className="assurance-scope-notice">
            No audit scope is granted to principal {principal.id}. Ask an
            application administrator to issue an explicit audit grant.
            Selecting a lens cannot grant access and a read-only connector
            cannot be elevated.
          </div>
        )}
      {roles && (
        <Inspector
          title="Roles & permissions"
          description="Each role is a set of permissions by area. Assign people to roles per audit under Audit access & configuration."
          onClose={() => setRoles(false)}
        >
          <RbacAdmin principal={principal} auditId={validAudit ? auditId : undefined} />
        </Inspector>
      )}
      {admin && (
        <Inspector
          title="Administrator scope & configuration setup"
          description="No audit is silently selected. Actual directory, grants and immutable configuration revisions only."
          onClose={() => setAdmin(false)}
        >
          <Admin
            principal={principal}
            auditId={validAudit ? auditId : undefined}
          />
        </Inspector>
      )}
    </>
  );
}
export default function Home() {
  const session = useResource<{ principal: Principal; auditIds?: string[] }>(
    "/api/session"
  );
  const [expired, setExpired] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const logout = trpc.auth.logout.useMutation();
  const utilities = trpc.useUtils();
  useEffect(() => {
    const expire = () => setExpired(true);
    window.addEventListener("assurance-session-expired", expire);
    return () =>
      window.removeEventListener("assurance-session-expired", expire);
  }, []);
  const refresh = async (): Promise<boolean> => {
    setExpired(false);
    const refreshed = await session.refresh();
    return refreshed !== null;
  };
  const signOut = async () => {
    try {
      await logout.mutateAsync();
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : String(error));
    } finally {
      utilities.auth.me.setData(undefined, null);
      setExpired(true);
      session.refresh();
    }
  };
  const principal = !expired ? session.data?.principal : null;
  if (principal?.id)
    return (
      <AuthenticatedHome
        key={String(principal.id)}
        principal={principal}
        onLogout={() => void signOut()}
        refreshSession={refresh}
      />
    );
  const unauthorized =
    expired ||
    (session.error instanceof ApiError && session.error.status === 401);
  const serviceError =
    !unauthorized && session.error
      ? "The sign-in service is not responding. Try again in a minute."
      : loginError;
  return (
    <Landing
      checking={session.loading && !expired && !session.error}
      serviceError={serviceError}
      onSignedIn={() => void refresh()}
    />
  );
}
