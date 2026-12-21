import type { RubricPoint } from "./types";

/** Never silently expand a missing or ambiguous scope to the entire concept. */
export function selectRubric(rubric: RubricPoint[], ids: string[] | undefined) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) return null;
  const byId = new Map(rubric.map((point) => [point.id, point]));
  if (byId.size !== rubric.length) return null;
  const points: RubricPoint[] = [];
  for (const id of ids) {
    const point = byId.get(id);
    if (!point || !id.trim()) return null;
    points.push(point);
  }
  return points;
}

// Never echo a model-generated claim as a hint. Unknown topics get a part
// number that matches their position in the question, not a guessed verdict.
const topics = new Map<string, string>([
  ["Virtual-to-physical indirection", "Address translation"],
  ["Inter-process memory isolation", "Process isolation"],
  ["Not synonymous with disk swap", "Disk swap"],
  ["Normal trap vs hardware failure", "Fault classification"],
  ["Kernel resolution steps", "Kernel response"],
  ["Legal fault vs segfault", "Access permissions"],
  ["Role of the TLB", "TLB role"],
  ["Why hit rates stay high", "Hit rate"],
  ["Context-switch safety", "Context switching"],
  ["Root cause", "Root cause"],
  ["CPU utilization collapses", "CPU utilization"],
  ["Mitigation", "Mitigation"],
  ["Initial shared mapping", "Initial mappings"],
  ["Lazy copy on write fault", "Write handling"],
  ["Performance benefit with exec()", "Performance with exec()"],
  ["Timer interrupt mechanism", "Timer interrupts"],
  ["State preservation", "Thread state"],
  ["Fairness vs overhead tradeoff", "Scheduling trade-offs"],
  ["Hazard without isolation", "Isolation"],
  ["ASID benefit", "Address space identifiers"],
]);

export function neutralTopic(criterion: string, index: number): string {
  const label = criterion.trim();
  if (/\bCPU utili[sz]ation\b/i.test(label)) return "CPU utilization";
  if (/^(Core mechanism|How it works \/ rationale|Boundary or consequence):/.test(label)) {
    return label.split(":")[0];
  }
  return topics.get(label) ?? `Part ${index + 1}`;
}
