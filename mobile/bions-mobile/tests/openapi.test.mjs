/** Setiap path yang dipanggil service harus ada di kontrak backend, dengan method yang sama. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const contract = new URL('../../../backend/docs/openapi.yaml', import.meta.url);
const services = new URL('../src/services/', import.meta.url);

/** "GET /orders/{}" untuk tiap operasi. Tanpa pustaka YAML: path berjarak dua spasi, method empat. */
function operationsOf(yaml) {
  const found = new Set();
  let path = null;
  for (const line of yaml.split(/\r?\n/)) {
    const [, start] = /^ {2}\/api\/v1(\/\S*):\s*$/.exec(line) ?? [];
    const [, method] = /^ {4}(get|post|put|patch|delete):\s*$/.exec(line) ?? [];
    if (start) path = start.replace(/\{\w+\}/g, '{}');
    else if (/^ {0,2}\S/.test(line)) path = null;
    else if (path && method) found.add(`${method.toUpperCase()} ${path}`);
  }
  return found;
}

/** Isi kurung sebuah pemanggilan, mulai tepat setelah "(". */
function argumentsAt(code, start) {
  let depth = 1;
  let end = start;
  while (depth > 0 && end < code.length) {
    if (code[end] === '(') depth += 1;
    else if (code[end] === ')') depth -= 1;
    end += 1;
  }
  return code.slice(start, end - 1);
}

function callsIn(file) {
  const code = readFileSync(new URL(file, services), 'utf8');
  return [...code.matchAll(/\brequest\(/g)].flatMap(({ index }) => {
    const text = argumentsAt(code, index + 'request('.length);
    const path = /^\s*(['`])(\/.*?)\1/.exec(text)?.[2];
    assert.ok(path, `${file}: path harus ditulis langsung di pemanggilan request()`);
    const methods = [...(/method: ([^,}]*)/.exec(text)?.[1] ?? '').matchAll(/'([A-Z]+)'/g)].map(([, method]) => method);
    // `kind`: satu-satunya bagian path yang berupa pilihan, bukan nilai.
    const paths = path.includes('${kind}') ? ['followers', 'following'].map((kind) => path.replace('${kind}', kind)) : [path];
    return (methods.length ? methods : ['GET']).flatMap((method) =>
      paths.map((item) => ({ file, operation: `${method} ${item.split('?')[0].replace(/\$\{[^}]*\}/g, '{}')}` })));
  });
}

test('path dan method setiap service ada di openapi.yaml', { skip: !existsSync(contract) && 'backend/docs/openapi.yaml tidak ada di sini' }, () => {
  const known = operationsOf(readFileSync(contract, 'utf8'));
  const calls = readdirSync(services).filter((file) => file.endsWith('.js') && file !== 'apiClient.js').flatMap(callsIn);
  assert.ok(known.size > 50 && calls.length > 50, `terbaca ${known.size} operasi dan ${calls.length} pemanggilan`);
  assert.deepEqual(calls.filter(({ operation }) => !known.has(operation)).map(({ file, operation }) => `${file}: ${operation}`), []);
});
