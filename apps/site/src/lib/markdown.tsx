import type { ReactNode } from 'react';

/**
 * What GitHub release notes are allowed to be here: paragraphs, headings, lists, tables, bold, italics, code and links.
 * Everything is turned into elements, never into HTML, so nothing in a release can run or restyle the page.
 */
const SAFE = /\.(md|txt|json)$/i;
/**
 * Where a link in release notes may lead: a web page, or a page of this website. The server of the website only hands out its
 * own files, so notes are not allowed to point to a file of this website other than a document: that could be made to look
 * like a download. A file of a published release is linked by the list of files on the page, which reads GitHub's own answer.
 */
const safeHref = (href: string, base: string) => { try { const u = new URL(href, base || 'https://github.com/'); if (u.protocol === 'https:' || u.protocol === 'http:') return u.href; if (u.origin === location.origin && !/^\/(api|ws)(\/|$)/.test(u.pathname) && (!/\.[a-z0-9]{1,6}$/i.test(u.pathname) || SAFE.test(u.pathname))) return u.pathname + u.search + u.hash; return null; } catch { return null; } };
/** The address for a link to a file of this website that notes may not give: the downloads page, which says what exists. */
const refused = (text: string) => <a className="text-link" href="/downloads">{text}</a>;
export function inline(text: string, base: string): ReactNode[] {
  const out: ReactNode[] = [], re = /(\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\))/g; let at = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > at) out.push(text.slice(at, m.index));
    if (m[2]) out.push(<strong key={k++}>{m[2]}</strong>); else if (m[3]) out.push(<em key={k++}>{m[3]}</em>); else if (m[4]) out.push(<code key={k++}>{m[4]}</code>);
    else { const href = safeHref(m[6]!, base), web = !!href && /^https?:/.test(href); out.push(href ? <a key={k++} href={href} {...(web ? { rel: 'noopener noreferrer' } : {})}>{m[5]}</a> : refused(m[5]!)); }
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
/** Whether a text uses anything of Markdown that this small reader does not set: links, emphasis, code. */
export const hasMarks = (s: string) => /\]\(|\*\*[^*]+\*\*|`[^`]+`|(^|[^*])\*[^*\s][^*]*\*([^*]|$)/.test(s);
const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
export function Markdown({ text, base = '', skip = [] }: { text: string; base?: string; /** Headings to leave out, with everything under them. */ skip?: string[] }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n'), out: ReactNode[] = []; let i = 0, hidden = false, k = 0;
  while (i < lines.length) {
    const line = lines[i]!, t = line.trim();
    const h = /^(#{1,4})\s+(.*)$/.exec(t);
    if (h) { hidden = skip.includes(h[2]!.trim().toLowerCase()); if (!hidden) { const level = Math.min(4, h[1]!.length + 1); const Tag = (`h${level}` as 'h2' | 'h3' | 'h4'); out.push(<Tag key={k++}>{inline(h[2]!.trim(), base)}</Tag>); } i++; continue; }
    if (hidden || !t || /^(-{3,}|\*{3,})$/.test(t)) { i++; continue; }
    if (t.startsWith('|') && /^\|?\s*:?-{2,}/.test((lines[i + 1] ?? '').trim())) {
      const head = cells(t), rows: string[][] = []; i += 2; while (i < lines.length && lines[i]!.trim().startsWith('|')) rows.push(cells(lines[i++]!));
      out.push(<div key={k++} className="table-wrap" tabIndex={0}><table><thead><tr>{head.map((c, n) => <th key={n} scope="col">{inline(c, base)}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{head.map((_, c) => <td key={c}>{inline(r[c] ?? '', base)}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    if (/^[-*]\s+/.test(t)) { const items: string[] = []; while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) items.push(lines[i++]!.trim().replace(/^[-*]\s+/, '')); out.push(<ul key={k++}>{items.map((x, n) => <li key={n}>{inline(x, base)}</li>)}</ul>); continue; }
    if (/^\d+\.\s+/.test(t)) { const items: string[] = []; while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) items.push(lines[i++]!.trim().replace(/^\d+\.\s+/, '')); out.push(<ol key={k++} className="plain-list">{items.map((x, n) => <li key={n}>{inline(x, base)}</li>)}</ol>); continue; }
    const para: string[] = []; while (i < lines.length && lines[i]!.trim() && !/^(#{1,4}\s|\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i]!)) para.push(lines[i++]!.trim());
    out.push(<p key={k++}>{inline(para.join(' '), base)}</p>);
  }
  return <div className="prose">{out}</div>;
}
