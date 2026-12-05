import { useEffect, useRef, useState, type FormEvent } from "react";
import "./landing.css";

type RosterRole = {
  id: string;
  name: string;
  description: string;
  example: { name: string; title: string } | null;
};

declare global {
  interface Window {
    Clerk?: any;
  }
}

function clerkHost(publishableKey: string) {
  try {
    return atob(publishableKey.split("_")[2]).replace(/\$$/, "");
  } catch {
    return "";
  }
}

let clerkLoading: Promise<any> | null = null;
function loadClerk(publishableKey: string) {
  if (clerkLoading) return clerkLoading;
  const host = clerkHost(publishableKey);
  if (!host) return Promise.reject(new Error("Clerk is not configured."));
  clerkLoading = new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.async = true;
    tag.crossOrigin = "anonymous";
    tag.setAttribute("data-clerk-publishable-key", publishableKey);
    tag.src = `https://${host}/npm/@clerk/clerk-js@5/dist/clerk.browser.js`;
    tag.onload = async () => {
      try {
        await window.Clerk.load();
        resolve(window.Clerk);
      } catch (error) {
        reject(error);
      }
    };
    tag.onerror = () => {
      clerkLoading = null;
      reject(new Error("Google and email sign-in could not load."));
    };
    document.head.appendChild(tag);
  });
  return clerkLoading;
}

function SignInCard({
  checking,
  serviceError,
  onSignedIn,
}: {
  checking: boolean;
  serviceError: string | null;
  onSignedIn: () => void;
}) {
  const publishableKey = window.__APP_CONFIG__?.clerkPublishableKey ?? "";
  const passwordLogin = Boolean(window.__APP_CONFIG__?.passwordLogin ?? true);
  const [mode, setMode] = useState<"clerk" | "password">(
    publishableKey ? "clerk" : "password"
  );
  const [clerkState, setClerkState] = useState<
    "loading" | "ready" | "signed-in" | "failed"
  >("loading");
  const [clerkEmail, setClerkEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);

  const exchange = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await window.Clerk.session.getToken();
      const res = await fetch("/api/auth/clerk", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        history.replaceState(null, "", "/");
        onSignedIn();
        return;
      }
      setError(data.error || "Sign-in failed. Try again.");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!publishableKey || mode !== "clerk") return;
    let cancelled = false;
    loadClerk(publishableKey)
      .then(clerk => {
        if (cancelled) return;
        if (clerk.user) {
          setClerkEmail(clerk.user.primaryEmailAddress?.emailAddress ?? "");
          setClerkState("signed-in");
          if (new URLSearchParams(location.search).get("clerk") === "1") void exchange();
          return;
        }
        setClerkState("ready");
        const back = `${location.origin}/?clerk=1`;
        if (mountRef.current)
          clerk.mountSignIn(mountRef.current, {
            forceRedirectUrl: back,
            signUpForceRedirectUrl: back,
            appearance: {
              variables: {
                colorPrimary: "#0f5e6b",
                fontFamily: '"IBM Plex Sans", system-ui, sans-serif',
                borderRadius: "6px",
              },
              elements: {
                rootBox: { width: "100%" },
                cardBox: { width: "100%", boxShadow: "none", border: "0" },
                card: { boxShadow: "none", padding: "8px" },
                header: { display: "none" },
              },
            },
          });
      })
      .catch(() => {
        if (!cancelled) setClerkState("failed");
      });
    return () => {
      cancelled = true;
      try {
        if (mountRef.current && window.Clerk?.unmountSignIn) window.Clerk.unmountSignIn(mountRef.current);
      } catch {
        /* already unmounted */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishableKey, mode, attempt]);

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!email || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) return onSignedIn();
      setError(data.error || "Sign-in failed.");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="lp-signin" id="sign-in" aria-labelledby="lp-signin-title">
      <h2 id="lp-signin-title">Sign in or request access</h2>
      <p className="lp-signin-lede">
        New here? Sign up with Google or your work email. You will tell us your
        name and the role you perform, and an administrator confirms it.
      </p>
      {serviceError && <p className="lp-error" role="alert">{serviceError}</p>}
      {checking ? (
        <p className="lp-muted">Checking whether you are already signed in…</p>
      ) : mode === "clerk" ? (
        <>
          {clerkState === "loading" && <p className="lp-muted">Loading sign-in…</p>}
          {clerkState === "failed" && (
            <p className="lp-error" role="alert">
              Google and email sign-in could not load. Use your Part 21 password instead.
            </p>
          )}
          {clerkState === "signed-in" && (
            <div className="lp-continue">
              <p>
                Signed in as <strong>{clerkEmail}</strong>
              </p>
              <button className="lp-button" type="button" onClick={() => void exchange()} disabled={busy}>
                {busy ? "Opening Part 21…" : "Continue to Part 21"}
              </button>
              <button
                className="lp-link"
                type="button"
                onClick={async () => {
                  await window.Clerk.signOut();
                  setClerkState("loading");
                  setAttempt(n => n + 1);
                }}
              >
                Use a different account
              </button>
            </div>
          )}
          <div ref={mountRef} className="lp-clerk" hidden={clerkState !== "ready"} />
          {passwordLogin && (
            <button className="lp-link" type="button" onClick={() => { setError(null); setMode("password"); }}>
              Sign in with a Part 21 password instead
            </button>
          )}
        </>
      ) : (
        <form className="lp-form" onSubmit={submitPassword} noValidate>
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <button className="lp-button" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <a className="lp-link" href="/login.html?setup=1">Set or reset your password</a>
          {publishableKey && (
            <button className="lp-link" type="button" onClick={() => { setError(null); setClerkState("loading"); setMode("clerk"); }}>
              Sign in or sign up with Google or email
            </button>
          )}
        </form>
      )}
      {error && <p className="lp-error" role="alert">{error}</p>}
    </aside>
  );
}

const CLOCKS = [
  { day: 0, when: "Day 0", label: "Deviation discovered", detail: "The evaluation clock starts from recorded trigger facts, not a typed-in date." },
  { day: 12, when: "2 days after the officer is told", label: "Initial notification", detail: "Once the responsible officer learns of a reportable defect, the NRC must hear within two days." },
  { day: 42, when: "30 days after that", label: "Written report", detail: "The full written notification follows within thirty days of the initial notice." },
  { day: 60, when: "Day 60", label: "Evaluation complete", detail: "Sixty days from discovery, the evaluation is finished or an interim report is filed." },
];

const FEATURES = [
  {
    title: "Clocks that compute themselves",
    body: "The 2, 30 and 60-day Part 21 deadlines are derived from what was recorded and when. A supervisor watches every open case and writes a notice when a boundary is crossed.",
  },
  {
    title: "Regulation text you can check",
    body: "10 CFR Part 21 and Part 50 Appendix B are pulled from the eCFR, pinned to a date and split into provisions. A citation to a paragraph that doesn't exist fails instead of rendering.",
  },
  {
    title: "Evidence with its history",
    body: "Products, suppliers, evidence, people and changes sit in a graph that remembers when each fact was true and when it was recorded, so a finding traces back to its source.",
  },
  {
    title: "The six Part 21 records",
    body: "Audit program, deviation evaluation, NRC notification, procurement review, dedication package and independent review — each revisioned, with its own approval path.",
  },
  {
    title: "An assistant that stays in its lane",
    body: "The AI answers from your audit's records and the pinned regulation, never computes or extends a clock, and can't approve a gate. Each person uses their own AI key, and costs are tracked per person.",
  },
  {
    title: "Roles an administrator controls",
    body: "What someone can see, create, change or approve follows their role. A role someone asks for grants nothing until an administrator confirms it.",
  },
];

export function Landing({
  checking,
  serviceError,
  onSignedIn,
}: {
  checking: boolean;
  serviceError: string | null;
  onSignedIn: () => void;
}) {
  const [roster, setRoster] = useState<RosterRole[] | null>(null);
  useEffect(() => {
    fetch("/api/public/roles")
      .then(res => (res.ok ? res.json() : null))
      .then(data => setRoster(data?.roles ?? []))
      .catch(() => setRoster([]));
  }, []);
  const year = new Date().getFullYear();
  return (
    <div className="lp">
      <header className="lp-nav">
        <a className="lp-brand" href="/" aria-label="Part 21 Assurance OS home">
          <span className="lp-brand-mark" aria-hidden="true">21</span>
          <span>Part 21 Assurance OS</span>
        </a>
        <nav aria-label="Page sections">
          <a href="#why">Why it exists</a>
          <a href="#features">What it does</a>
          <a href="#roles">Roles</a>
          <a className="lp-nav-cta" href="#sign-in">Sign in</a>
        </nav>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <h1>Every deviation evaluated, every clock met, every call on the record.</h1>
            <p className="lp-hero-lede">
              Part 21 Assurance OS is a working space for nuclear suppliers and
              licensees who must find, evaluate and report defects under 10 CFR
              Part 21. It keeps the evidence, the regulation and the deadlines in
              one place, so an inspector can follow how each decision was made.
            </p>
            <ul className="lp-hero-points">
              <li>Audits, findings and evidence in one register</li>
              <li>Deadlines computed from facts, watched continuously</li>
              <li>Human sign-off on every regulatory decision</li>
            </ul>
          </div>
          <SignInCard checking={checking} serviceError={serviceError} onSignedIn={onSignedIn} />
        </section>

        <section className="lp-clock" aria-labelledby="lp-clock-title">
          <div className="lp-clock-head">
            <h2 id="lp-clock-title">The 60 days Part 21 gives you</h2>
            <p>From the day a deviation is found, the rule sets fixed deadlines. Miss one and the finding becomes an enforcement matter.</p>
          </div>
          <ol className="lp-timeline">
            {CLOCKS.map(clock => (
              <li key={clock.day} style={{ ["--at" as string]: `${(clock.day / 60) * 100}%` }}>
                <span className="lp-day">{clock.when}</span>
                <strong>{clock.label}</strong>
                <p>{clock.detail}</p>
              </li>
            ))}
          </ol>
          <p className="lp-footnote">
            Simplified from 10 CFR 21.21, with one example case drawn to scale. The 2 and
            30-day clocks run from when the responsible officer is informed, so in practice
            they can start anywhere inside the 60 days.
          </p>
        </section>

        <section className="lp-why" id="why" aria-labelledby="lp-why-title">
          <h2 id="lp-why-title">Why we built it</h2>
          <div className="lp-why-body">
            <p>
              Part 21 work usually lives in spreadsheets, email threads and binders.
              Deadlines are tracked by hand, evidence is copied from system to
              system, and the reasoning behind a reportability call is
              reconstructed months later when an inspector asks for it.
            </p>
            <p>
              We built Part 21 Assurance OS so that the record is made as the work
              happens. Every evaluation is tied to the regulation text that applied
              on that date, to the evidence behind it and to the named, qualified
              person who decided it. Nothing is served from sample data, and
              nothing an AI drafts counts until a person approves it.
            </p>
            <p className="lp-why-note">
              It is an engineering workspace, not a certified compliance product.
              Your quality program still governs how it is used.
            </p>
          </div>
        </section>

        <section className="lp-features" id="features" aria-labelledby="lp-features-title">
          <h2 id="lp-features-title">What it does</h2>
          <dl>
            {FEATURES.map(feature => (
              <div key={feature.title}>
                <dt>{feature.title}</dt>
                <dd>{feature.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lp-steps" aria-labelledby="lp-steps-title">
          <h2 id="lp-steps-title">Getting started</h2>
          <ol>
            <li>
              <strong>Sign in</strong>
              <p>Use Google, a work email code, or the password your administrator set up.</p>
            </li>
            <li>
              <strong>Tell us who you are</strong>
              <p>Enter your name and job title and pick the role you perform. An administrator confirms it.</p>
            </li>
            <li>
              <strong>Open an audit</strong>
              <p>Pick an existing audit you've been given access to, or start a new one if your role allows it.</p>
            </li>
          </ol>
        </section>

        <section className="lp-roles" id="roles" aria-labelledby="lp-roles-title">
          <h2 id="lp-roles-title">Who works in it</h2>
          <p className="lp-roles-lede">
            Each role sees and does different things. The people named here are
            fictional examples used in the demonstration audits.
          </p>
          {roster === null ? (
            <p className="lp-muted">Loading roles…</p>
          ) : roster.length === 0 ? (
            <p className="lp-muted">The role list is not available right now. Sign in to see it.</p>
          ) : (
            <table className="lp-roster">
              <thead>
                <tr>
                  <th scope="col">Role</th>
                  <th scope="col">Example person</th>
                  <th scope="col">What they do here</th>
                </tr>
              </thead>
              <tbody>
                {roster.map(role => (
                  <tr key={role.id}>
                    <th scope="row">{role.name}</th>
                    <td>
                      {role.example ? (
                        <>
                          <span className="lp-person">{role.example.name}</span>
                          <span className="lp-person-title">{role.example.title}</span>
                        </>
                      ) : (
                        <span className="lp-muted">No example yet</span>
                      )}
                    </td>
                    <td>{role.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>

      <footer className="lp-footer">
        <p>Part 21 Assurance OS, {year}</p>
        <p>An engineering workspace for 10 CFR Part 21 and Part 50 Appendix B. Human review is required for every regulatory decision.</p>
      </footer>
    </div>
  );
}
