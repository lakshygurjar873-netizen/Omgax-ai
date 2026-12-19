export type TableAlignment = 'left' | 'center' | 'right';

export interface ParsedMarkdownTable {
  headers: string[];
  alignments: TableAlignment[];
  rows: string[][];
}

function splitMarkdownTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitMarkdownTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s+/g, '')));
}

export function parseTableAlignments(separatorLine: string, expectedCols: number): TableAlignment[] {
  const cells = splitMarkdownTableRow(separatorLine);
  const alignments: TableAlignment[] = [];
  for (let i = 0; i < expectedCols; i += 1) {
    const raw = (cells[i] ?? '---').replace(/\s+/g, '');
    const startsColon = raw.startsWith(':');
    const endsColon = raw.endsWith(':');
    if (startsColon && endsColon) alignments.push('center');
    else if (endsColon) alignments.push('right');
    else alignments.push('left');
  }
  return alignments;
}

export function isHorizontalRuleLine(line: string): boolean {
  const trimmed = line.trim();
  return /^([-*_])(?:\s*\1){2,}$/.test(trimmed);
}

export function parseMarkdownTableAt(
  lines: string[],
  startIndex: number
): { table: ParsedMarkdownTable; nextIndex: number } | null {
  if (startIndex + 1 >= lines.length) return null;
  const headerLine = lines[startIndex];
  const sepLine = lines[startIndex + 1];

  if (!headerLine.includes('|') || !sepLine.includes('|')) return null;
  if (!isMarkdownTableSeparator(sepLine)) return null;

  const headers = splitMarkdownTableRow(headerLine);
  const sepCells = splitMarkdownTableRow(sepLine);
  if (headers.length < 2 || sepCells.length < 2) return null;

  const colCount = headers.length;
  const alignments = parseTableAlignments(sepLine, colCount);
  const rows: string[][] = [];

  let i = startIndex + 2;
  while (i < lines.length) {
    const rowLine = lines[i];
    if (!rowLine.trim() || !rowLine.includes('|') || isMarkdownTableSeparator(rowLine)) {
      break;
    }
    const rawCells = splitMarkdownTableRow(rowLine);
    const normalizedRow = Array.from({ length: colCount }, (_, idx) => rawCells[idx] ?? '');
    rows.push(normalizedRow);
    i += 1;
  }

  return {
    table: { headers, alignments, rows },
    nextIndex: i,
  };
}
