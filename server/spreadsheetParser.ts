import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { SaasError } from './saasEngine.ts';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 Mo
const MAX_UNCOMPRESSED_ZIP_BYTES = 15 * 1024 * 1024; // Protection anti-ZIP bomb (15 Mo)
const MAX_SINGLE_ENTRY_BYTES = 8 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_COLS = 80;

export interface ParsedSpreadsheet {
  format: 'xlsx' | 'csv';
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, string> }>;
  formulaNeutralizedCount: number;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const PURE_SIGNED_NUMBER_RE = /^[+-]?\d+(?:[.,]\d+)?$/;

export function sanitizeCellForImport(raw: string): { value: string; formulaNeutralized: boolean } {
  const trimmed = raw.replace(/\u0000/g, '').trim();
  if (!trimmed) return { value: '', formulaNeutralized: false };

  if (FORMULA_PREFIX_RE.test(trimmed) && !PURE_SIGNED_NUMBER_RE.test(trimmed)) {
    const stripped = trimmed.replace(/^[=+\-@\t\r]+/, '').trim();
    return { value: stripped, formulaNeutralized: true };
  }
  return { value: trimmed, formulaNeutralized: false };
}

export function escapeCellForSpreadsheetExport(raw: unknown): string {
  const str = String(raw ?? '');
  if (!str) return '';
  if (FORMULA_PREFIX_RE.test(str) && !PURE_SIGNED_NUMBER_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function encodeXmlEntities(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function assertSafeXml(xml: string, entryName: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new SaasError(
      400,
      'UNSAFE_SPREADSHEET_XML',
      `Fichier rejeté : contenu XML potentiellement malveillant détecté (${entryName}).`
    );
  }
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    }
  }
  return idx - 1;
}

function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function excelSerialToIsoDate(serial: number): string {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return String(serial);
  // Excel 1900 epoch (with 1900 leap-year bug offset 25569)
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return String(serial);
  return d.toISOString().slice(0, 10);
}

function parseXmlAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2]);
  }
  return attrs;
}

function parseSharedStrings(xml: string): string[] {
  assertSafeXml(xml, 'sharedStrings.xml');
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const body = siMatch[1];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    let combined = '';
    while ((tMatch = tRegex.exec(body)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  assertSafeXml(stylesXml, 'styles.xml');
  const customDateNumFmtIds = new Set<number>();
  const numFmtRegex = /<numFmt\b([^>]*)\/?>/g;
  let nfMatch: RegExpExecArray | null;
  while ((nfMatch = numFmtRegex.exec(stylesXml)) !== null) {
    const attrs = parseXmlAttributes(nfMatch[1]);
    const id = Number(attrs.numFmtId);
    const code = (attrs.formatCode || '').toLowerCase();
    if (Number.isFinite(id) && /[dy]/.test(code) && !/red|color|0\.00/.test(code)) {
      customDateNumFmtIds.add(id);
    }
  }

  const builtinDateIds = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  const dateXfIndices = new Set<number>();
  const cellXfsMatch = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (cellXfsMatch) {
    const xfRegex = /<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/g;
    let idx = 0;
    let xfMatch: RegExpExecArray | null;
    while ((xfMatch = xfRegex.exec(cellXfsMatch[1])) !== null) {
      const attrs = parseXmlAttributes(xfMatch[1]);
      const numFmtId = Number(attrs.numFmtId);
      if (builtinDateIds.has(numFmtId) || customDateNumFmtIds.has(numFmtId)) {
        dateXfIndices.add(idx);
      }
      idx++;
    }
  }
  return dateXfIndices;
}

function resolveFirstWorksheetPath(files: Record<string, Uint8Array>): string {
  const wbBytes = files['xl/workbook.xml'];
  const relsBytes = files['xl/_rels/workbook.xml.rels'];
  if (wbBytes && relsBytes) {
    const wbXml = strFromU8(wbBytes);
    const relsXml = strFromU8(relsBytes);
    assertSafeXml(wbXml, 'workbook.xml');
    assertSafeXml(relsXml, 'workbook.xml.rels');

    const sheetMatch = /<sheet\b([^>]*)\/?>/.exec(wbXml);
    if (sheetMatch) {
      const sheetAttrs = parseXmlAttributes(sheetMatch[1]);
      const rId = sheetAttrs['r:id'] || sheetAttrs.id;
      if (rId) {
        const relRegex = /<Relationship\b([^>]*)\/?>/g;
        let relMatch: RegExpExecArray | null;
        while ((relMatch = relRegex.exec(relsXml)) !== null) {
          const relAttrs = parseXmlAttributes(relMatch[1]);
          if (relAttrs.Id === rId && relAttrs.Target) {
            const cleanTarget = relAttrs.Target.replace(/^\/+/, '');
            const candidate = cleanTarget.startsWith('xl/') ? cleanTarget : `xl/${cleanTarget}`;
            if (files[candidate]) return candidate;
          }
        }
      }
    }
  }

  const fallback = Object.keys(files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort()[0];
  if (!fallback) {
    throw new SaasError(400, 'INVALID_XLSX', 'Aucune feuille Excel valide trouvée dans le classeur.');
  }
  return fallback;
}

function parseXlsxBuffer(buffer: Buffer): { matrix: string[][]; formulaNeutralizedCount: number } {
  // Magic bytes PK\x03\x04
  if (
    buffer.length < 30 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new SaasError(
      400,
      'INVALID_FILE_SIGNATURE',
      'Le fichier ne correspond pas à un classeur Excel (.xlsx) valide.'
    );
  }

  let totalUncompressed = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer), {
      filter: (file) => {
        if (file.originalSize > MAX_SINGLE_ENTRY_BYTES) {
          throw new SaasError(400, 'ZIP_BOMB_DETECTED', 'Fichier Excel trop volumineux après décompression.');
        }
        totalUncompressed += file.originalSize;
        if (totalUncompressed > MAX_UNCOMPRESSED_ZIP_BYTES) {
          throw new SaasError(400, 'ZIP_BOMB_DETECTED', 'Taille décompressée du fichier Excel non autorisée.');
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof SaasError) throw err;
    throw new SaasError(400, 'INVALID_XLSX', 'Impossible de lire l’archive Excel (.xlsx).');
  }

  if (!files['[Content_Types].xml'] || !files['xl/workbook.xml']) {
    throw new SaasError(400, 'INVALID_XLSX', 'Structure interne Excel (.xlsx) invalide.');
  }

  const sharedStrings = files['xl/sharedStrings.xml']
    ? parseSharedStrings(strFromU8(files['xl/sharedStrings.xml']))
    : [];
  const dateStyleIndices = files['xl/styles.xml']
    ? parseDateStyleIndices(strFromU8(files['xl/styles.xml']))
    : new Set<number>();

  const sheetPath = resolveFirstWorksheetPath(files);
  const sheetXml = strFromU8(files[sheetPath]);
  assertSafeXml(sheetXml, sheetPath);

  const matrix: string[][] = [];
  let formulaNeutralizedCount = 0;

  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    if (matrix.length > MAX_IMPORT_ROWS + 5) {
      throw new SaasError(
        400,
        'TOO_MANY_ROWS',
        `Le fichier dépasse la limite de ${MAX_IMPORT_ROWS} lignes par importation.`
      );
    }

    const rowBody = rowMatch[1];
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    let fallbackColIdx = 0;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = parseXmlAttributes(cellMatch[1]);
      const body = cellMatch[2] || '';
      const refMatch = /^([A-Z]+)\d+$/i.exec(attrs.r || '');
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1].toUpperCase()) : fallbackColIdx;
      fallbackColIdx = colIdx + 1;

      if (colIdx < 0 || colIdx >= MAX_IMPORT_COLS) continue;

      let rawVal = '';
      const cellType = attrs.t || 'n';

      if (cellType === 'inlineStr') {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(body)) !== null) {
          rawVal += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const vText = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const sIdx = Number(vText);
          rawVal = Number.isInteger(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
        } else if (cellType === 'b') {
          rawVal = vText === '1' ? 'oui' : 'non';
        } else if (cellType === 'str' || cellType === 'e') {
          rawVal = vText;
        } else {
          const styleIdx = attrs.s !== undefined ? Number(attrs.s) : -1;
          const numVal = Number(vText);
          if (vText !== '' && Number.isFinite(numVal) && dateStyleIndices.has(styleIdx)) {
            rawVal = excelSerialToIsoDate(numVal);
          } else {
            rawVal = vText;
          }
        }
      }

      const sanitized = sanitizeCellForImport(rawVal);
      if (sanitized.formulaNeutralized) formulaNeutralizedCount++;
      rowCells[colIdx] = sanitized.value;
    }

    if (rowCells.some((c) => c !== undefined && c !== '')) {
      matrix.push(rowCells.map((c) => c || ''));
    }
  }

  return { matrix, formulaNeutralizedCount };
}

function detectCsvDelimiter(sample: string): string {
  const firstLine = sample.split(/\r?\n/)[0] || '';
  const candidates = [';', ',', '\t'];
  let best = ';';
  let bestCount = -1;
  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === delim) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

function parseCsvBuffer(buffer: Buffer): { matrix: string[][]; formulaNeutralizedCount: number } {
  if (buffer.includes(0x00)) {
    throw new SaasError(400, 'INVALID_CSV', 'Le fichier CSV contient des octets binaires non autorisés.');
  }
  // Bloquer signatures binaires connues déguisées en .csv
  if (
    (buffer[0] === 0x50 && buffer[1] === 0x4b) || // ZIP
    (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) || // %PDF
    (buffer[0] === 0x4d && buffer[1] === 0x5a) // MZ exe
  ) {
    throw new SaasError(400, 'INVALID_FILE_SIGNATURE', 'Le contenu du fichier ne correspond pas à un CSV texte.');
  }

  let text = buffer.toString('utf8');
  if (text.includes('\ufffd')) {
    text = buffer.toString('latin1');
  }
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const delimiter = detectCsvDelimiter(text);
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let formulaNeutralizedCount = 0;

  const pushCell = () => {
    if (row.length < MAX_IMPORT_COLS) {
      const sanitized = sanitizeCellForImport(cell);
      if (sanitized.formulaNeutralized) formulaNeutralizedCount++;
      row.push(sanitized.value);
    }
    cell = '';
  };

  const pushRow = () => {
    pushCell();
    if (row.some((c) => c !== '')) {
      matrix.push(row);
    }
    row = [];
    if (matrix.length > MAX_IMPORT_ROWS + 5) {
      throw new SaasError(
        400,
        'TOO_MANY_ROWS',
        `Le fichier dépasse la limite de ${MAX_IMPORT_ROWS} lignes par importation.`
      );
    }
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      pushCell();
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      pushRow();
    } else if (ch === '\n') {
      pushRow();
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    pushRow();
  }

  return { matrix, formulaNeutralizedCount };
}

export function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string
): ParsedSpreadsheet {
  if (!buffer || buffer.length === 0) {
    throw new SaasError(400, 'EMPTY_FILE', 'Le fichier importé est vide.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new SaasError(
      400,
      'FILE_TOO_LARGE',
      'La taille du fichier dépasse la limite autorisée de 5 Mo.'
    );
  }

  const ext = fileName.trim().toLowerCase().split('.').pop() || '';
  if (ext !== 'xlsx' && ext !== 'csv') {
    throw new SaasError(
      400,
      'UNSUPPORTED_FORMAT',
      'Format non supporté. Seuls les fichiers Excel (.xlsx) et CSV (.csv) sont acceptés.'
    );
  }

  const { matrix, formulaNeutralizedCount } =
    ext === 'xlsx' ? parseXlsxBuffer(buffer) : parseCsvBuffer(buffer);

  if (matrix.length === 0) {
    throw new SaasError(400, 'EMPTY_FILE', 'Le fichier ne contient aucune ligne exploitable.');
  }

  const rawHeaders = matrix[0];
  const maxWidth = Math.min(
    MAX_IMPORT_COLS,
    Math.max(rawHeaders.length, ...matrix.slice(1, 25).map((r) => r.length))
  );
  const seenHeaders = new Set<string>();
  const headers: string[] = [];
  for (let c = 0; c < maxWidth; c++) {
    let h = (rawHeaders[c] || '').trim();
    if (!h) {
      // Ignorer colonnes entièrement vides au bout
      const hasAnyValue = matrix.slice(1).some((r) => Boolean((r[c] || '').trim()));
      if (!hasAnyValue) continue;
      h = `Colonne_${c + 1}`;
    }
    let uniqueH = h;
    let suffix = 2;
    while (seenHeaders.has(uniqueH.toLowerCase())) {
      uniqueH = `${h}_${suffix++}`;
    }
    seenHeaders.add(uniqueH.toLowerCase());
    headers.push(uniqueH);
  }

  if (headers.length === 0) {
    throw new SaasError(400, 'MISSING_HEADERS', 'Aucune colonne d’en-tête détectée sur la première ligne.');
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length === 0) {
    throw new SaasError(
      400,
      'NO_DATA_ROWS',
      'Le fichier contient uniquement la ligne d’en-têtes sans aucune donnée.'
    );
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new SaasError(
      400,
      'TOO_MANY_ROWS',
      `Le fichier contient ${dataRows.length} lignes (maximum autorisé : ${MAX_IMPORT_ROWS}).`
    );
  }

  const rows: ParsedSpreadsheet['rows'] = [];
  for (let i = 0; i < dataRows.length; i++) {
    const rawRow = dataRows[i];
    const values: Record<string, string> = {};
    let nonEmpty = false;
    for (let c = 0; c < headers.length; c++) {
      const val = (rawRow[c] || '').trim();
      values[headers[c]] = val;
      if (val !== '') nonEmpty = true;
    }
    if (nonEmpty) {
      rows.push({
        rowNumber: i + 2, // 1-indexed spreadsheet line (row 1 = headers)
        values,
      });
    }
  }

  if (rows.length === 0) {
    throw new SaasError(400, 'NO_DATA_ROWS', 'Toutes les lignes de données sont vides.');
  }

  return {
    format: ext,
    headers,
    rows,
    formulaNeutralizedCount,
  };
}

export function buildCsvBuffer(headers: string[], rows: Array<Array<string | number | null | undefined>>): Buffer {
  const escapeCsvField = (v: unknown) => {
    const safe = escapeCellForSpreadsheetExport(v);
    if (/[;"\r\n,]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };
  const lines = [headers.map(escapeCsvField).join(';')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvField).join(';'));
  }
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

export interface WorkbookSheetInput {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
}

function buildWorksheetXml(sheet: WorkbookSheetInput): string {
  const allRows = [sheet.headers, ...sheet.rows];
  const rowXmls = allRows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellXmls = cells
        .map((cell, cIdx) => {
          const ref = `${indexToColumnLetters(cIdx)}${rowNum}`;
          const safe = escapeCellForSpreadsheetExport(cell);
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${encodeXmlEntities(safe)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellXmls}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXmls}</sheetData>
</worksheet>`;
}

export function buildXlsxBuffer(sheets: WorkbookSheetInput[]): Buffer {
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name: s.name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || `Feuille${idx + 1}`,
  }));

  const files: Record<string, Uint8Array> = {};

  const overrideContentTypes = safeSheets
    .map(
      (_s, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.workbook+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${overrideContentTypes}
</Types>`);

  files['_rels/.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);

  const sheetDefs = safeSheets
    .map(
      (s, i) =>
        `<sheet name="${encodeXmlEntities(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetDefs}</sheets>
</workbook>`);

  const wbRels = safeSheets
    .map(
      (_s, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRels}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);

  files['xl/styles.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`);

  safeSheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(buildWorksheetXml(s));
  });

  return Buffer.from(zipSync(files, { level: 6 }));
}
