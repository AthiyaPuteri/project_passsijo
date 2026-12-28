import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../config.js';

// The files that put the web on AWS (infra/aws) must keep fitting this app; they are not used on localhost.
const read = (path) => readFileSync(join(process.cwd(), path), 'utf8');
const handler = new Function(`${read('../infra/aws/page-rule.js')}; return handler;`)();
const rule = (uri) => handler({ request: { method: 'GET', uri } }).uri;

describe('the CloudFront page rule', () => {
  const routes = [...read('src/app/routes.jsx').matchAll(/path="([^"*]+)"/g)].map(([, path]) => path.replace(/:\w+/g, '1'));

  it('opens the web app for every address of the router, and for one that does not exist', () => {
    expect(routes).toContain('forgot-password/staff');
    for (const path of ['', ...routes, 'login/', 'app/market/1', 'app/community/profiles/nama.titik', 'staff/dukungan/1', 'tidak/ada', 'apis', 'assets2']) {
      expect([path, rule(`/${path}`)]).toEqual([path, '/index.html']);
    }
  });

  it('leaves the API, the assets and the files in the root alone, so a missing one is never a web page', () => {
    const files = readdirSync(join(process.cwd(), 'public')).filter((name) => name.includes('.'));
    expect(files).toContain('favicon.svg');
    for (const path of [...files, 'api', 'api/v1/tidak-ada', 'assets/index-1234abcd.js', 'assets/tidak-ada.js', 'robots.txt']) {
      expect(rule(`/${path}`)).toBe(`/${path}`);
    }
  });
});

it('CloudFront sends the same security headers as the public site (vercel.json)', () => {
  const { SecurityHeadersConfig: security, CustomHeadersConfig: custom } = JSON.parse(read('../infra/aws/web-headers.json'));
  expect(custom.Quantity).toBe(custom.Items.length);
  const sent = {
    'Content-Security-Policy': security.ContentSecurityPolicy.ContentSecurityPolicy,
    'X-Frame-Options': security.FrameOptions.FrameOption,
    'X-Content-Type-Options': security.ContentTypeOptions ? 'nosniff' : undefined,
    'Referrer-Policy': security.ReferrerPolicy.ReferrerPolicy,
    ...Object.fromEntries(custom.Items.map((item) => [item.Header, item.Value])),
  };
  expect(sent).toEqual(Object.fromEntries(JSON.parse(read('vercel.json')).headers[0].headers.map(({ key, value }) => [key, value])));
});

it('the AWS build talks to the real backend, can trade, and has no assistant', () => {
  const config = parseConfig(parseEnv(read('.env.aws')));
  expect(config).toMatchObject({ isReal: true, apiBaseUrl: '/api/v1' });
  expect(config.features).toEqual({ ai: false, push: false, orderSubmission: true, orderCancel: true, runReset: true, transfers: true });
});
