// Reads the regulation back, word for word, from the pinned eCFR snapshot. No AI writes any of
// the answer: citations are matched by pattern, topics by the checked knowledge base, and the
// text returned is the regulation's own.
import { regulatoryExcerptsFor } from "./regulatory-context";
import { findKnowledge } from "../shared/part21-knowledge";

const WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };

/** Turns spoken forms like "twenty one point twenty one a two" into "21.21 a 2". */
export function normalizeSpoken(input: string) {
  let s = ` ${input.toLowerCase().replace(/[-–]/g, " ")} `;
  s = s.replace(/\b(twenty|thirty|forty|fifty|sixty)\s+(one|two|three|four|five|six|seven|eight|nine)\b/g, (_m, t, u) => String(WORDS[t] + WORDS[u]));
  s = s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty)\b/g, w => String(WORDS[w]));
  s = s.replace(/\s+point\s+/g, ".").replace(/\bsection\b|\bpart\b|\bparagraph\b|\bcfr\b|\b10\s+cfr\b/g, " ");
  return s.replace(/\s+/g, " ").trim();
}

export function citationsFromQuery(query: string): string[] {
  const text = normalizeSpoken(query);
  const out: string[] = [];
  const re = /\b21\s*\.\s*(\d{1,2})\s*(?:\(?\s*([a-e])\s*\)?)?\s*(?:\(?\s*(\d)\s*\)?)?\s*(?:\(?\s*(i{1,3}|iv|v|vi{0,3}|ix)\s*\)?)?/g;
  for (const m of text.matchAll(re)) {
    let ref = `10 CFR 21.${m[1]}`;
    if (m[2]) ref += `(${m[2]})`;
    if (m[2] && m[3]) ref += `(${m[3]})`;
    if (m[2] && m[3] && m[4]) ref += `(${m[4]})`;
    out.push(ref);
  }
  return [...new Set(out)].slice(0, 4);
}

export async function readRegulation(query: string) {
  const q = String(query ?? "").trim().slice(0, 500);
  if (!q) return { ok: false, error: "Say or type a section, like 21.21(a)(2), or a topic, like postings." };
  const direct = citationsFromQuery(q);
  const topics = direct.length ? [] : findKnowledge(q, 1);
  const citations = direct.length ? direct : topics.flatMap(t => t.citations).slice(0, 3);
  const excerpts = citations.length ? await regulatoryExcerptsFor(citations, 4, 4000) : [];
  const quoted = excerpts.filter(e => e.status === "quoted");
  return {
    ok: true,
    query: q,
    matchedBy: direct.length ? "citation" : topics.length ? "topic" : "none",
    topic: topics[0] ? { title: topics[0].topic, explanation: topics[0].answer, note: "Checked plain-English summary written by people, not AI." } : null,
    excerpts: quoted.map(e => ({ citation: e.citation, heading: e.heading, text: e.text, truncated: e.truncated, sourceAsOf: e.sourceAsOf })),
    unresolved: excerpts.filter(e => e.status !== "quoted").map(e => e.citation),
    readAloud: quoted.map(e => `${e.citation.replace("10 CFR ", "Section ")}. ${e.text}`).join(" "),
    source: "eCFR 10 CFR Part 21, pinned snapshot",
  };
}
