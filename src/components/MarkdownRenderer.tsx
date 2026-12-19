import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { isHorizontalRuleLine, parseMarkdownTableAt } from '../utils/markdownParser';

interface MarkdownRendererProps {
  content: string;
}

function normalizeInlineLatex(text: string): string {
  return text.replace(/\$\$([^$]+)\$\$|\$([^$]+)\$/g, (_full, blockExpr?: string, inlineExpr?: string) => {
    const expr = (blockExpr ?? inlineExpr ?? '').trim();
    return expr
      .replace(/\\times/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\cdot/g, '·')
      .replace(/\\%/g, '%')
      .replace(/\\mathbf\{([^}]+)\}/g, '**$1**')
      .replace(/\\textbf\{([^}]+)\}/g, '**$1**')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/\\approx/g, '≈')
      .replace(/\\le/g, '≤')
      .replace(/\\ge/g, '≥');
  });
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s)]+$/i.test(url.trim());
}

function renderInline(rawText: string): React.ReactNode[] {
  const text = normalizeInlineLatex(rawText);
  const tokens: React.ReactNode[] = [];
  const regex = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        tokens.push(
          <a
            key={`link-${keyIdx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-emerald-300 underline decoration-emerald-400/40 underline-offset-2 hover:text-emerald-200 transition-colors"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    } else if (/^https?:\/\//.test(token) && isSafeHttpUrl(token)) {
      tokens.push(
        <a
          key={`url-${keyIdx++}`}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-emerald-300 underline decoration-emerald-400/40 underline-offset-2 hover:text-emerald-200 transition-colors"
        >
          {token}
        </a>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`code-${keyIdx++}`}
          className="rounded-md border border-white/[0.1] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[13px] text-emerald-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`bold-${keyIdx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`em-${keyIdx++}`} className="italic text-white/80">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#060D0A]/80 backdrop-blur-md text-white">
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.04] px-3.5 py-1.5 text-xs text-white/65">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs text-white/80 hover:bg-white/[0.08] hover:text-white transition-colors"
          aria-label="Copy code block"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-emerald-50/90">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const lang = line.trimStart().slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(<CodeBlock key={`cb-${blocks.length}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Markdown table
    const parsedTable = parseMarkdownTableAt(lines, i);
    if (parsedTable) {
      const { table, nextIndex } = parsedTable;
      blocks.push(
        <div
          key={`tbl-${blocks.length}`}
          className="my-3.5 overflow-x-auto rounded-2xl border border-white/[0.1] bg-[#060D0A]/75 backdrop-blur-md"
        >
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-white/[0.1] bg-white/[0.04]">
                {table.headers.map((header, idx) => {
                  const align = table.alignments[idx] ?? 'left';
                  const alignCls =
                    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
                  return (
                    <th
                      key={idx}
                      className={`px-3.5 py-2.5 text-xs font-semibold tracking-wide text-white whitespace-nowrap ${alignCls}`}
                    >
                      {renderInline(header)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] text-white/85">
              {table.rows.map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-white/[0.03] transition-colors">
                  {row.map((cell, cellIdx) => {
                    const align = table.alignments[cellIdx] ?? 'left';
                    const alignCls =
                      align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
                    const isNumeric = /^[-+]?[₹$€£]?\s*[\d,]+(?:\.\d+)?%?$/.test(cell.trim());
                    return (
                      <td
                        key={cellIdx}
                        className={`px-3.5 py-2.5 leading-snug ${alignCls} ${
                          isNumeric ? 'font-mono text-[13px] tabular-nums text-emerald-100' : ''
                        }`}
                      >
                        {renderInline(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = nextIndex;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRuleLine(line)) {
      blocks.push(<hr key={`hr-${blocks.length}`} className="my-4 border-t border-white/[0.1]" />);
      i += 1;
      continue;
    }

    // Blockquotes (hairline card, no thick accent bar)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${blocks.length}`}
          className="my-3 rounded-2xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-[14px] leading-relaxed text-white/80"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line.trim());
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2
            key={`h-${blocks.length}`}
            className="mt-5 mb-2 font-display text-[19px] font-semibold tracking-tight text-[#F4F4F5]"
          >
            {renderInline(text)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={`h-${blocks.length}`}
            className="mt-4 mb-1.5 font-display text-[16px] font-semibold tracking-tight text-[#F4F4F5]"
          >
            {renderInline(text)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`h-${blocks.length}`}
            className="mt-3.5 mb-1 font-display text-[14.5px] font-semibold tracking-tight text-[#F4F4F5]"
          >
            {renderInline(text)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Bullet lists
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="my-2.5 list-disc space-y-1.5 pl-5 text-[15px] leading-[1.7] text-[#E4E4E7]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered lists
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${blocks.length}`} className="my-2.5 list-decimal space-y-1.5 pl-5 text-[15px] leading-[1.7] text-[#E4E4E7]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trimStart().startsWith('```') &&
      !isHorizontalRuleLine(lines[i]) &&
      !parseMarkdownTableAt(lines, i) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${blocks.length}`} className="my-2 text-[15px] leading-[1.7] text-[#E4E4E7]">
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-1 [overflow-wrap:anywhere]">{blocks}</div>;
}
