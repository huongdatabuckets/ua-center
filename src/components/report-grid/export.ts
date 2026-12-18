// Export CSV (docs/SPEC.md "Export CSV"): what the user sees. Shown columns in order, filtered and sorted rows,
// the groups of the levels that are open, raw numbers, and the Total row. Leaf rows never show, so never export.
import type { Yyyymmdd } from "@/lib/data/types";
import { toUtcIso } from "@/lib/data/yyyymmdd";

/** The parts of an AG Grid row node these helpers read. */
export interface ExportNode {
  readonly key: string | null;
  readonly field: string | null;
  readonly group: boolean | undefined;
  readonly expanded: boolean;
  readonly level: number;
  readonly parent: ExportNode | null;
  readonly rowPinned: string | null | undefined;
  readonly footer: boolean | undefined;
}

const PATH_SEPARATOR = " -> ";
const isoDate = (value: Yyyymmdd) => toUtcIso(value).slice(0, 10);

export const isTotalNode = (node: Pick<ExportNode, "rowPinned" | "footer" | "level">): boolean =>
  node.rowPinned === "bottom" || Boolean(node.footer) || node.level < 0;

function isShownInTree(node: ExportNode): boolean {
  for (let parent = node.parent; parent && parent.level >= 0; parent = parent.parent) {
    if (!parent.expanded) return false;
  }
  return true;
}

export const skipInExport = (node: ExportNode): boolean => !isTotalNode(node) && (!node.group || !isShownInTree(node));

const keyLabel = (node: ExportNode) => (node.field === "date" ? isoDate(Number(node.key)) : (node.key ?? ""));

/** Group column text: the path from the top level ("applovin -> AL_US"), so each line stands alone in a sheet. */
export function exportGroupLabel(node: ExportNode): string {
  if (isTotalNode(node)) return "Total";
  const path: string[] = [];
  for (let current: ExportNode | null = node; current && current.level >= 0; current = current.parent) path.unshift(keyLabel(current));
  return path.join(PATH_SEPARATOR);
}

/** Text a spreadsheet would run as a formula: prefix a quote so Excel / Sheets show it as text (OWASP CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;
export const csvSafe = (text: string): string => (FORMULA_START.test(text) ? `'${text}` : text);

export const exportFileName = (gameId: string, from: Yyyymmdd, to: Yyyymmdd): string =>
  `${gameId}_campaign_${isoDate(from)}_${isoDate(to)}.csv`;
