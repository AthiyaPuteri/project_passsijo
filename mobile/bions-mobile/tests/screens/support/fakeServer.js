/**
 * Pengganti `fetch` untuk satu tes: menjawab GET dari `reads`, dan POST berurutan dari `writes`.
 * Memakai `jest.spyOn`, jadi `jest.restoreAllMocks()` mengembalikan `fetch` yang asli.
 *
 * @param {{ reads: Record<string, any>, writes?: Array<{ status: number, body: any } | Error> }} answers
 *   `reads` berkunci akhir path tanpa query, mis. "/cash"; isi dengan `error` dijawab 404. `writes`: Error berarti sambungan putus.
 * @returns {{ sent: Array<{ path: string, key: string, body: any }> }} Permintaan POST yang benar-benar keluar.
 */
export function fakeServer({ reads, writes = [] }) {
  const sent = [];
  const reply = (status, body) => ({
    ok: status < 400,
    status,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, { method, headers, body }) => {
    const path = String(url).split('/api/v1')[1].split('?')[0];
    if (method !== 'GET') {
      sent.push({ path, key: headers['Idempotency-Key'], body: JSON.parse(body) });
      const answer = writes[sent.length - 1];
      if (!answer) throw new Error(`Kiriman yang tidak diharapkan: ${path}`);
      if (answer instanceof Error) throw answer;
      return reply(answer.status, answer.body);
    }
    const found = Object.keys(reads).find((end) => path.endsWith(end));
    if (found) return reply(reads[found]?.error ? 404 : 200, reads[found]);
    return reply(404, { error: { code: 'REQUEST_NOT_FOUND', message: path } });
  });
  return { sent };
}
