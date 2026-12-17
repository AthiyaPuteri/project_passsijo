import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell, csvInteger, csvMoney, defuseFormula } from './csv.js';

describe('csvCell quoting', () => {
  it('leaves simple text unquoted', () => {
    expect(csvCell('BBRI')).toBe('BBRI');
  });

  it('quotes commas, quotes and line breaks and doubles embedded quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell('line1\r\nline2')).toBe('"line1\r\nline2"');
  });

  it('keeps Indonesian text intact', () => {
    expect(csvCell('Pembelian saham — Bank Rakyat, Indonesia')).toBe('"Pembelian saham — Bank Rakyat, Indonesia"');
  });

  it('writes null/undefined as empty, never zero', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });
});

describe('formula defence for untrusted text', () => {
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '  =1+1', '\t=1+1', '\n=1+1', '\u0000=1', '\tabc', '\rabc'])(
    'prefixes %j',
    (text) => {
      expect(defuseFormula(text)).toBe(`'${text}`);
    },
  );

  it.each(['abc', '', '1=1', 'a-b', ' hello', 'Rp 5'])('leaves %j unchanged', (text) => {
    expect(defuseFormula(text)).toBe(text);
  });

  it('treats a plain string that looks numeric as untrusted text', () => {
    expect(csvCell('-12.50')).toBe("'-12.50");
  });

  it('defuses before quoting', () => {
    expect(csvCell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
  });
});

describe('numeric cells stay numeric', () => {
  it('writes validated money as-is, including negative P&L', () => {
    expect(csvCell(csvMoney('-12.50'))).toBe('-12.50');
    expect(csvCell(csvMoney('0.00'))).toBe('0.00');
    expect(csvCell(csvMoney('1000000.00'))).toBe('1000000.00');
  });

  it('rejects non-canonical money', () => {
    expect(() => csvMoney('=1+1')).toThrow('INVALID_MONEY');
    expect(() => csvMoney(null)).toThrow('INVALID_MONEY');
    expect(() => csvMoney('12.5')).toThrow('INVALID_MONEY');
  });

  it('re-validates hand-built numeric cells', () => {
    expect(() => csvCell({ type: 'money', value: '=1+1' })).toThrow('INVALID_MONEY');
    expect(() => csvCell({ type: 'integer', value: '=1' })).toThrow('INVALID_INTEGER');
    expect(() => csvCell({ type: 'other', value: 'x' })).toThrow('INVALID_CSV_CELL');
  });

  it('writes safe integers and bigints', () => {
    expect(csvCell(csvInteger(-5))).toBe('-5');
    expect(csvCell(csvInteger(10n))).toBe('10');
    expect(() => csvInteger(1.5)).toThrow('INVALID_INTEGER');
    expect(() => csvInteger(Number.MAX_SAFE_INTEGER + 1)).toThrow('INVALID_INTEGER');
  });
});

describe('buildCsv', () => {
  const rows = [
    ['Tanggal', 'Keterangan', 'Jumlah'],
    ['2026-12-14', 'Beli, BBRI', csvMoney('-5000.00')],
    ['2026-12-15', '=cmd|calc', null],
  ];

  it('joins rows with CRLF', () => {
    expect(buildCsv(rows)).toBe(
      'Tanggal,Keterangan,Jumlah\r\n2026-12-14,"Beli, BBRI",-5000.00\r\n2026-12-15,\'=cmd|calc,',
    );
  });

  it('can prepend a UTF-8 BOM', () => {
    expect(buildCsv([['a']], { bom: true })).toBe('\uFEFFa');
    expect(buildCsv([['a']])).toBe('a');
  });

  it('handles an empty table', () => {
    expect(buildCsv([])).toBe('');
  });
});
