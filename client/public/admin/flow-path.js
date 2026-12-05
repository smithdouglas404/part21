// Draws one case flow as a card: the case, where it is, and its path through the stages.
// Plain script, no build step. Read-only: nothing on the card changes a case or a flow.
(function () {
  var LABEL = {
    screening: "QA screening",
    evaluation: "Engineering evaluation",
    qa_review: "QA review & closure",
    officer_routing: "Responsible Officer",
    nrc_initial: "2-day NRC notice",
    nrc_written: "30-day NRC report",
    referral: "Referral to purchasers",
    done: "Done",
  };
  var COMMON = ["screening", "evaluation"];
  var BRANCHES = [
    { id: "closed", label: "Not reportable", steps: ["qa_review"] },
    { id: "reportable", label: "Reportable", steps: ["officer_routing", "nrc_initial", "nrc_written"] },
    { id: "referral", label: "21.21(b) referral", steps: ["referral"] },
  ];

  function needsAttention(f) { return f.status === "failed" || (f.status !== "running" && !f.inStep); }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ago(iso) {
    var s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (s < 60) return s + " s ago"; var m = Math.round(s / 60); if (m < 60) return m + " min ago";
    var h = Math.round(m / 60); if (h < 48) return h + " h ago"; return new Date(iso).toLocaleDateString();
  }
  function stepState(f, step) {
    var visited = f.visited || [];
    if (f.status === "waiting" && f.waitingFor === step) return "current";
    if (visited.indexOf(step) >= 0) return "done";
    if (f.status === "finished") return "skipped";
    return "next";
  }
  function stepChip(f, step) {
    var state = stepState(f, step);
    var li = el("li", "step " + state);
    var mark = el("span", "mark"); mark.setAttribute("aria-hidden", "true");
    li.appendChild(mark);
    li.appendChild(el("span", "name", LABEL[step] || step));
    var said = { current: "waiting here", done: "done", next: "not reached", skipped: "not taken" }[state];
    li.appendChild(el("span", "sr", " (" + said + ")"));
    return li;
  }
  function path(f) {
    var wrap = el("div", "path");
    var main = el("ol", "lane");
    COMMON.forEach(function (s) { main.appendChild(stepChip(f, s)); });
    wrap.appendChild(main);
    var branches = el("div", "branches");
    BRANCHES.forEach(function (b) {
      var taken = f.branch === b.id, decided = Boolean(f.branch);
      var box = el("div", "branch" + (taken ? " taken" : decided ? " untaken" : ""));
      box.appendChild(el("p", "branch-label", b.label + (taken ? "" : decided ? " · not taken" : "")));
      var lane = el("ol", "lane");
      b.steps.forEach(function (s) { lane.appendChild(stepChip(taken || !decided ? f : { visited: [], status: decided ? "finished" : f.status }, s)); });
      var end = el("li", "step end " + (taken && f.status === "finished" ? "done" : decided && !taken ? "skipped" : "next"));
      end.appendChild(el("span", "mark")); end.appendChild(el("span", "name", "Done"));
      lane.appendChild(end);
      box.appendChild(lane);
      branches.appendChild(box);
    });
    wrap.appendChild(branches);
    return wrap;
  }
  function statusText(f) {
    if (f.status === "failed") return { cls: "bad", text: "Flow stopped" + (f.error ? ": " + f.error : "") };
    if (f.status === "running") return { cls: "busy", text: "Moving to the next step…" };
    if (!f.inStep) return { cls: "bad", text: "Out of step: the flow is at " + (LABEL[f.waitingFor] || f.waitingFor || "the end") + ", the case is at " + (LABEL[f.caseGroup] || f.caseGroup || "an unknown stage") };
    if (f.status === "finished") return { cls: "ok", text: "Finished" };
    return { cls: "ok", text: "Waiting for " + (LABEL[f.waitingFor] || f.waitingFor) + " in the app" };
  }
  function card(f, opts) {
    opts = opts || {};
    var li = el("li", "flow" + (needsAttention(f) ? " attention" : ""));
    var head = el("div", "flow-head");
    var titleBox = el("div", "flow-title");
    titleBox.appendChild(el("p", "case-id", (opts.showAudit ? f.auditId + " · " : "") + f.caseId));
    titleBox.appendChild(el("h3", null, f.title || f.caseId));
    head.appendChild(titleBox);
    var st = statusText(f);
    head.appendChild(el("p", "state " + st.cls, st.text));
    li.appendChild(head);
    li.appendChild(path(f));
    var foot = el("div", "flow-foot");
    foot.appendChild(el("span", "muted", "Last change " + ago(f.updatedAt) + " · started " + new Date(f.startedAt).toLocaleString() + (f.restarts ? " · restarted " + f.restarts + "×" : "")));
    if (opts.links && opts.links.logs && f.runId) { var a = el("a", null, "See the run in Dify"); a.href = opts.links.logs; a.target = "_blank"; a.rel = "noopener"; foot.appendChild(a); }
    li.appendChild(foot);
    if (f.recent && f.recent.length) {
      var d = el("details", "recent"); d.appendChild(el("summary", null, "Recent steps"));
      var ul = el("ul");
      f.recent.forEach(function (r) { ul.appendChild(el("li", null, new Date(r.at).toLocaleString() + " · " + r.event.replace(/_/g, " ") + (r.detail ? " · " + (LABEL[r.detail] || r.detail) : ""))); });
      d.appendChild(ul); li.appendChild(d);
    }
    return li;
  }
  window.FlowPath = { card: card, needsAttention: needsAttention, LABEL: LABEL };
})();
