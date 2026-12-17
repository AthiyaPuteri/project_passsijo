import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { downloadBlob, downloadFromResult, parseContentDisposition, resolveDownloadFilename, sanitizeFilename } from './download.js';
import { createHttpClient } from './httpClient.js';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A document, anchor and URL API that record what happens, without a real browser download. */
function fakeBrowser({ clickThrows, createThrows, revokeThrows } = {}) {
  const anchor = {
    href: '',
    download: '',
    rel: '',
    style: {},
    click: vi.fn(() => {
      if (clickThrows) throw clickThrows;
    }),
    remove: vi.fn(),
  };
  const doc = { createElement: vi.fn(() => anchor), body: { appendChild: vi.fn() } };
  const urlApi = {
    createObjectURL: vi.fn(() => {
      if (createThrows) throw createThrows;
      return 'blob:http://localhost/abc-123';
    }),
    revokeObjectURL: vi.fn(() => {
      if (revokeThrows) throw revokeThrows;
    }),
  };
  const timers = [];
  const setTimeoutFn = vi.fn((callback, delay) => {
    timers.push({ callback, delay });
    return timers.length;
  });
  return { anchor, doc, urlApi, setTimeoutFn, timers, options: { document: doc, urlApi, setTimeoutFn } };
}

const PDF = () => new Blob(['%PDF-1.7 fake'], { type: 'application/pdf' });

describe('sanitizeFilename', () => {
  it.each([
    ['statement.pdf', 'statement.pdf'],
    ['BIONS-SIM-statement-2026-11-run12-v1.pdf', 'BIONS-SIM-statement-2026-11-run12-v1.pdf'],
    ['laporan bulan Desember.csv', 'laporan bulan Desember.csv'],
    ['ringkasan-portofolio-é.pdf', 'ringkasan-portofolio-é.pdf'],
    ['../../etc/passwd', 'passwd'],
    ['C:\\Users\\x\\secret.txt', 'secret.txt'],
    ['/var/tmp/report.pdf', 'report.pdf'],
    ['a:b*c?.pdf', 'a_b_c_.pdf'],
    ['<script>.html', '_script_.html'],
    ['  spaced.pdf  ', 'spaced.pdf'],
    ['trailing.dots...', 'trailing.dots'],
    ['.hidden', 'hidden'],
    ['tab\there\u0000.pdf', 'tabhere.pdf'],
    ['CON.txt', '_CON.txt'],
    ['nul', '_nul'],
  ])('%j gives %j', (input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected);
  });

  it.each([undefined, null, 5, {}, '', '   ', '...', '///', '\u0000'])('%j gives null', (input) => {
    expect(sanitizeFilename(input)).toBeNull();
  });

  it('limits the length but keeps the extension', () => {
    const name = sanitizeFilename(`${'a'.repeat(400)}.pdf`);
    expect(name.length).toBeLessThanOrEqual(150);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

describe('sanitizeFilename: characters that disguise a name (review m6)', () => {
  const codePoints = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const RANGES = [
    ['U+200B zero-width space', [0x200b]],
    ['U+200E and U+200F direction marks', [0x200e, 0x200f]],
    ['U+202A–U+202E embeddings and overrides', codePoints(0x202a, 0x202e)],
    ['U+2066–U+2069 isolates', codePoints(0x2066, 0x2069)],
  ];

  it.each(RANGES.flatMap(([label, points]) => points.map((point) => [label, point])))('removes %s: U+%s', (_label, point) => {
    const character = String.fromCodePoint(point);
    expect(sanitizeFilename(`laporan${character}.pdf`)).toBe('laporan.pdf');
    expect(sanitizeFilename(`${character}laporan.pdf`)).toBe('laporan.pdf');
    expect(sanitizeFilename(`lap${character}oran.pdf`)).toBe('laporan.pdf');
  });

  it('defeats the classic right-to-left override spoof', () => {
    // "invoice<RLO>gpj.exe" is drawn as "invoiceexe.jpg" while the real extension is .exe
    expect(sanitizeFilename('invoice\u202Egpj.exe')).toBe('invoicegpj.exe');
  });

  it('removes several of them at once and the isolates in the middle of a name', () => {
    expect(sanitizeFilename('\u202Aa\u2066b\u200Bc\u2069d\u202C.txt\u200F')).toBe('abcd.txt');
  });

  it('a name made only of such characters has nothing usable left', () => {
    expect(sanitizeFilename('\u202E\u200B\u2066')).toBeNull();
    expect(sanitizeFilename('\u202E.\u200F')).toBeNull();
  });

  it.each([
    'laporan bulan Desember.pdf',
    'ringkasan-portofolio-é.pdf',
    'Pembelian saham — BBRI.csv',
    '日本語のファイル.txt',
    'файл.docx',
    'ملف.pdf',
    'résumé_final (2).pdf',
    'emoji-😀-file.png',
    'BIONS-SIM-statement-2026-11-run12-v1.pdf',
  ])('does not damage a normal UTF-8 name: %s', (name) => {
    expect(sanitizeFilename(name)).toBe(name);
  });

  describe('the zero-width non-joiner (U+200C) and joiner (U+200D) are normal text and are kept', () => {
    it('keeps U+200C in a name, in the middle and next to the extension', () => {
      expect(sanitizeFilename('a\u200Cb.txt')).toBe('a\u200Cb.txt');
      expect(sanitizeFilename('laporan\u200C.pdf')).toBe('laporan\u200C.pdf');
      expect(sanitizeFilename('می\u200Cخواهم.txt')).toBe('می\u200Cخواهم.txt');
    });

    it('keeps U+200D in a name, in the middle and next to the extension', () => {
      expect(sanitizeFilename('a\u200Db.txt')).toBe('a\u200Db.txt');
      expect(sanitizeFilename('laporan\u200D.pdf')).toBe('laporan\u200D.pdf');
      expect(sanitizeFilename('क्\u200Dष.txt')).toBe('क्\u200Dष.txt');
    });

    it('a name made only of U+200C or U+200D is kept as it is (it is not a disguise character)', () => {
      expect(sanitizeFilename('\u200C\u200D')).toBe('\u200C\u200D');
    });

    it('still removes the neighbouring characters that ARE a risk (U+200B, U+200E, U+200F) in the same name', () => {
      expect(sanitizeFilename('a\u200Bb\u200Cc\u200Dd\u200Ee\u200F.txt')).toBe('ab\u200Cc\u200Dde.txt');
    });

    it('still removes the dangerous bidi characters next to a joiner', () => {
      expect(sanitizeFilename('invoice\u202E\u200Dgpj.exe')).toBe('invoice\u200Dgpj.exe');
      expect(sanitizeFilename('\u2066a\u200Cb\u2069.txt')).toBe('a\u200Cb.txt');
    });
  });

  describe('joined emoji keep their joiners', () => {
    it.each([
      ['family of four', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}'],
      ['couple with heart', '\u{1F469}\u200D\u2764\uFE0F\u200D\u{1F468}'],
      ['rainbow flag', '\u{1F3F3}\uFE0F\u200D\u{1F308}'],
      ['woman technologist with a skin tone', '\u{1F469}\u{1F3FD}\u200D\u{1F4BB}'],
      ['person with a service dog', '\u{1F9D1}\u200D\u{1F9AE}'],
    ])('%s', (_label, emoji) => {
      expect(sanitizeFilename(`foto-${emoji}.png`)).toBe(`foto-${emoji}.png`);
      expect(sanitizeFilename(`${emoji}`)).toBe(emoji);
    });

    it('only the dangerous characters around a joined emoji are removed', () => {
      const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
      expect(sanitizeFilename(`laporan\u202E-${family}\u200B.png`)).toBe(`laporan-${family}.png`);
    });
  });

  describe('multilingual names stay whole', () => {
    it.each([
      ['Indonesian', 'Laporan keuangan bulan Desember 2026.pdf'],
      ['Indonesian with punctuation', 'Pembelian saham — BBRI (lot 5).csv'],
      ['Japanese', '日本語のファイル.txt'],
      ['Chinese', '投资组合报告.pdf'],
      ['Korean', '포트폴리오_보고서.xlsx'],
      ['Russian', 'отчёт по портфелю.docx'],
      ['Greek', 'αναφορά-χαρτοφυλακίου.pdf'],
      ['Arabic', 'تقرير المحفظة.pdf'],
      ['Hebrew', 'דוח תיק השקעות.pdf'],
      ['Persian with ZWNJ', 'گزارش می\u200Cخواهم.pdf'],
      ['Hindi with ZWJ and ZWNJ', 'क्\u200Dष\u200Cत्र.txt'],
      ['Thai', 'รายงานพอร์ต.pdf'],
      ['accents', 'résumé_final_naïve_Ångström.pdf'],
      ['mixed scripts and emoji', 'BIONS 投资 – laporan 📈 \u{1F468}\u200D\u{1F4BC}.pdf'],
    ])('%s', (_label, name) => {
      expect(sanitizeFilename(name)).toBe(name);
    });
  });

  it('keeps the joiners when the name comes from Content-Disposition (plain and filename* forms) and into downloadBlob', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(parseContentDisposition(`attachment; filename="foto-${family}.png"`)).toBe(`foto-${family}.png`);
    expect(parseContentDisposition("attachment; filename*=UTF-8''foto-%F0%9F%91%A8%E2%80%8D%F0%9F%91%A9%E2%80%8D%F0%9F%91%A7.png")).toBe(`foto-${family}.png`);
    expect(parseContentDisposition("attachment; filename*=UTF-8''%D9%85%DB%8C%E2%80%8C%D8%AE%D9%88%D8%A7%D9%87%D9%85.txt")).toBe('می\u200Cخواهم.txt');
    const browser = fakeBrowser();
    const result = downloadBlob(PDF(), { filename: `foto-${family}\u202E.png`, ...browser.options });
    expect(result.filename).toBe(`foto-${family}.png`);
    expect(browser.anchor.download).toBe(`foto-${family}.png`);
  });

  it('is applied to names that come from Content-Disposition, in both the plain and the filename* form', () => {
    expect(parseContentDisposition('attachment; filename="invoice\u202Egpj.exe"')).toBe('invoicegpj.exe');
    expect(parseContentDisposition("attachment; filename*=UTF-8''invoice%E2%80%AEgpj.exe")).toBe('invoicegpj.exe');
    expect(parseContentDisposition("attachment; filename*=UTF-8''%E2%80%AE%E2%80%8B")).toBeNull();
  });

  it('is applied to the fallback name and to the name given to downloadBlob', () => {
    expect(resolveDownloadFilename(new Headers(), 'back\u202Eup.zip')).toBe('backup.zip');
    const browser = fakeBrowser();
    const result = downloadBlob(PDF(), { filename: 'report\u202Egpj.exe', ...browser.options });
    expect(result.filename).toBe('reportgpj.exe');
    expect(browser.anchor.download).toBe('reportgpj.exe');
  });
});

describe('parseContentDisposition', () => {
  it('reads the quoted filename of the backend document download', () => {
    expect(parseContentDisposition('attachment; filename="BIONS-SIM-statement-2026-11-run12-v1.pdf"')).toBe('BIONS-SIM-statement-2026-11-run12-v1.pdf');
    expect(parseContentDisposition('attachment; filename="research-1001-v1.pdf"')).toBe('research-1001-v1.pdf');
  });

  it('reads an unquoted filename', () => {
    expect(parseContentDisposition('attachment; filename=report.csv')).toBe('report.csv');
  });

  it('reads the UTF-8 form filename* and decodes it', () => {
    expect(parseContentDisposition("attachment; filename*=UTF-8''Laporan%20Desember%20%C3%A9.pdf")).toBe('Laporan Desember é.pdf');
  });

  it('prefers filename* over filename, whatever the order', () => {
    const star = "filename*=UTF-8''baru.pdf";
    expect(parseContentDisposition(`attachment; filename="lama.pdf"; ${star}`)).toBe('baru.pdf');
    expect(parseContentDisposition(`attachment; ${star}; filename="lama.pdf"`)).toBe('baru.pdf');
  });

  it('is not case sensitive for the parameter names', () => {
    expect(parseContentDisposition('ATTACHMENT; FILENAME="a.pdf"')).toBe('a.pdf');
  });

  it('keeps a semicolon that is inside quotes, and unescapes quoted pairs', () => {
    expect(parseContentDisposition('attachment; filename="a;b.pdf"')).toBe('a;b.pdf');
    expect(parseContentDisposition('attachment; filename="say \\"hi\\".txt"')).toBe('say _hi_.txt');
  });

  it('falls back to filename when filename* is malformed or uses another charset', () => {
    expect(parseContentDisposition('attachment; filename="ok.pdf"; filename*=UTF-8\'\'%E0%A4%A')).toBe('ok.pdf');
    expect(parseContentDisposition('attachment; filename="ok.pdf"; filename*=ISO-8859-1\'\'x.pdf')).toBe('ok.pdf');
  });

  it('never returns a path or unsafe characters from the server', () => {
    expect(parseContentDisposition('attachment; filename="../../etc/passwd"')).toBe('passwd');
    expect(parseContentDisposition("attachment; filename*=UTF-8''..%2F..%2Fsecret.txt")).toBe('secret.txt');
  });

  it.each([undefined, null, '', '   ', 'attachment', 'inline', 'attachment; filename=', 'attachment; filename=""', 'attachment; size=10', 42])(
    'gives null when there is no usable name: %j',
    (value) => {
      expect(parseContentDisposition(value)).toBeNull();
    },
  );
});

describe('resolveDownloadFilename', () => {
  it('uses the server name when there is one', () => {
    const headers = new Headers({ 'Content-Disposition': 'attachment; filename="server-name.pdf"' });
    expect(resolveDownloadFilename(headers, 'fallback.pdf')).toBe('server-name.pdf');
  });

  it('uses the fallback when the header is missing or has no name', () => {
    expect(resolveDownloadFilename(new Headers(), 'fallback.pdf')).toBe('fallback.pdf');
    expect(resolveDownloadFilename(new Headers({ 'Content-Disposition': 'attachment' }), 'fallback.pdf')).toBe('fallback.pdf');
    expect(resolveDownloadFilename(null, 'fallback.pdf')).toBe('fallback.pdf');
    expect(resolveDownloadFilename(undefined, 'fallback.pdf')).toBe('fallback.pdf');
  });

  it('falls back to "download" when even the fallback is unusable', () => {
    expect(resolveDownloadFilename(new Headers(), '...')).toBe('download');
    expect(resolveDownloadFilename(new Headers())).toBe('download');
  });
});

describe('downloadBlob', () => {
  it('saves the blob: object URL, hidden link with the file name, click, link removed', () => {
    const browser = fakeBrowser();
    const blob = PDF();
    const result = downloadBlob(blob, { filename: 'statement.pdf', ...browser.options });

    expect(result).toEqual({ filename: 'statement.pdf' });
    expect(browser.urlApi.createObjectURL).toHaveBeenCalledWith(blob);
    expect(browser.doc.createElement).toHaveBeenCalledWith('a');
    expect(browser.anchor.href).toBe('blob:http://localhost/abc-123');
    expect(browser.anchor.download).toBe('statement.pdf');
    expect(browser.anchor.rel).toBe('noopener');
    expect(browser.anchor.style.display).toBe('none');
    expect(browser.doc.body.appendChild).toHaveBeenCalledWith(browser.anchor);
    expect(browser.anchor.click).toHaveBeenCalledTimes(1);
    expect(browser.anchor.remove).toHaveBeenCalledTimes(1);
  });

  it('clicks only after the link is in the document (Firefox needs that)', () => {
    const browser = fakeBrowser();
    const order = [];
    browser.doc.body.appendChild.mockImplementation(() => order.push('append'));
    browser.anchor.click.mockImplementation(() => order.push('click'));
    downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options });
    expect(order).toEqual(['append', 'click']);
  });

  it('cleans up the object URL: not at once, but exactly once after the delay', () => {
    const browser = fakeBrowser();
    downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options });

    expect(browser.urlApi.revokeObjectURL).not.toHaveBeenCalled(); // the browser needs a moment to start the download
    expect(browser.timers).toHaveLength(1);
    expect(browser.timers[0].delay).toBe(1000);

    browser.timers[0].callback();
    expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/abc-123');

    browser.timers[0].callback(); // a second call must not revoke twice
    expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('uses the delay it is given', () => {
    const browser = fakeBrowser();
    downloadBlob(PDF(), { filename: 'a.pdf', revokeDelayMs: 50, ...browser.options });
    expect(browser.timers[0].delay).toBe(50);
  });

  it('really revokes with the default timer', () => {
    vi.useFakeTimers();
    try {
      const browser = fakeBrowser();
      downloadBlob(PDF(), { filename: 'a.pdf', document: browser.doc, urlApi: browser.urlApi });
      expect(browser.urlApi.revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a failing revoke inside the timer is swallowed, not thrown into the page', () => {
    const browser = fakeBrowser({ revokeThrows: new Error('revoke failed') });
    downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options });
    expect(() => browser.timers[0].callback()).not.toThrow();
  });

  it('sanitizes the name it is given', () => {
    const browser = fakeBrowser();
    const result = downloadBlob(PDF(), { filename: '../../evil/..\\name:x.pdf', ...browser.options });
    expect(result.filename).toBe('name_x.pdf');
    expect(browser.anchor.download).toBe('name_x.pdf');
  });

  it('uses the fallback name when no usable name is given', () => {
    for (const filename of [undefined, '', '...', null]) {
      const browser = fakeBrowser();
      const result = downloadBlob(PDF(), { filename, fallbackFilename: 'laporan.pdf', ...browser.options });
      expect(result.filename).toBe('laporan.pdf');
    }
    const browser = fakeBrowser();
    expect(downloadBlob(PDF(), browser.options).filename).toBe('download');
  });

  it('refuses something that is not a Blob, before touching the browser', () => {
    const browser = fakeBrowser();
    for (const value of [undefined, null, 'text', {}, new ArrayBuffer(4)]) {
      let caught;
      try {
        downloadBlob(value, { filename: 'a.pdf', ...browser.options });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect(caught.code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect(browser.urlApi.createObjectURL).not.toHaveBeenCalled();
  });

  it('reports an environment without the needed browser features', () => {
    const browser = fakeBrowser();
    const cases = [
      { document: null },
      { document: { createElement: browser.doc.createElement } }, // no body
      { urlApi: {} },
      { urlApi: { createObjectURL: browser.urlApi.createObjectURL } }, // can not revoke: would leak
    ];
    for (const override of cases) {
      let caught;
      try {
        downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options, ...override });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect(caught.code).toBe(ERROR_CODES.DOWNLOAD_UNSUPPORTED);
    }
  });

  it('when the click fails: DOWNLOAD_FAILED with the cause, the URL is revoked at once, the link is removed, no timer is left', () => {
    const cause = new Error('click blocked');
    const browser = fakeBrowser({ clickThrows: cause });
    let caught;
    try {
      downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect(caught.code).toBe(ERROR_CODES.DOWNLOAD_FAILED);
    expect(caught.cause).toBe(cause);
    expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(browser.anchor.remove).toHaveBeenCalled();
    expect(browser.setTimeoutFn).not.toHaveBeenCalled();
  });

  it('when appending the link fails, the URL is still revoked', () => {
    const browser = fakeBrowser();
    browser.doc.body.appendChild.mockImplementation(() => {
      throw new Error('DOM error');
    });
    expect(() => downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options })).toThrow(AppError);
    expect(browser.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('when the object URL can not be created: DOWNLOAD_FAILED and nothing to revoke', () => {
    const browser = fakeBrowser({ createThrows: new Error('quota') });
    let caught;
    try {
      downloadBlob(PDF(), { filename: 'a.pdf', ...browser.options });
    } catch (error) {
      caught = error;
    }
    expect(caught.code).toBe(ERROR_CODES.DOWNLOAD_FAILED);
    expect(browser.urlApi.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('works with the real document: the temporary link does not stay in the page', () => {
    const urlApi = { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() };
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const setTimeoutFn = vi.fn();
    downloadBlob(PDF(), { filename: 'real.pdf', urlApi, setTimeoutFn });
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
  });
});

describe('downloadFromResult', () => {
  it('saves an httpClient blob result under the name the server suggested', () => {
    const browser = fakeBrowser();
    const result = {
      data: PDF(),
      headers: new Headers({ 'Content-Disposition': 'attachment; filename="BIONS-SIM-statement-2026-11-run12-v1.pdf"' }),
    };
    expect(downloadFromResult(result, 'dokumen.pdf', browser.options)).toEqual({ filename: 'BIONS-SIM-statement-2026-11-run12-v1.pdf' });
    expect(browser.anchor.download).toBe('BIONS-SIM-statement-2026-11-run12-v1.pdf');
  });

  it('uses the fallback name when the server sent none', () => {
    const browser = fakeBrowser();
    expect(downloadFromResult({ data: PDF(), headers: new Headers() }, 'dokumen.pdf', browser.options).filename).toBe('dokumen.pdf');
  });

  it('refuses a result that has no Blob (for example JSON)', () => {
    const browser = fakeBrowser();
    expect(() => downloadFromResult({ data: { a: 1 }, headers: new Headers() }, 'x.pdf', browser.options)).toThrow(AppError);
    expect(() => downloadFromResult(undefined, 'x.pdf', browser.options)).toThrow(AppError);
  });

  it('works end to end with the http client (fetch mock, blob response, Content-Disposition)', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response('%PDF-1.7 fake', {
          status: 200,
          headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="research-1001-v1.pdf"' },
        }),
    );
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock });
    const result = await client.get('/documents/7/file', { parseAs: 'blob' });
    expect(result.data).toBeInstanceOf(Blob);

    const browser = fakeBrowser();
    const saved = downloadFromResult(result, 'dokumen.pdf', browser.options);
    expect(saved.filename).toBe('research-1001-v1.pdf');
    expect(browser.urlApi.createObjectURL).toHaveBeenCalledWith(result.data);
  });

  it('a failed download request is an AppError and nothing is saved', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'DOCUMENT_NOT_READY', message: 'Not ready.', requestId: 'r' } }), { status: 409, headers: { 'Content-Type': 'application/json' } }));
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock });
    const browser = fakeBrowser();
    let caught;
    try {
      downloadFromResult(await client.get('/documents/7/file', { parseAs: 'blob' }), 'x.pdf', browser.options);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect(caught).toMatchObject({ status: 409, code: 'DOCUMENT_NOT_READY' });
    expect(browser.urlApi.createObjectURL).not.toHaveBeenCalled();
  });
});
