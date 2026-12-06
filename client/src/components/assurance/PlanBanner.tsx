import { useEffect, useState } from "react";
import { request } from "./api";

/** One line under the top of the app when the plan, identity check or location limits real work. */
export function PlanBanner() {
  const [e, setE] = useState<any>(null);
  useEffect(() => { request("/api/me/plan").then(d => setE(d.entitlement)).catch(() => setE(null)); }, []);
  if (!e) return null;
  const betaEnding = e.plan === "beta" && e.betaDaysLeft != null && e.betaDaysLeft <= 7;
  if (e.realWork && !betaEnding && !e.identity.needed && !e.reasons.length) return null;
  const text = betaEnding ? `Your Beta ends in ${e.betaDaysLeft} day${e.betaDaysLeft === 1 ? "" : "s"}. Your account then moves to Free and real records become read-only.` : e.reasons[0];
  if (!text) return null;
  return (
    <div className={`plan-banner ${e.realWork ? "info" : "warn"}`} role="status">
      <span>{text}{!e.realWork ? "" : e.enforcement === "off" && e.reasons.length ? " (Not enforced yet.)" : ""}</span>
      <a href={e.reasons[0]?.includes("agreement") ? "/beta/agreement.html" : "/me/plan.html"}>{e.reasons[0]?.includes("agreement") ? "Beta agreement" : "Plan & identity"}</a>
    </div>
  );
}
