// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Batch 13a/13b: the architecture of the order ticket, as the repository organises it (Atomic Design: shared atoms and molecules in src/components; a feature keeps its own molecules and organisms as files of
 * its folder). The ticket is a card of Detail saham, so it has no template or page of its own: the page (StockDetailPage) and its grid are the existing ones. The tests check the DIRECTION of dependencies
 * and what a layer may not do, not folder names.
 */
const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const read = (p) => readFileSync(join(root, p), 'utf8');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const importsOf = (p) => [...strip(read(p)).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
const name = (p) => p.split('/').pop();
const all = walk(src).filter((p) => /\.jsx?$/.test(p)).map(rel);
const app = all.filter((p) => !/\.test\./.test(p) && !p.startsWith('src/test/'));
const folder = app.filter((p) => p.startsWith('src/features/ticket/'));

const MOLECULES = ['SideSelector.jsx', 'StepperField.jsx', 'TicketRow.jsx', 'ReviewSummary.jsx'];
const ORGANISMS = ['OrderTicket.jsx', 'OrderReviewDialog.jsx'];
const RESULT = ['SubmissionResultPanel.jsx']; // Batch 14c: the result panel (organism). It MAY say received/uncertain: it is not the ticket or the review, and it is reachable from the development preview only (submission.architecture.test.js)
const PREVIEW = ['OrderReviewPreview.jsx', 'reviewFixture.js', 'SubmissionResultPreview.jsx', 'resultFixture.js']; // Batch 13c: the development preview of the review dialog (illustrative data)
const LOGIC = ['ticketModel.js', 'reviewModel.js', 'useOrderTicket.js']; // Batch 13b: the pure rules, and the hook that reads and holds the form
const SUBMISSION = ['submissionModel.js', 'submissionController.js', 'submissionContext.js']; // Batch 14b: the pure model and the controller of ONE submission attempt (not imported by any application code: submission.architecture.test.js)
const PRESENTATION = [...MOLECULES, ...ORGANISMS];
/** Batch 14b: the ONLY service allowed to name a write to /orders. Nothing in the application imports it. */
const SUBMISSION_SERVICE = 'src/services/orderSubmissionApi.js';
const localImports = (file) => importsOf(file).filter((i) => i.startsWith('./')).map((i) => i.replace(/^\.\//, ''));

describe('Batch 13b: the files of the ticket', () => {
  it('has exactly its molecules, its organism, the review dialog, its pure rules, its hook and the development preview of the review; nothing else (no service of its own)', () => {
    expect(folder.map(name).sort()).toEqual([...PRESENTATION, ...RESULT, ...LOGIC, ...SUBMISSION, ...PREVIEW].sort());
  });

  it('the old inert placeholder of Detail saham is gone, and the page draws the ticket (or the preview, through the route) in its place', () => {
    expect(app.map(name)).not.toContain('OrderPanelDeferred.jsx');
    expect(importsOf('src/features/market/StockDetailPage.jsx')).toContain('../ticket/OrderTicket.jsx');
    expect(read('src/features/market/StockDetailPage.jsx')).toMatch(/renderTicket \? renderTicket\(\{ symbol: stock\.symbol, lotSize: stock\.lotSize \}\) : <OrderTicket symbol=\{stock\.symbol\} lotSize=\{stock\.lotSize\} ticket=\{ticket\} \/>/);
  });

  it('there is no route of its own: the route table has no ticket path, and Detail saham is still the only place of the ticket', () => {
    const routes = read('src/app/routes.jsx');
    expect(routes).not.toMatch(/path="[^"]*(ticket|tiket|order\/new|orders\/new)[^"]*"/i);
    expect([...routes.matchAll(/path="(market[^"]*)"/g)].map((m) => m[1])).toEqual(['market', 'market/:instrumentId']);
    expect(app.filter((p) => importsOf(p).some((i) => /(features|\.\.)\/ticket\//.test(i))).map(name).sort()).toEqual(['StockDetailPage.jsx', 'StockDetailRoute.jsx']);
    expect(importsOf('src/app/pages/StockDetailRoute.jsx').filter((i) => /ticket\//.test(i)).sort()).toEqual(['../../features/ticket/OrderReviewPreview.jsx', '../../features/ticket/SubmissionResultPreview.jsx', '../../features/ticket/useOrderTicket.js']);
  });
});

describe('Atomic Design: dependencies point one way (page → organism → molecules → shared atoms)', () => {
  it('molecules import no organism (only another molecule); the ticket organism imports its molecules; the dialog imports only the summary molecule; the models import no React and nothing of the data layer; only the hook imports the models and the data layer, and only the route imports the hook and the preview', () => {
    for (const file of ['SideSelector.jsx', 'StepperField.jsx', 'TicketRow.jsx']) expect(localImports(`src/features/ticket/${file}`), file).toEqual([]);
    expect(localImports('src/features/ticket/ReviewSummary.jsx')).toEqual(['TicketRow.jsx']);
    expect(localImports('src/features/ticket/OrderTicket.jsx').sort()).toEqual(['SideSelector.jsx', 'StepperField.jsx', 'TicketRow.jsx']);
    expect(localImports('src/features/ticket/OrderReviewDialog.jsx')).toEqual(['ReviewSummary.jsx']);
    expect(localImports('src/features/ticket/ticketModel.js')).toEqual([]);
    expect(localImports('src/features/ticket/reviewModel.js')).toEqual(['ticketModel.js']);
    for (const file of ['ticketModel.js', 'reviewModel.js']) expect(importsOf(`src/features/ticket/${file}`).filter((i) => !i.startsWith('./') && !i.endsWith('utils/money.js')), file).toEqual([]);
    expect(localImports('src/features/ticket/useOrderTicket.js').sort()).toEqual(['reviewModel.js', 'ticketModel.js']);
    const importersOf = (target) => app.filter((p) => importsOf(p).some((i) => i.endsWith(`/${target}`) || i === `./${target}`)).map(name).sort();
    expect(importersOf('useOrderTicket.js')).toEqual(['StockDetailRoute.jsx']);
    expect(importersOf('ticketModel.js')).toEqual(['reviewFixture.js', 'reviewModel.js', 'useOrderTicket.js']);
    expect(importersOf('reviewModel.js')).toEqual(['reviewFixture.js', 'useOrderTicket.js']);
    // the review dialog is reachable from nowhere in the customer application: only its own preview (itself only loaded by the gated, lazy import of the route) imports it; the ticket and the page do not
    expect(importersOf('OrderReviewDialog.jsx')).toEqual(['OrderReviewPreview.jsx']);
    expect(importersOf('reviewFixture.js')).toEqual(['OrderReviewPreview.jsx']);
    expect(importersOf('OrderReviewPreview.jsx')).toEqual(['StockDetailRoute.jsx']);
    const route = read('src/app/pages/StockDetailRoute.jsx');
    expect(route).toMatch(/lazy\(\(\) => import\('\.\.\/\.\.\/features\/ticket\/OrderReviewPreview\.jsx'\)\)/);
    expect(route).not.toMatch(/^import .*OrderReviewPreview/m);
    expect(route).toMatch(/import\.meta\.env\.DEV && \(import\.meta\.env\.VITE_API_MODE === 'mock'[^)]*\)\s*\?\s*\{ Component: lazy/); // constants in a build: the preview, its param and its fixture are not part of it
    expect(read('src/features/ticket/OrderTicket.jsx')).not.toMatch(/OrderReviewDialog|reviewModel/); // the ticket opens no review
    expect(importsOf('src/features/ticket/useOrderTicket.js').filter((i) => /Dialog|Preview|Fixture/.test(i))).toEqual([]);
    expect(importsOf('src/features/ticket/useOrderTicket.js').filter((i) => /components\//.test(i))).toEqual([]); // the hook draws nothing
  });

  it('there are no circular dependencies among the files of the feature', () => {
    const graph = new Map(folder.map((p) => [name(p), localImports(p)]));
    const visiting = new Set();
    const done = new Set();
    const visit = (node, trail) => {
      if (done.has(node)) return;
      expect(visiting.has(node), `cycle: ${[...trail, node].join(' → ')}`).toBe(false);
      visiting.add(node);
      for (const next of graph.get(node) ?? []) if (graph.has(next)) visit(next, [...trail, node]);
      visiting.delete(node);
      done.add(node);
    };
    for (const node of graph.keys()) visit(node, []);
  });

  it('nothing in the shared components or in another feature knows the ticket, except the Detail saham page that draws it and the route that gives it its hook', () => {
    for (const file of app.filter((p) => !p.startsWith('src/features/ticket/') && !['src/features/market/StockDetailPage.jsx', 'src/app/pages/StockDetailRoute.jsx'].includes(p))) {
      expect(importsOf(file).filter((i) => /features\/ticket|\.\.\/ticket\//.test(i)), file).toEqual([]);
    }
  });
});

describe('the shared atoms are reused, not copied; the layers hold no data access and no arithmetic', () => {
  it('buttons, fields, labels and money come from the shared components: no local Button, TextInput, FormField, MoneyText or StatusBadge, and no hand-made money formatting', () => {
    for (const file of PRESENTATION) {
      const text = strip(read(`src/features/ticket/${file}`));
      expect(text, file).not.toMatch(/(?:function|const)\s+(MoneyText|Button|TextInput|FormField|StatusBadge|Spinner|Icon)\b/);
      expect(text, file).not.toMatch(/['"`]Rp|formatIDR|Intl\.NumberFormat|toLocaleString|toFixed\(/);
    }
    expect(importsOf('src/features/ticket/StepperField.jsx')).toContain('../../components/index.js');
    expect(importsOf('src/features/ticket/OrderTicket.jsx')).toContain('../../components/index.js');
    expect(read('src/features/ticket/StepperField.jsx')).toMatch(/<FormField/);
    expect(read('src/features/ticket/StepperField.jsx')).toMatch(/<TextInput/);
    expect(read('src/features/ticket/OrderTicket.jsx')).toMatch(/<MoneyText/);
  });

  it('the layers know no router, API, auth, store, mock layer, storage, timer, channel or lock, and import no hook of the data layer or service (the pure model is as plain as the presentation)', () => {
    for (const file of [...PRESENTATION, ...PREVIEW, 'ticketModel.js', 'reviewModel.js']) {
      const raw = read(`src/features/ticket/${file}`);
      const text = strip(raw);
      expect(raw, file).not.toMatch(/from\s+['"]react-router/);
      expect(text, file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|createHttpClient|useAuthStore|useWorkspaceStore|useReadResource|usePolling|createPoller|localStorage|sessionStorage|document\.cookie|navigator\.locks|BroadcastChannel|\bset(?:Timeout|Interval)\b|useEffect/);
      expect(importsOf(`src/features/ticket/${file}`).filter((i) => /services\/|stores\/|mocks\/|hooks\/|\/test\//.test(i)), file).toEqual([]);
    }
  });

  it('no arithmetic over a price, a quantity or an amount: no multiplication, no parsing of numbers, no BigInt, no money helpers; the estimate is a string the caller gives', () => {
    for (const file of PRESENTATION) {
      const text = strip(read(`src/features/ticket/${file}`));
      expect(text, file).not.toMatch(/parseFloat|parseInt|Number\(|BigInt|moneyToMinor|minorToMoney|compareMoney|parseMoneyInput|\.reduce\(|Math\./);
      expect(text.replace(/className=(?:"[^"]*"|\{[^}]*\})/g, '').replace(/\/\*[\s\S]*?\*\//g, ''), file).not.toMatch(/[A-Za-z0-9_)\]]\s\*\s[A-Za-z0-9_(]/);
    }
  });

  it('the arithmetic and the parsing of a price or a quantity live in the pure model only (BigInt, never a float); the hook does none and the model never touches a float', () => {
    const model = strip(read('src/features/ticket/ticketModel.js'));
    expect(model).toMatch(/BigInt/);
    expect(model).not.toMatch(/parseFloat|parseInt|Number\(|Math\.|toFixed\(|\.toLocaleString/);
    expect(model).not.toMatch(/useState|useEffect|fetch\(|localStorage|sessionStorage|Date\.now|new Date/);
    expect(strip(read('src/features/ticket/useOrderTicket.js'))).not.toMatch(/parseFloat|parseInt|Number\(|BigInt|Math\.|moneyToMinor|\.reduce\(/);
  });

  it('the ticket keeps nothing outside memory: no storage, no cookie, no timer, no store of its own, no autosave', () => {
    for (const file of ['useOrderTicket.js', 'ticketModel.js']) {
      const text = strip(read(`src/features/ticket/${file}`));
      expect(text, file).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB|BroadcastChannel|\bset(?:Timeout|Interval)\b|\bcreate\(|useEffect/);
    }
    expect(strip(read('src/features/ticket/useOrderTicket.js'))).not.toMatch(/useWorkspaceStore\.(setState|getState)|useAuthStore\.(setState|getState)/); // reads the stores, never changes them
  });

  it('the form belongs to one context: the key holds the session, the account, the run and the instrument, and a form of another key is discarded, not only hidden', () => {
    const hook = strip(read('src/features/ticket/useOrderTicket.js'));
    expect(hook).toMatch(/const key = `\$\{authGeneration\}:\$\{accountId\}:\$\{runId\}:\$\{instrumentId\}`/);
    expect(hook).toMatch(/if \(stored\.key !== key\) setStored\(initialForm\(key\)\)/);
  });

  it('the hook reads only what it needs: the cash of the account and run (and nothing is written); the instrument, quote and position are not read again', () => {
    const hook = strip(read('src/features/ticket/useOrderTicket.js'));
    expect(hook.match(/useReadResource\(/g)).toHaveLength(1);
    expect(hook).toMatch(/portfolio\.getCash\(/);
    expect(hook).not.toMatch(/getMarketApi|getDashboardApi|getOrderApi|getInstrument|getQuote|listPositions|useWorkspaceAccount|useStockDetail/);
  });

  it('the only local state is the Beli / Jual choice of the static ticket (one useState, in the organism): the molecules have none', () => {
    expect(read('src/features/ticket/OrderTicket.jsx').match(/useState\(/g)).toHaveLength(1);
    expect(read('src/features/ticket/OrderTicket.jsx')).toMatch(/useState\('BUY'\)/);
    for (const file of MOLECULES) expect(strip(read(`src/features/ticket/${file}`)), file).not.toMatch(/useState|useReducer|useRef/);
  });
});

describe('nothing buys, sells, reviews, submits or shows a success', () => {
  it('no form, no submit, no handler of a write, no verb; the review button and the steppers are disabled in the source; the fields are disabled or read-only', () => {
    const writeWords = /<form|type="submit"|onSubmit|\bPOST\b|\bPUT\b|\bPATCH\b|\bDELETE\b|window\.open|createOrder|submitOrder|placeOrder|reviewOrder|confirmOrder/;
    for (const file of PRESENTATION) {
      const text = strip(read(`src/features/ticket/${file}`));
      expect(text, file).not.toMatch(writeWords);
      if (ORGANISMS.includes(file) && file === 'OrderReviewDialog.jsx') {
        // the review dialog may close itself and nothing else: every handler is `onClose`, and its send button is disabled in the source
        expect([...text.matchAll(/onClick=\{([^}]*)\}/g)].map((m) => m[1]), file).toEqual(['onClose', 'onClose']);
        expect(text, file).toMatch(/<Button disabled aria-describedby/);
      } else {
        expect(text.replace(/onClick=\{funds\.retry\}/g, ''), file).not.toMatch(/onClick|\bdialog\b/);
      }
    }
    const stepper = strip(read('src/features/ticket/StepperField.jsx'));
    expect(stepper.match(/<Button[^>]*\bdisabled\b/g)).toHaveLength(2);
    expect(stepper).toMatch(/<TextInput[\s\S]*?disabled=\{disabled\}/); // the input is disabled unless the ticket opens it (disabled defaults to true)
    expect(stepper).toMatch(/disabled = true/);
    expect(strip(read('src/features/ticket/OrderTicket.jsx'))).toMatch(/<Button fullWidth disabled /);
    expect(strip(read('src/features/ticket/OrderTicket.jsx'))).toMatch(/<TextInput[^>]*readOnly/);
  });

  it('no word of a result: the ticket never says an order was received, sent or succeeded', () => {
    for (const file of PRESENTATION) expect(strip(read(`src/features/ticket/${file}`)), file).not.toMatch(/diterima|berhasil|terkirim|sukses|Order diterima|Hasil order/i);
  });

  it('the service layer has no new order endpoint: nothing names a write to /orders (placing and cancelling an order are later batches)', () => {
    const services = all.filter((p) => p.startsWith('src/services/') && !/\.test\./.test(p) && p !== SUBMISSION_SERVICE); // Batch 14b: the submission service is the one deliberate exception, isolated by submission.architecture.test.js
    for (const file of services) expect(strip(read(file)), file).not.toMatch(/post\(\s*['"`]\/orders|\.post\([^)]*orders/);
  });
});

describe('Batch 13c: the review dialog and its model decide, send and store nothing', () => {
  it('the review dialog has its own focus management (layout effect) and nothing else of a data layer: no request, no session, no router, no store, no timer, no storage; its model has no estimate arithmetic', () => {
    const dialog = strip(read('src/features/ticket/OrderReviewDialog.jsx'));
    expect(dialog).toMatch(/useLayoutEffect/);
    expect(dialog).not.toMatch(/\bfetch\s*\(|useAuthStore|useWorkspaceStore|useReadResource|localStorage|sessionStorage|document\.cookie|\bset(?:Timeout|Interval)\b|useEffect\b|react-router|navigate/);
    expect(dialog).not.toMatch(/parseFloat|parseInt|Number\(|BigInt|Math\.|\.reduce\(/);
    for (const file of ['reviewModel.js', 'reviewFixture.js']) {
      const text = strip(read(`src/features/ticket/${file}`));
      expect(text, file).not.toMatch(/parseFloat|parseInt|Number\(|Math\.|toFixed\(|\.reduce\(|moneyToMinor|minorToMoney|BigInt|\bfetch\s*\(|localStorage|sessionStorage/);
    }
  });
  it('the review model never multiplies a price by a quantity, and confirmable is a literal false', () => {
    const model = strip(read('src/features/ticket/reviewModel.js'));
    expect(model).not.toMatch(/[A-Za-z0-9_)\]]\s\*\s[A-Za-z0-9_(]/);
    expect(model).toMatch(/confirmable: false/);
    expect(model).not.toMatch(/estimatedFees|reservedCash/); // the figures of a PLACED order are not a pre-submission estimate
  });
  it('no review route, no review endpoint and no write to /orders anywhere in the services or the app', () => {
    const routes = read('src/app/routes.jsx');
    expect(routes).not.toMatch(/path="[^"]*(review|tinjau)[^"]*"/i);
    for (const file of all.filter((p) => p.startsWith('src/services/') && !/\.test\./.test(p) && p !== SUBMISSION_SERVICE)) expect(strip(read(file)), file).not.toMatch(/orders\/(review|preview|estimate)|\/orders-review|\.post\([^)]*orders/i);
  });
});
