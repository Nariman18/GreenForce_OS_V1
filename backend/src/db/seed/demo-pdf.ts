/** A sample document for the demo seed (CTO feedback P2-11): realistic structure, clearly marked as demo content. */
export interface DemoDocument {
  title: string;
  /** Document number / revision line, e.g. "Doc. NH7-LCA-001 · Rev. C · 2025-08-29". */
  reference: string;
  /** Who issued it (a fictitious consultancy, labelled as demo). */
  issuer: string;
  /** Project and property line. */
  subject: string;
  sections: { heading: string; lines: string[] }[];
}

const PAGE = { width: 595, height: 842, margin: 56 } as const;
const BODY_SIZE = 10.5;
const LINE_HEIGHT = 15;
const WRAP_CHARS = 92;
const DEMO_NOTICE = 'DEMO DOCUMENT - sample content for demonstration only, not a real report';

/** Characters outside WinAnsi that appear in Danish/technical text, with plain-ASCII replacements. */
const TRANSLITERATIONS: Record<string, string> = {
  ø: 'o',
  Ø: 'O',
  æ: 'ae',
  Æ: 'AE',
  å: 'aa',
  Å: 'AA',
  '₂': '2',
  '²': '2',
  '³': '3',
  '—': '-',
  '–': '-',
  '·': '-',
  '≤': '<=',
  '≥': '>=',
};

const toPdfText = (value: string) =>
  [...value]
    .map((char) => TRANSLITERATIONS[char] ?? char)
    .join('')
    .normalize('NFD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\()]/g, (char) => `\\${char}`);

/** Greedy word wrap for a fixed-width approximation of Helvetica at body size. */
function wrap(line: string, width = WRAP_CHARS): string[] {
  const words = line.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current && current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else current = current ? `${current} ${word}` : word;
  }
  return current ? [...lines, current] : [''];
}

type Op = { font: 'F1' | 'F2'; size: number; text: string; gapBefore: number; indent?: number };

/** Lays the document out into pages of text operations. */
function paginate(doc: DemoDocument): Op[][] {
  const ops: Op[] = [
    { font: 'F2', size: 17, text: doc.title, gapBefore: 0 },
    { font: 'F1', size: 9.5, text: doc.reference, gapBefore: 22 },
    { font: 'F1', size: 9.5, text: `Issued by: ${doc.issuer}`, gapBefore: 13 },
    { font: 'F1', size: 9.5, text: doc.subject, gapBefore: 13 },
  ];
  doc.sections.forEach((section, index) => {
    ops.push({ font: 'F2', size: 12, text: `${index + 1}. ${section.heading}`, gapBefore: 28 });
    section.lines.forEach((line, lineIndex) => {
      const bullet = line.startsWith('- ');
      wrap(bullet ? line.slice(2) : line, bullet ? WRAP_CHARS - 4 : WRAP_CHARS).forEach((part, partIndex) => {
        ops.push({
          font: 'F1',
          size: BODY_SIZE,
          text: bullet && partIndex === 0 ? `-  ${part}` : part,
          gapBefore:
            partIndex === 0 && lineIndex === 0 ? 18 : partIndex === 0 ? LINE_HEIGHT + 3 : LINE_HEIGHT,
          indent: bullet ? (partIndex === 0 ? 8 : 20) : 0,
        });
      });
    });
  });

  const usable = PAGE.height - 2 * PAGE.margin - 60;
  const pages: Op[][] = [[]];
  let used = 0;
  for (const op of ops) {
    if (used + op.gapBefore > usable && pages.at(-1)!.length) {
      pages.push([]);
      used = 0;
      op.gapBefore = 0;
    }
    pages.at(-1)!.push(op);
    used += op.gapBefore;
  }
  return pages;
}

function pageStream(ops: Op[], doc: DemoDocument, pageNo: number, pageCount: number): string {
  const { width, height, margin } = PAGE;
  const top = height - margin - 24;
  const text = ops
    .map((op) => {
      const indent = op.indent ? `${op.indent} 0 Td ` : '';
      const outdent = op.indent ? ` ${-op.indent} 0 Td` : '';
      return `0 ${-op.gapBefore} Td /${op.font} ${op.size} Tf ${indent}(${toPdfText(op.text)}) Tj${outdent}`;
    })
    .join('\n');
  return [
    // Header band and footer rule.
    '0.13 0.38 0.27 rg',
    `${margin} ${height - margin + 4} ${width - 2 * margin} 3 re f`,
    '0.6 0.6 0.6 RG 0.5 w',
    `${margin} ${margin + 18} m ${width - margin} ${margin + 18} l S`,
    '0 0 0 rg',
    'BT',
    `/F1 8 Tf ${margin} ${height - margin + 12} Td (${toPdfText(doc.reference)}) Tj`,
    'ET',
    'BT',
    `${margin} ${top} Td`,
    text,
    'ET',
    '0.75 0.1 0.1 rg',
    'BT',
    `/F2 8 Tf ${margin} ${margin + 4} Td (${toPdfText(DEMO_NOTICE)}) Tj`,
    'ET',
    '0 0 0 rg',
    'BT',
    `/F1 8 Tf ${width - margin - 60} ${margin + 4} Td (Page ${pageNo} of ${pageCount}) Tj`,
    'ET',
  ].join('\n');
}

/** Builds a valid multi-page PDF 1.4 (Helvetica, WinAnsi) from a structured demo document. */
export function demoPdf(doc: DemoDocument): Buffer {
  const pages = paginate(doc);
  const fontRegular = 3;
  const fontBold = 4;
  const firstPage = 5;
  const pageIds = pages.map((_, index) => firstPage + index * 2);

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((ops, index) => {
    const stream = pageStream(ops, doc, index + 1, pages.length);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Contents ${pageIds[index]! + 1} 0 R ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> >>`,
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );
  });
  const title = toPdfText(doc.title);
  objects.push(
    `<< /Title (${title}) /Producer (GreenForce OS demo seed) /Subject (${toPdfText(DEMO_NOTICE)}) >>`,
  );
  const infoId = objects.length;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
