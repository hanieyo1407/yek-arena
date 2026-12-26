/** The sections of CHANGELOG.md, which is written for every version (see docs/RELEASE.md). */
export interface Change { version: string; date: string | null; trial: boolean; intro: string; groups: { title: string; items: string[] }[] }
/** Reads the sections that are versions (`## 1.0.0 – 2026-12-24`); what comes before the first of them is left out. */
export function readChangelog(text: string): Change[] {
  const out: Change[] = [];
  for (const part of text.replace(/\r\n/g, '\n').split(/^## /m).slice(1)) {
    const [head = '', ...rest] = part.split('\n'), m = /^(\d+\.\d{1,2}\.\d{1,2}(?:-\d{1,2})?)\s*(?:[–—-]\s*(\d{4}-\d{2}-\d{2}))?/.exec(head.trim()); if (!m) continue;
    const c: Change = { version: m[1]!, date: m[2] ?? null, trial: !!m[1]!.includes('-'), intro: '', groups: [] }; let at: { title: string; items: string[] } | null = null;
    for (const raw of rest) {
      const line = raw.trim(); if (!line) continue;
      if (line.startsWith('**') && line.endsWith('**') && !line.startsWith('- ')) { at = { title: line.slice(2, -2).replace(/\.$/, ''), items: [] }; c.groups.push(at); continue; }
      if (line.startsWith('- ')) { if (!at) { at = { title: '', items: [] }; c.groups.push(at); } at.items.push(line.slice(2)); continue; }
      if (!at) c.intro += (c.intro ? ' ' : '') + line;
    }
    c.groups = c.groups.filter((g) => g.items.length); out.push(c);
  }
  return out;
}
/** True for a line that points to a file, `name`, so the link can be set in the text as it is written. */
export const FILE_REF = /^[\w.\-/]+\.(md|txt|json|sh|yml|yaml|toml)$/i;
/** The words of a line of the changelog without its marks: the page sets the marks itself. */
export const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1');
