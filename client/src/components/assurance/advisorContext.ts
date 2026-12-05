// Which Part 21 case and section the person is working in, so the Advisor can answer for that section.
export type AdvisorFocus = { caseId?: string; section?: string; caseTitle?: string };
let focus: AdvisorFocus = {};
const listeners = new Set<(f: AdvisorFocus) => void>();
export function setAdvisorFocus(next: AdvisorFocus) {
  focus = next;
  listeners.forEach(fn => fn(focus));
}
export function getAdvisorFocus() {
  return focus;
}
export function onAdvisorFocus(fn: (f: AdvisorFocus) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
