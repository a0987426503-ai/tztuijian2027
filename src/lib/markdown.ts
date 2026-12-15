export interface TocItem {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface RenderedMarkdown {
  html: string;
  toc: TocItem[];
  plainText: string;
  charCount: number;
  readingMinutes: number;
}

function stripHeadingMarkdownForToc(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderInline(rawText: string): string {
  const codeTokens: string[] = [];
  const withCodePlaceholders = rawText.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000CODE_${idx}\uE001`;
  });

  let html = escapeHtml(withCodePlaceholders);

  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => {
    const safeUrl = url.trim();
    if (/^https?:\/\//i.test(safeUrl)) {
      return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
    if (safeUrl.startsWith('/') || safeUrl.startsWith('#')) {
      return `<a href="${safeUrl}">${label}</a>`;
    }
    return label;
  });

  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  html = html.replace(/\uE000CODE_(\d+)\uE001/g, (_, idxStr: string) => {
    return codeTokens[Number(idxStr)] ?? '';
  });

  return html;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed) || /^\|(\s*:?-{3,}:?\s*\|)+$/.test(trimmed);
}

export function splitJsonFrontmatter(raw: string): { meta: unknown; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n').trimStart();
  const match = normalized.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error('Markdown file must start with ---json ... --- frontmatter block');
  }
  return {
    meta: JSON.parse(match[1]),
    body: match[2].trim()
  };
}

export function stripMarkdownToPlainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\|.*\|$/gm, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*(\[![A-Z]+\]\s*)?/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderMarkdown(md: string): RenderedMarkdown {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const toc: TocItem[] = [];
  let secCounter = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().replace(/[^a-zA-Z0-9_-]/g, '');
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) i++;
      const cls = lang ? ` class="language-${lang}"` : '';
      out.push(`<pre class="tj-code-block"><code${cls}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      out.push('<hr class="tj-prose-hr" />');
      i++;
      continue;
    }

    // Headings ## and ###
    const h2Match = trimmed.match(/^##\s+(.+)$/);
    if (h2Match) {
      secCounter++;
      const id = `sec-${secCounter}`;
      const text = h2Match[1].trim();
      toc.push({ id, level: 2, text: stripHeadingMarkdownForToc(text) });
      out.push(`<h2 id="${id}">${renderInline(text)}</h2>`);
      i++;
      continue;
    }

    const h3Match = trimmed.match(/^###\s+(.+)$/);
    if (h3Match) {
      secCounter++;
      const id = `sec-${secCounter}`;
      const text = h3Match[1].trim();
      toc.push({ id, level: 3, text: stripHeadingMarkdownForToc(text) });
      out.push(`<h3 id="${id}">${renderInline(text)}</h3>`);
      i++;
      continue;
    }

    // GFM Table
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thHtml = headers.map((h) => `<th>${renderInline(h)}</th>`).join('');
      const trHtml = rows
        .map((r) => `<tr>${headers.map((_, cIdx) => `<td>${renderInline(r[cIdx] ?? '')}</td>`).join('')}</tr>`)
        .join('');
      out.push(
        `<div class="tj-table-wrap"><table class="tj-table"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></div>`
      );
      continue;
    }

    // Blockquote / Callout
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const firstLine = qLines[0] ?? '';
      const isWarning = /^\[!(WARNING|CAUTION)\]/i.test(firstLine);
      const cleaned = qLines
        .map((l, idx) => (idx === 0 ? l.replace(/^\[![A-Z]+\]\s*/i, '') : l))
        .filter(Boolean);
      const boxClass = isWarning ? 'tj-warning-box' : 'tj-disclosure-box';
      out.push(`<div class="${boxClass}">${cleaned.map((l) => `<p>${renderInline(l)}</p>`).join('')}</div>`);
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      out.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      out.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    // Paragraph (consume consecutive non-block lines)
    const pLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^---+$/.test(cur) ||
        /^#{2,3}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(cur);
      i++;
    }
    if (pLines.length > 0) {
      out.push(`<p>${renderInline(pLines.join(' '))}</p>`);
    } else {
      i++;
    }
  }

  const plainText = stripMarkdownToPlainText(md);
  const charCount = plainText.replace(/\s+/g, '').length;
  const readingMinutes = Math.max(2, Math.ceil(charCount / 420));

  return {
    html: out.join('\n'),
    toc,
    plainText,
    charCount,
    readingMinutes
  };
}
