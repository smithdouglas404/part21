import { useEffect, useState } from "react";

export type DemoStories = { auditId: string; title: string; stories: Record<string, string> } | null;

let cached: Promise<DemoStories> | null = null;
export function loadDemoStories(): Promise<DemoStories> {
  cached ??= fetch("/api/demo/stories", { credentials: "include" })
    .then(res => (res.ok ? res.json() : null))
    .then(data => (data?.demo ?? null) as DemoStories)
    .catch(() => {
      cached = null;
      return null;
    });
  return cached;
}

export function useDemoStories() {
  const [demo, setDemo] = useState<DemoStories>(null);
  useEffect(() => {
    let live = true;
    void loadDemoStories().then(value => live && setDemo(value));
    return () => {
      live = false;
    };
  }, []);
  return demo;
}

/** Shown inside a demonstration audit: says it's fictional and tells the selected role's part. */
export function DemoBanner({ audit, roleId, roleName }: { audit: Record<string, any> | undefined; roleId: string; roleName: string }) {
  if (!audit?.demo) return null;
  const stories = (audit.roleStories ?? {}) as Record<string, string>;
  const story = stories[roleId];
  const stages = Array.isArray(audit.stages) ? audit.stages : [];
  return (
    <section className="demo-banner" aria-label="Demonstration audit">
      <div className="demo-banner-head">
        <span className="demo-tag">Demo</span>
        <strong>{audit.title}</strong>
      </div>
      <p className="demo-disclaimer">{audit.disclaimer ?? "Demonstration audit with fictional companies and people."} You can look at everything here; nothing can be changed.</p>
      {story && (
        <p className="demo-story">
          <strong>{roleName} in this audit: </strong>
          {story}
        </p>
      )}
      {stages.length > 0 && (
        <details className="demo-stages">
          <summary>How the audit went, stage by stage</summary>
          <ol>
            {stages.map((stage: any) => (
              <li key={stage.stage}>
                <strong>{stage.title}</strong>
                <p>{stage.summary}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {audit.outcome && <p className="demo-outcome">Outcome: {audit.outcome}</p>}
    </section>
  );
}
