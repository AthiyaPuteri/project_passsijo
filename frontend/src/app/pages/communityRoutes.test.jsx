// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { editPost, moderatePost, resetCommunity, writePost } from '../../mocks/communityState.js';
import { apiPath, errorResponse, jsonResponse } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';

/** The community page and the page of one post, in the real route tree with the mock API behind them. */
setupMockServer();

let writes;
const observe = async ({ request }) => {
  if (request.method === 'GET') return;
  const text = await request.clone().text();
  writes.push({ call: `${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`, body: text ? JSON.parse(text) : null });
};

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  resetCommunity();
  writes = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetCommunity();
  vi.unstubAllEnvs();
});

const RAKA = 1;
const DIMAS = 103;
const TEXT = { body: 'Teks', conflictDisclosure: 'Tidak ada' };
const open = (path) => renderApp(path, { user: CUSTOMER });
const press = async (name, where = screen) => userEvent.click(await where.findByRole('button', { name }));
const field = (name) => screen.findByRole('textbox', { name });
const fill = async (name, text) => {
  const control = await field(name);
  await userEvent.clear(control);
  await userEvent.type(control, text);
};
const writeNew = async (text = 'Apa yang kalian cek sebelum membeli saham?') => {
  await fill(/Isi postingan/, text);
  await fill(/Kepentingan Anda/, 'Tidak ada');
};
const writeReply = async (text = 'Terima kasih.') => {
  await fill(/Isi balasan/, text);
  await fill(/Kepentingan Anda/, 'Tidak ada');
};
const title = (name) => screen.findByRole('heading', { level: 1, name });
const refuse = (method, path, options) => server.use(http[method](apiPath(path), () => errorResponse({ message: 'ORA-01013 secret', ...options }), { once: true }));
/** The server may have done it, and its answer got lost. */
const loseAnswer = (method, path, doIt) =>
  server.use(
    http[method](
      apiPath(path),
      async ({ request }) => {
        doIt(await request.json());
        return HttpResponse.error();
      },
      { once: true },
    ),
  );

describe('/app/community, reading', () => {
  it('shows one page of the feed, and the next one is part of the address', async () => {
    open('/app/community');
    expect(screen.getByRole('heading', { level: 1, name: 'Komunitas' })).toBeInTheDocument();
    expect(await screen.findByText('Menampilkan 1–10 dari 11 postingan, halaman 1 dari 2')).toBeInTheDocument();
    await press('Berikutnya');
    expect(currentLocation()).toBe('/app/community?page=2');
    expect(await screen.findByText(/saya baru mulai/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Postingan' })).toHaveFocus();
  });

  it('a choice goes to the address, keeps the other one, and starts at page 1', async () => {
    open('/app/community?page=2');
    await screen.findByText(/saya baru mulai/);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Topik' }), await screen.findByRole('option', { name: 'Laporan keuangan' }));
    expect(currentLocation()).toBe('/app/community?topic=laporan-keuangan');
    await press('Diikuti');
    expect(currentLocation()).toBe('/app/community?scope=following&topic=laporan-keuangan');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2)); // both by Dimas, the only one Raka follows
    expect(screen.getByRole('button', { name: 'Diikuti' })).toHaveAttribute('aria-pressed', 'true');
    await press('Terbaru');
    expect(currentLocation()).toBe('/app/community?topic=laporan-keuangan');
  });

  it('an empty choice says so and offers the way out; a topic nobody knows stays visible in the filter', async () => {
    open('/app/community?topic=tidak-ada');
    expect(await screen.findByText('Belum ada postingan dengan pilihan ini.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Topik' })).toHaveValue('tidak-ada');
    await press('Tampilkan semua topik');
    expect(currentLocation()).toBe('/app/community');
    expect(await screen.findAllByRole('article')).toHaveLength(10);
  });

  it('a failed feed can be tried again and does not take the form away', async () => {
    refuse('get', '/feed', { status: 503, code: 'DATABASE_BUSY' });
    open('/app/community');
    expect(await screen.findByRole('heading', { name: 'Postingan tidak dapat dimuat' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('ORA-01013');
    expect(await field(/Isi postingan/)).toBeInTheDocument();
    await press('Coba lagi');
    expect(await screen.findAllByRole('article')).toHaveLength(10);
  });

  it('without a profile the feed is there to read, and the form says what is missing', async () => {
    resetCommunity({ ownProfile: false });
    open('/app/community');
    expect(await screen.findByRole('link', { name: 'Buat profil' })).toHaveAttribute('href', '/app/profile');
    await screen.findByText(/Order beli DEMO-B saya kedaluwarsa/);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Suka/ })).not.toBeInTheDocument();
  });

  it('reacts and reports from the feed', async () => {
    open('/app/community');
    await press('Suka 14');
    expect(await screen.findByRole('button', { name: 'Suka 15' })).toHaveAttribute('aria-pressed', 'true');
    await press('Laporkan postingan nomor 203');
    await userEvent.click(screen.getByRole('radio', { name: 'Spam atau promosi berulang' }));
    await press('Kirim laporan');
    expect(await screen.findByRole('dialog', { name: 'Laporan terkirim' })).toBeInTheDocument();
    expect(writes).toEqual([{ call: 'PUT /posts/201/reaction', body: { type: 'LIKE' } }, { call: 'POST /posts/203/reports', body: { revisionNo: 2, reasonCode: 'SPAM', detail: null } }]);
  });

  it('a broken answer is a failure, not half a page', async () => {
    server.use(http.get(apiPath('/feed'), () => jsonResponse({ data: [{ postId: 1 }], page: 1, pageSize: 10, total: 1 })));
    open('/app/community');
    expect(await screen.findByText('Data yang diterima tidak dapat dibaca. Coba lagi sebentar lagi.')).toBeInTheDocument();
  });
});

describe('/app/community, writing a post', () => {
  it('nothing is sent while something is missing: it is said at the field, and the first one has the focus', async () => {
    open('/app/community');
    await press('Posting');
    expect(screen.getByText('Tulis isinya dulu.')).toBeInTheDocument();
    expect(screen.getByText(/Tulis kepentingan Anda\./)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveFocus());
    expect(writes).toEqual([]);
  });

  it('sends every part once, says it is published, closes the form, and shows it on top of the feed', async () => {
    open('/app/community');
    await writeNew();
    await press('Tambah judul, saham, dan rincian');
    await fill('Judul', 'Daftar periksa');
    await fill('Kode saham', 'demo-b, demo-a');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Jenis order' }));
    await press('Posting');
    expect(await screen.findByText('Postingan Anda sudah terbit.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        call: 'POST /posts',
        body: { title: 'Daftar periksa', body: 'Apa yang kalian cek sebelum membeli saham?', thesis: null, evidenceText: null, riskStatement: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada', sponsorName: null, topics: ['jenis-order'], symbols: ['DEMO-B', 'DEMO-A'] },
      },
    ]);
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: 'Judul' })).not.toBeInTheDocument();
    expect(screen.getByText('Postingan Anda sudah terbit.').closest('[role="status"]')).toHaveFocus(); // the form became shorter: this keeps the words on the screen
    await waitFor(() => expect(screen.getAllByRole('article')[0]).toHaveAccessibleName('Daftar periksa'));
  });

  it('a held post says who can see it and is reachable by its link, because no list has it', async () => {
    open('/app/community');
    await writeNew('Saham ini pasti naik.');
    await press('Posting');
    expect(await screen.findByText(/menunggu pemeriksaan moderator\. Sampai selesai, hanya Anda/)).toBeInTheDocument();
    expect(screen.queryByText('Saham ini pasti naik.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Lihat postingan' }));
    expect(await title(/Postingan Raka D\./)).toBeInTheDocument();
    expect(screen.getByText('Menunggu pemeriksaan')).toBeInTheDocument();
    expect(screen.getByText(/Hanya Anda yang bisa melihat postingan ini/)).toBeInTheDocument();
    expect(await screen.findByText('Balasan bisa ditulis setelah postingan ini terbit.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument(); // nobody answers a post that is not published
  });

  it('a stock the server does not know is said at its field, also when that part was closed', async () => {
    open('/app/community');
    await writeNew();
    await press('Tambah judul, saham, dan rincian');
    await fill('Kode saham', 'XYZ1');
    await press('Tutup judul, saham, dan rincian');
    await press('Posting');
    expect(await screen.findByText('Ada kode saham yang tidak dikenal. Periksa lagi penulisannya.')).toBeInTheDocument();
    const symbols = screen.getByRole('textbox', { name: 'Kode saham' });
    await waitFor(() => expect(symbols).toHaveFocus());
    expect(symbols).toHaveValue('XYZ1');
  });

  it('a stock code of the wrong form is said at its field: the backend names it "symbols.0"', async () => {
    refuse('post', '/posts', { status: 400, code: 'VALIDATION_FAILED', details: [{ location: 'body', field: 'symbols.0', issue: 'INVALID_FORMAT', message: 'x' }] });
    open('/app/community');
    await writeNew();
    await press('Tambah judul, saham, dan rincian');
    await fill('Kode saham', 'AB-C');
    await press('Posting');
    expect(await screen.findByText('Ada kode saham yang tidak dikenal. Periksa lagi penulisannya.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Kode saham' })).toHaveFocus());
  });

  it.each([
    [{ status: 429, code: 'TOO_MANY_POSTS' }, /10 kali dalam satu jam/],
    [{ status: 403, code: 'COMMUNITY_RESTRICTED', details: { scope: 'POSTING', until: '2026-12-12T03:00:00Z' } }, /sampai 12 Des 2026, 10\.00 WIB/],
    [{ status: 403, code: 'COMMUNITY_RESTRICTED', details: { scope: 'POSTING', until: null } }, /membatasi akun Anda untuk menulis di komunitas\.$/],
    [{ status: 503, code: 'SERVICE_PAUSED' }, /dijeda sementara/],
    [{ status: 409, code: 'PROFILE_REQUIRED' }, /Buat profil komunitas dulu/],
    [{ status: 400, code: 'VALIDATION_FAILED', details: [{ location: 'body', field: 'body', issue: 'TOO_BIG', message: 'x' }] }, /Isi tidak dapat dikirim/],
    [{ status: 409, code: 'SOMETHING_NEW' }, /Postingan belum terkirim/],
  ])('%o is explained, nothing of the server text is shown, and every word stays', async (answer, words) => {
    refuse('post', '/posts', answer);
    open('/app/community');
    await writeNew('Tulisan saya');
    await press('Posting');
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('ORA-01013');
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Tulisan saya');
    expect(writes).toHaveLength(1);
  });

  it('a lost answer: a post that says the same is only a CANDIDATE (Batch 20c, COM-03): the customer is told it is uncertain, nothing is sent again, nothing is opened, and the text stays', async () => {
    loseAnswer('post', '/posts', (body) => writePost(RAKA, body));
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew();
    await press('Posting');
    expect(await screen.findByText(/Belum pasti apakah postingan Anda terkirim\. Ada postingan dengan isi yang sama di daftar, tetapi itu bisa saja bukan kiriman barusan/)).toBeInTheDocument();
    expect(screen.queryByText(/sudah terbit/)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Apa yang kalian cek sebelum membeli saham?');
    expect(currentLocation()).toBe('/app/community');
    expect(writes).toHaveLength(1);
  });

  it('a lost answer: when it is not there nobody knows, and the customer is told to look first', async () => {
    loseAnswer('post', '/posts', () => {});
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew();
    await press('Posting');
    expect(await screen.findByText(/Belum pasti apakah postingan Anda terkirim\. Periksa daftar postingan dulu/)).toBeInTheDocument();
    expect(screen.queryByText(/sudah terbit/)).not.toBeInTheDocument();
    expect(writes).toHaveLength(1);
  });

  it('two presses at once send one post', async () => {
    open('/app/community');
    await writeNew();
    const button = screen.getByRole('button', { name: 'Posting' });
    act(() => {
      button.click();
      button.click();
    });
    await screen.findByText('Postingan Anda sudah terbit.');
    expect(writes).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('"Batal" empties and closes the form; topics that fail to load can be asked for again', async () => {
    refuse('get', '/community/topics', { status: 503, code: 'DATABASE_BUSY' });
    open('/app/community');
    await writeNew();
    await press('Tambah judul, saham, dan rincian');
    await press('Muat ulang topik');
    expect(await screen.findByRole('checkbox', { name: 'Rencana latihan' })).toBeInTheDocument();
    await press('Batal');
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: /Kepentingan Anda/ })).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it('a draft never reaches the next person who signs in', async () => {
    open('/app/community');
    await writeNew('Rahasia saya');
    act(() => {
      useAuthStore.setState((state) => ({ generation: state.generation + 1, user: { ...state.user, userId: 2 } }));
    });
    expect(await field(/Isi postingan/)).toHaveValue('');
  });
});

describe('/app/community/posts/:postId, reading', () => {
  it('shows the post, who wrote it, its stocks with their page, and one page of the replies', async () => {
    open('/app/community/posts/203');
    expect(screen.getByRole('heading', { level: 1, name: 'Detail postingan' })).toBeInTheDocument();
    expect(await title('Komunitas / Postingan Dimas W.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Tiga angka yang saya baca lebih dulu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka profil' })).toHaveAttribute('href', '/app/community/profiles/dimas_analis');
    expect(await screen.findByRole('link', { name: 'Buka halaman DEMO-A' })).toHaveAttribute('href', '/app/market/1');
    expect(await screen.findByText('Menampilkan 1–10 dari 12 balasan, halaman 1 dari 2')).toBeInTheDocument();
    await press('Berikutnya');
    expect(currentLocation()).toBe('/app/community/posts/203?page=2');
    expect(await screen.findByText(/sudah menulis risikonya juga/)).toBeInTheDocument();
  });

  it('a stock that can not be found keeps its code and gets no link', async () => {
    refuse('get', '/instruments', { status: 503, code: 'DATABASE_BUSY' });
    open('/app/community/posts/203');
    const card = await screen.findByRole('region', { name: 'Saham di postingan ini' });
    await screen.findByText(/Arus kas operasi dilihat/);
    expect(within(card).getByText('DEMO-A')).toBeInTheDocument();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
  });

  it('a post that never was gets neutral words; an impossible id is the 404 page', async () => {
    const first = open('/app/community/posts/999');
    expect(await title('Postingan tidak tersedia')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kembali ke Komunitas' })).toHaveAttribute('href', '/app/community');
    first.unmount();
    open('/app/community/posts/0');
    expect(screen.getByRole('heading', { level: 1, name: 'Halaman tidak ditemukan' })).toBeInTheDocument();
  });

  it('a failed read can be tried again', async () => {
    refuse('get', '/posts/:postId', { status: 500, code: 'INTERNAL_ERROR' });
    open('/app/community/posts/201');
    expect(await screen.findByRole('heading', { name: 'Postingan tidak dapat dimuat' })).toBeInTheDocument();
    await press('Coba lagi');
    expect(await title(/Postingan Nadia P\./)).toBeInTheDocument();
  });

  it('one reply on its own leads to the post it answers, and can not be answered', async () => {
    open('/app/community/posts/301');
    expect(await title('Komunitas / Balasan Dimas W.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat postingannya' })).toHaveAttribute('href', '/app/community/posts/201');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it.each([
    ['a reaction', () => press('Suka 96')],
    ['a reply', async () => {
      await writeReply();
      await press('Kirim balasan');
    }],
    ['another page of replies', () => press('Berikutnya')],
  ])('a post that is taken away while it is open leaves the screen with the answer to %s', async (_, doSomething) => {
    open('/app/community/posts/203');
    await screen.findByText(/Arus kas operasi dilihat/);
    moderatePost(203, { status: 'REMOVED', reason: 'Alasan untuk penulis.' });
    await doSomething();
    expect(await title('Postingan tidak tersedia')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Saya memulai dari arus kas');
    expect(document.body).not.toHaveTextContent('Alasan untuk penulis.');
  });

  it('the writer still sees a post a moderator took down, with the reason, and can not change it', async () => {
    moderatePost(204, { status: 'HIDDEN', reason: 'Menyebut nomor rekening.' });
    open('/app/community/posts/204?edit=1');
    expect(await screen.findByText(/Alasan moderator: Menyebut nomor rekening\./)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Edit postingan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit postingan/ })).not.toBeInTheDocument();
  });

  it('text of a person is text, never markup', async () => {
    writePost(DIMAS, { ...TEXT, body: '<img src=x onerror=alert(1)><b>tebal</b>' }, 201);
    open('/app/community/posts/201');
    expect(await screen.findByText('<img src=x onerror=alert(1)><b>tebal</b>')).toBeInTheDocument();
  });
});

describe('/app/community/posts/:postId, replying', () => {
  it('a new reply stands at the end, so the last page opens', async () => {
    open('/app/community/posts/203');
    await screen.findByRole('heading', { name: '12 balasan' });
    await writeReply('Jelas sekali.');
    await press('Kirim balasan');
    expect(await screen.findByText('Balasan Anda sudah terbit.')).toBeInTheDocument();
    expect(writes).toEqual([{ call: 'POST /posts/203/replies', body: { body: 'Jelas sekali.', conflictDisclosure: 'Tidak ada' } }]);
    await waitFor(() => expect(currentLocation()).toBe('/app/community/posts/203?page=2'));
    expect(await screen.findByText('Jelas sekali.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '13 balasan' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi balasan/ })).toHaveValue('');
  });

  it('a draft survives another page of replies and a refused send', async () => {
    refuse('post', '/posts/:postId/replies', { status: 403, code: 'BLOCKED' });
    open('/app/community/posts/203');
    await writeReply('Draf saya');
    await press('Berikutnya');
    await screen.findByText(/sudah menulis risikonya juga/);
    await press('Kirim balasan');
    expect(await screen.findByText('Anda tidak dapat membalas postingan ini.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi balasan/ })).toHaveValue('Draf saya');
  });

  it('a lost answer is looked up, also for a reply that is held: a match is a candidate, no match is plain uncertainty, and neither says it was sent', async () => {
    loseAnswer('post', '/posts/:postId/replies', (body) => writePost(RAKA, body, 201));
    open('/app/community/posts/201');
    await screen.findByRole('heading', { name: '8 balasan' });
    await writeReply('Dijamin untung.');
    await press('Kirim balasan');
    expect(await screen.findByText(/Belum pasti apakah balasan Anda terkirim\. Ada balasan dengan isi yang sama di daftar/)).toBeInTheDocument(); // a candidate (COM-03), not "it was sent"
    expect(screen.queryByText(/Balasan Anda menunggu pemeriksaan moderator/)).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '9 balasan' })).toBeInTheDocument();
    loseAnswer('post', '/posts/:postId/replies', () => {});
    await writeReply('Yang kedua.');
    await press('Kirim balasan');
    expect(await screen.findByText(/Belum pasti apakah balasan Anda terkirim/)).toBeInTheDocument();
    expect(writes).toHaveLength(2);
  });

  it('my own reply is changed in its place; the replies of others offer no change', async () => {
    open('/app/community/posts/201');
    await press('Edit balasan nomor 303');
    expect(screen.queryByRole('button', { name: 'Edit balasan nomor 301' })).not.toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Edit balasan' });
    expect(screen.getByRole('heading', { name: 'Edit balasan' })).toHaveFocus();
    const text = within(form).getByRole('textbox', { name: /Isi balasan/ });
    await userEvent.clear(text);
    await userEvent.type(text, 'Sudah saya ubah.');
    await press('Simpan perubahan');
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Balasan nomor 303' })).getByText('Sudah saya ubah.')).toBeInTheDocument();
    expect(writes).toEqual([{ call: 'PUT /posts/303', body: { body: 'Sudah saya ubah.', conflictDisclosure: 'Tidak ada.', expectedRevisionNo: 1 } }]);
    await press('Edit balasan nomor 303');
    await press('Batal');
    expect(screen.getByRole('heading', { name: '8 balasan' })).toHaveFocus();
  });

  it('without a profile there is no form, but the way to one', async () => {
    resetCommunity({ ownProfile: false });
    open('/app/community/posts/201');
    expect(await screen.findByRole('link', { name: 'Buat profil' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('/app/community/posts/:postId?edit=1, changing my post', () => {
  const change = async (text = 'Tulisan baru saya.') => {
    await fill(/Isi postingan/, text);
    await press('Simpan perubahan');
  };
  const elsewhere = (body) => editPost(RAKA, 204, { ...TEXT, ...body, expectedRevisionNo: 1 });

  it('opens from the feed and from the post itself, and sends the revision it started from; topics that did not change are not sent', async () => {
    open('/app/community');
    await userEvent.click(await screen.findByRole('link', { name: 'Edit postingan nomor 204' }));
    expect(currentLocation()).toBe('/app/community/posts/204?edit=1');
    expect(await screen.findByRole('heading', { name: 'Edit postingan' })).toHaveFocus();
    expect(await screen.findByRole('checkbox', { name: 'Rencana latihan' })).toBeChecked();
    await change();
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
    expect(currentLocation()).toBe('/app/community/posts/204');
    expect(screen.getByText('Tulisan baru saya.')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ call: 'PUT /posts/204', body: { body: 'Tulisan baru saya.', expectedRevisionNo: 1 } });
    expect(writes[0].body).not.toHaveProperty('topics');
    await press('Edit postingan nomor 204');
    expect(currentLocation()).toBe('/app/community/posts/204?edit=1');
  });

  it('a post of somebody else is never opened for change', async () => {
    open('/app/community/posts/201?edit=1');
    await title(/Postingan Nadia P\./);
    expect(screen.queryByRole('heading', { name: 'Edit postingan' })).not.toBeInTheDocument();
  });

  it('a change that a moderator has to look at first is said', async () => {
    open('/app/community/posts/204?edit=1');
    await change('Tanpa risiko.');
    expect(await screen.findByText('Perubahan tersimpan dan menunggu pemeriksaan moderator.')).toBeInTheDocument();
    expect(screen.getByText('Menunggu pemeriksaan')).toBeInTheDocument();
  });

  it('changed somewhere else meanwhile: both texts are shown, nothing is overwritten, and the customer can take the newest', async () => {
    open('/app/community/posts/204?edit=1');
    await screen.findByRole('heading', { name: 'Edit postingan' });
    elsewhere({ body: 'Dari perangkat lain.' });
    await change();
    expect(await screen.findByText('Dari perangkat lain.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Tulisan baru saya.');
    expect(writes).toHaveLength(1);
    await press('Pakai isi terbaru');
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Dari perangkat lain.');
    expect(screen.queryByRole('button', { name: 'Pakai isi terbaru' })).not.toBeInTheDocument();
    await change('Yang ketiga.');
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
    expect(writes[1].body.expectedRevisionNo).toBe(2);
  });

  it('changed somewhere else meanwhile: or the customer puts their own words on top of it', async () => {
    open('/app/community/posts/204?edit=1');
    await screen.findByRole('heading', { name: 'Edit postingan' });
    elsewhere({ body: 'Dari perangkat lain.' });
    await change();
    await press('Ganti dengan tulisan saya');
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
    expect(writes.map((write) => write.body.expectedRevisionNo)).toEqual([1, 2]);
    expect(screen.getByText('Tulisan baru saya.')).toBeInTheDocument();
  });

  it('a conflict whose newest text can not be read tells how to keep the words', async () => {
    open('/app/community/posts/204?edit=1');
    await screen.findByRole('heading', { name: 'Edit postingan' });
    elsewhere({});
    refuse('get', '/posts/:postId', { status: 503, code: 'DATABASE_BUSY' });
    await change();
    expect(await screen.findByText(/Salin tulisan Anda, muat ulang halaman/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Tulisan baru saya.');
  });

  it('an edit whose answer got lost but was saved is said to be saved; one that was not can be sent again', async () => {
    loseAnswer('put', '/posts/:postId', (body) => editPost(RAKA, 204, body));
    open('/app/community/posts/204?edit=1');
    await change();
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    loseAnswer('put', '/posts/:postId', () => {});
    await press('Edit postingan nomor 204');
    await change('Sekali lagi.');
    expect(await screen.findByText(/mengulang tidak akan menggandakannya/)).toBeInTheDocument();
    await press('Simpan perubahan');
    expect(await screen.findByText('Perubahan tersimpan.')).toBeInTheDocument();
  });
});
