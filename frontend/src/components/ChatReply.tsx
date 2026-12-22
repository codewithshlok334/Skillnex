import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import '../chat-reply.css';

type Alignment = 'left' | 'center' | 'right';
export type ReplyBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; text: string; level: number }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: string[] }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'table'; headers: string[]; align: Alignment[]; rows: string[][] };

// This intentionally supports a small Markdown subset. No provider text is ever HTML.
export function safeChatHref(value: string): string | null {
  if (/[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    if (/^\/app(?:\/|[?#]|$)/.test(value)) {
      const url = new URL(value, 'https://skillnex.invalid');
      if (url.origin !== 'https://skillnex.invalid' || !/^\/app(?:\/|$)/.test(url.pathname)) return null;
      return url.pathname + url.search + url.hash;
    }
    if (!/^https?:\/\//i.test(value)) return null;
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

function inline(text: string, depth = 0): ReactNode {
  // The outer code token wins over formatting within code. Nesting is deliberately bounded.
  const tokens = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^\s)]+\))/g);
  return tokens.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{depth < 2 ? inline(part.slice(2, -2), depth + 1) : part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]\n]+)\]\(([^\s)]+)\)$/);
    if (link) {
      const href = safeChatHref(link[2]);
      if (href) return <a key={index} href={href} {...(href.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>{depth < 2 ? inline(link[1], depth + 1) : link[1]}</a>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function tableCells(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (/(?<!\\)\|$/.test(text)) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = '', code = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '|') { current += '|'; i++; continue; }
    if (text[i] === '`') code = !code;
    if (text[i] === '|' && !code) { cells.push(current.trim()); current = ''; }
    else current += text[i];
  }
  cells.push(current.trim());
  return cells;
}

const fence = (line: string) => line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
const listItem = (line: string) => line.match(/^ {0,3}([-+*]|\d{1,7}[.)])\s+(.+)$/);
function tableHeader(lines: string[], at: number) {
  if (!lines[at]?.includes('|') || !lines[at + 1]?.includes('|')) return null;
  const headers = tableCells(lines[at]), separators = tableCells(lines[at + 1]);
  if (headers.length !== separators.length || !separators.every(cell => /^:?-{3,}:?$/.test(cell))) return null;
  return { headers, align: separators.map((cell): Alignment => cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left') };
}

export function parseChatReply(content: string): ReplyBlock[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReplyBlock[] = [];
  const startsBlock = (at: number) => !!fence(lines[at]) || /^ {0,3}#{1,6}\s+/.test(lines[at]) || /^ {0,3}>/.test(lines[at]) || !!listItem(lines[at]) || !!tableHeader(lines, at);
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const opening = fence(lines[i]);
    if (opening) {
      const delimiter = opening[1], start = ++i;
      const closing = new RegExp('^ {0,3}' + delimiter[0] + '{' + delimiter.length + ',}\\s*$');
      while (i < lines.length && !closing.test(lines[i])) i++;
      // Preserve code whitespace, including the final newline before a closing fence.
      const code = lines.slice(start, i).join('\n') + (i < lines.length && i > start ? '\n' : '');
      const label = opening[2].trim();
      blocks.push({ kind: 'code', language: /^[\w+#.-]{1,24}$/.test(label) ? label : 'Code', code });
      if (i < lines.length) i++;
      continue;
    }
    const heading = lines[i].match(/^ {0,3}(#{1,6})\s+(.+)$/);
    if (heading) { blocks.push({ kind: 'heading', text: heading[2], level: heading[1].length }); i++; continue; }
    const table = tableHeader(lines, i);
    if (table) {
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const row = tableCells(lines[i]);
        if (row.length !== table.headers.length) break;
        rows.push(row); i++;
      }
      blocks.push({ kind: 'table', ...table, rows });
      continue;
    }
    if (/^ {0,3}>/.test(lines[i])) {
      const quoted: string[] = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) quoted.push(lines[i++].replace(/^ {0,3}> ?/, ''));
      blocks.push({ kind: 'quote', text: quoted.join('\n') });
      continue;
    }
    const firstItem = listItem(lines[i]);
    if (firstItem) {
      const ordered = /^\d/.test(firstItem[1]), items: string[] = [];
      const start = ordered ? Number.parseInt(firstItem[1], 10) : 1;
      while (i < lines.length) {
        const nextItem = listItem(lines[i]);
        if (nextItem && /^\d/.test(nextItem[1]) === ordered) { items.push(nextItem[2]); i++; }
        else if (items.length && /^\s{2,}\S/.test(lines[i]) && !startsBlock(i)) { items[items.length - 1] += '\n' + lines[i++].trim(); }
        else break;
      }
      blocks.push({ kind: 'list', ordered, start, items });
      continue;
    }
    const paragraph = [lines[i++]];
    while (i < lines.length && lines[i].trim() && !startsBlock(i)) paragraph.push(lines[i++]);
    blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
  }
  return blocks;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    try { await navigator.clipboard.writeText(code); setCopyState('copied'); }
    catch { setCopyState('failed'); }
    timer.current = setTimeout(() => setCopyState('idle'), 2500);
  }
  return <div className="chat-code">
    <div className="chat-code-toolbar"><span>{language}</span><button type="button" onClick={copy} aria-label="Copy code">{copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}{copyState === 'copied' ? 'Copied' : 'Copy code'}</button></div>
    <pre tabIndex={0} aria-label={`${language} code`}><code>{code}</code></pre>
    <span className="chat-copy-status" role="status">{copyState === 'copied' ? 'Code copied.' : copyState === 'failed' ? 'Copy is unavailable. Select the code to copy it manually.' : ''}</span>
  </div>;
}

export function ChatReply({ content }: { content: string }) {
  return <div className="chat-reply">{parseChatReply(content).map((block, index) => {
    if (block.kind === 'code') return <CodeBlock key={index} language={block.language} code={block.code} />;
    if (block.kind === 'heading') {
      const Heading = `h${Math.min(block.level + 2, 6)}` as 'h3' | 'h4' | 'h5' | 'h6';
      return <Heading className="chat-reply-heading" key={index}>{inline(block.text)}</Heading>;
    }
    if (block.kind === 'quote') return <blockquote key={index}>{inline(block.text)}</blockquote>;
    if (block.kind === 'list') {
      const children = block.items.map((item, itemIndex) => <li key={itemIndex}>{inline(item)}</li>);
      return block.ordered ? <ol key={index} start={block.start}>{children}</ol> : <ul key={index}>{children}</ul>;
    }
    if (block.kind === 'table') return <div className="chat-table-scroll" key={index} tabIndex={0} role="region" aria-label="Answer table"><table><thead><tr>{block.headers.map((cell, col) => <th key={col} scope="col" style={{ textAlign: block.align[col] }}>{inline(cell)}</th>)}</tr></thead><tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, col) => <td key={col} style={{ textAlign: block.align[col] }}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>;
    return <p key={index}>{inline(block.text)}</p>;
  })}</div>;
}
