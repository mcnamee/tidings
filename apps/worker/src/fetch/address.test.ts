import { describe, expect, it } from 'vitest';
import { createFakeFetch } from '@tidings/test-utils';
import { checkUrl, isBlockedIPv4, isBlockedIPv6, parseIPv6 } from './address';
import { safeFetch } from './safe-fetch';

const APP_ORIGIN = 'https://tidings.mcn.am';

// TID-010 AC1: the full SSRF list from the story.
const SSRF_LIST: [string, 'blocked_address' | 'invalid_url'][] = [
  ['http://127.0.0.1/', 'blocked_address'],
  ['http://[::1]/', 'blocked_address'],
  ['http://169.254.169.254/latest/meta-data', 'blocked_address'],
  ['http://0x7f000001/', 'blocked_address'],
  ['http://2130706433/', 'blocked_address'],
  ['http://10.0.0.1/', 'blocked_address'],
  ['http://192.168.1.1/', 'blocked_address'],
  ['http://172.16.0.1/', 'blocked_address'],
  ['http://100.64.0.1/', 'blocked_address'],
  ['http://[fd00::1]/', 'blocked_address'],
  ['http://[::ffff:127.0.0.1]/', 'blocked_address'],
  ['http://localhost/', 'blocked_address'],
  ['http://localhost./', 'blocked_address'],
  ['http://printer/', 'blocked_address'],
  ['http://foo.internal/', 'blocked_address'],
  [`${APP_ORIGIN}/`, 'blocked_address'],
  ['ftp://example.com/', 'invalid_url'],
  ['http://user:pw@example.com/', 'invalid_url'],
  ['http://example.com:22/', 'blocked_address'],
];

// Extra forms beyond the story list (spec §10.6 rule 3).
const EXTRA: string[] = [
  'http://0177.0.0.1/', // octal
  'http://127.1/', // short form
  'http://0/',
  'http://0.0.0.0/',
  'http://[::]/',
  'http://[::ffff:7f00:1]/',
  'http://[::ffff:a00:1]/',
  'http://[::ffff:169.254.169.254]/',
  'http://[fe80::1]/',
  'http://[fc00::1]/',
  'http://[fd00:ec2::254]/',
  'http://[ff02::1]/',
  'http://[64:ff9b::7f00:1]/',
  'http://[2002:7f00:1::]/',
  'http://224.0.0.1/',
  'http://255.255.255.255/',
  'http://printer.local/',
  'http://a.localhost/',
  'http://router.home.arpa/',
  'http://foo.internal./',
  'http://LOCALHOST/',
  'http://TIDINGS.MCN.AM./',
  'https://example.com:8000/',
  'http://example.com:8081/',
  'https://example.com:0/',
];

describe('safeFetch refuses internal addresses without calling fetch (AC1)', () => {
  it.each(SSRF_LIST)('%s -> %s', async (url, code) => {
    const f = createFakeFetch();
    const res = await safeFetch(url, { fetch: f.fetch, appOrigin: APP_ORIGIN });
    expect(res.kind).toBe('error');
    if (res.kind === 'error') expect(res.code).toBe(code);
    expect(f.calls).toHaveLength(0);
  });

  it.each(EXTRA)('%s is refused', async (url) => {
    const f = createFakeFetch();
    const res = await safeFetch(url, { fetch: f.fetch, appOrigin: APP_ORIGIN });
    expect(res.kind).toBe('error');
    expect(f.calls).toHaveLength(0);
  });

  it('garbage is invalid_url', async () => {
    const f = createFakeFetch();
    const res = await safeFetch('not a url', { fetch: f.fetch, appOrigin: APP_ORIGIN });
    expect(res).toMatchObject({ kind: 'error', code: 'invalid_url' });
    expect(f.calls).toHaveLength(0);
  });
});

describe('checkUrl accepts public URLs', () => {
  it.each([
    'http://example.com/feed.xml',
    'https://example.com/feed',
    'https://example.com:443/feed',
    'http://example.com:8080/feed',
    'https://example.com:8443/feed',
    'https://blog.example.co.uk/rss',
    'http://93.184.216.34/',
    'http://[2606:2800:220:1:248:1893:25c8:1946]/',
    'http://172.15.0.1/',
    'http://172.32.0.1/',
    'http://100.63.0.1/',
    'http://100.128.0.1/',
    'http://[::ffff:8.8.8.8]/',
  ])('%s', (url) => {
    expect(checkUrl(url, APP_ORIGIN, []).ok).toBe(true);
  });
});

describe('address helpers', () => {
  it('parses IPv6 forms', () => {
    expect(parseIPv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIPv6('::ffff:1.2.3.4')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x102, 0x304]);
    expect(parseIPv6('1:2:3:4:5:6:7:8')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(parseIPv6('1::2::3')).toBeNull();
    expect(parseIPv6('zz::1')).toBeNull();
  });
  it('classifies boundaries', () => {
    expect(isBlockedIPv4([172, 16, 0, 0])).toBe(true);
    expect(isBlockedIPv4([172, 31, 255, 255])).toBe(true);
    expect(isBlockedIPv4([172, 32, 0, 0])).toBe(false);
    expect(isBlockedIPv6([0x2606, 0x2800, 0x220, 1, 0, 0, 0, 1])).toBe(false);
  });
});

// TID-036 AC1: reserved and private-use names (spec §10.6 rule 3).
describe('reserved and private-use host names are refused without calling fetch (TID-036 AC1)', () => {
  const NAMES = [
    'printer.lan',
    'nas.localdomain',
    'wiki.corp',
    'hr.intranet',
    'a.test',
    'a.invalid',
    'a.example',
    'router.home',
    'x.private',
  ];
  const forms = NAMES.flatMap((n) => [n, n.toUpperCase(), `${n}.`, `${n.toUpperCase()}.`]);

  it.each(forms)('http://%s/ is blocked_address', async (host) => {
    const f = createFakeFetch();
    for (const scheme of ['http', 'https']) {
      const res = await safeFetch(`${scheme}://${host}/feed.xml`, {
        fetch: f.fetch,
        appOrigin: APP_ORIGIN,
      });
      expect(res).toMatchObject({ kind: 'error', code: 'blocked_address' });
    }
    expect(f.calls).toHaveLength(0);
  });

  it('refuses deeper names under a reserved suffix', () => {
    for (const h of ['a.b.lan', 'a.b.c.private', 'deep.sub.home', 'x.y.example']) {
      expect(checkUrl(`http://${h}/`, APP_ORIGIN, []).ok).toBe(false);
    }
  });

  it('does not refuse public names that merely contain or resemble a reserved label', () => {
    for (const h of [
      'example.com',
      'lan.example.com',
      'mylan.com',
      'test.com',
      'testing.dev',
      'home.com',
      'myhome.net',
      'corporate.com',
      'private.org',
      'invalid.co.uk',
      'intranet.io',
    ]) {
      expect(checkUrl(`http://${h}/`, APP_ORIGIN, []).ok, h).toBe(true);
    }
  });
});

// TID-036 AC2: every range in the IANA IPv4 and IPv6 Special-Purpose Address Registries that is
// not globally reachable, with addresses inside and one just outside.
//
// Checked against https://www.iana.org/assignments/iana-ipv4-special-registry/ and
// https://www.iana.org/assignments/iana-ipv6-special-registry/ (the -1.csv files, "Globally
// Reachable" column) on 2026-11-28. Both CSVs were last modified 2026-10-13. Re-check when this
// file is next touched; the date lives here so a stale table is visible.
//
// `outsideBlocked` is set where the neighbouring address is itself refused, either because a
// different reserved range sits next to it or because the guard only accepts 2000::/3.
interface RangeRow {
  range: string;
  inside: string[];
  outside: string;
  outsideBlocked?: true;
}

const IPV4_RANGES: RangeRow[] = [
  { range: '0.0.0.0/8 and 0.0.0.0/32', inside: ['0.0.0.0', '0.255.255.255'], outside: '1.0.0.0' },
  { range: '10.0.0.0/8', inside: ['10.0.0.0', '10.255.255.255'], outside: '11.0.0.0' },
  { range: '100.64.0.0/10', inside: ['100.64.0.0', '100.127.255.255'], outside: '100.128.0.0' },
  { range: '127.0.0.0/8', inside: ['127.0.0.1', '127.255.255.255'], outside: '128.0.0.0' },
  { range: '169.254.0.0/16', inside: ['169.254.0.0', '169.254.169.254'], outside: '169.255.0.0' },
  { range: '172.16.0.0/12', inside: ['172.16.0.0', '172.31.255.255'], outside: '172.32.0.0' },
  // Includes 192.0.0.0/29, 192.0.0.8/32 and 192.0.0.170/32 + 171/32. 192.0.0.9 and .10 are
  // globally reachable anycast addresses; we refuse the whole /24 (stricter, nothing to fetch there).
  {
    range: '192.0.0.0/24',
    inside: ['192.0.0.0', '192.0.0.8', '192.0.0.170', '192.0.0.171', '192.0.0.255'],
    outside: '192.0.1.0',
  },
  { range: '192.0.2.0/24', inside: ['192.0.2.0', '192.0.2.255'], outside: '192.0.3.0' },
  { range: '192.88.99.2/32', inside: ['192.88.99.2'], outside: '192.88.99.3' },
  { range: '192.168.0.0/16', inside: ['192.168.0.0', '192.168.255.255'], outside: '192.169.0.0' },
  { range: '198.18.0.0/15', inside: ['198.18.0.0', '198.19.255.255'], outside: '198.20.0.0' },
  {
    range: '198.51.100.0/24',
    inside: ['198.51.100.0', '198.51.100.255'],
    outside: '198.51.101.0',
  },
  { range: '203.0.113.0/24', inside: ['203.0.113.0', '203.0.113.255'], outside: '203.0.114.0' },
  {
    range: '240.0.0.0/4',
    inside: ['240.0.0.0', '255.255.255.254'],
    outside: '239.255.255.255',
    outsideBlocked: true, // multicast
  },
  {
    range: '255.255.255.255/32',
    inside: ['255.255.255.255'],
    outside: '255.255.255.254',
    outsideBlocked: true, // 240.0.0.0/4
  },
  // Not in the registry but refused by spec §10.6 rule 3.
  {
    range: '224.0.0.0/4 (multicast)',
    inside: ['224.0.0.1', '239.255.255.255'],
    outside: '223.255.255.255',
  },
];

const IPV6_RANGES: RangeRow[] = [
  // ::/96 is judged by the embedded IPv4 address, so the neighbours are 0.0.0.x and blocked too.
  { range: '::1/128', inside: ['::1'], outside: '::2', outsideBlocked: true },
  { range: '::/128', inside: ['::'], outside: '::1', outsideBlocked: true },
  // Judged by the embedded IPv4 address (spec §10.6), so only the private-embedded forms are in.
  {
    range: '::ffff:0:0/96 (embedded private IPv4)',
    inside: ['::ffff:a00:1', '::ffff:7f00:1', '::ffff:c0a8:1', '::ffff:a9fe:a9fe', '::ffff:0:0'],
    outside: '::fffe:0:1',
    outsideBlocked: true,
  },
  {
    range: '64:ff9b:1::/48',
    inside: ['64:ff9b:1::', '64:ff9b:1:ffff:ffff:ffff:ffff:ffff'],
    outside: '64:ff9b:2::',
    outsideBlocked: true,
  },
  {
    range: '100::/64',
    inside: ['100::', '100::ffff:ffff:ffff:ffff'],
    outside: '100:0:0:2::',
    outsideBlocked: true,
  },
  {
    range: '100:0:0:1::/64',
    inside: ['100:0:0:1::', '100:0:0:1:ffff:ffff:ffff:ffff'],
    outside: '100:0:0:2::',
    outsideBlocked: true,
  },
  // Includes 2001::/32 Teredo and 2001:2::/48 benchmarking. The registry marks 2001:1::1-3,
  // 2001:3::/32, 2001:4:112::/48, 2001:20::/28 and 2001:30::/28 globally reachable; the story
  // refuses the whole /23, which is stricter.
  {
    range: '2001::/23',
    inside: [
      '2001::',
      '2001::1',
      '2001:1::1',
      '2001:2::1',
      '2001:3::1',
      '2001:4:112::1',
      '2001:10::1',
      '2001:20::1',
      '2001:30::1',
      '2001:1ff:ffff:ffff:ffff:ffff:ffff:ffff',
    ],
    outside: '2001:200::',
  },
  {
    range: '2001:db8::/32',
    inside: ['2001:db8::', '2001:db8:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: '2001:db9::',
  },
  {
    range: '2002::/16 (6to4, embedded private IPv4)',
    inside: ['2002:a00:1::', '2002:7f00:1::'],
    outside: '2003::',
  },
  {
    range: '3fff::/20',
    inside: ['3fff::', '3fff::1', '3fff:fff::1', '3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: '3fff:1000::',
  },
  {
    range: '5f00::/16',
    inside: ['5f00::', '5f00:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: '5f01::',
    outsideBlocked: true,
  },
  {
    range: 'fc00::/7',
    inside: ['fc00::1', 'fd00::1', 'fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: 'fe00::',
    outsideBlocked: true,
  },
  {
    range: 'fe80::/10',
    inside: ['fe80::1', 'febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff'],
    outside: 'fec0::',
    outsideBlocked: true,
  },
  // Not in the registry but refused by spec §10.6 rule 3.
  {
    range: 'ff00::/8 (multicast)',
    inside: ['ff02::1', 'ffff::1'],
    outside: 'feff::1',
    outsideBlocked: true,
  },
  {
    range: 'fd00:ec2::254 (cloud metadata)',
    inside: ['fd00:ec2::254'],
    outside: 'fd00:ec2::255',
    outsideBlocked: true,
  },
];

const allowed = (ip: string): boolean => {
  const host = ip.includes(':') ? `[${ip}]` : ip;
  return checkUrl(`http://${host}/`, APP_ORIGIN, []).ok;
};

describe('IANA special-purpose registries (TID-036 AC2, checked 2026-11-28)', () => {
  describe.each([
    ['IPv4', IPV4_RANGES],
    ['IPv6', IPV6_RANGES],
  ])('%s ranges that are not globally reachable', (_family, rows) => {
    it.each(rows.flatMap((r) => r.inside.map((ip) => [r.range, ip] as const)))(
      '%s: %s is refused',
      (_range, ip) => {
        expect(allowed(ip)).toBe(false);
      },
    );

    it.each(rows.map((r) => [r.range, r.outside, r.outsideBlocked ?? false] as const))(
      '%s: the address just outside (%s) is blocked: %s',
      (_range, ip, blocked) => {
        expect(allowed(ip)).toBe(!blocked);
      },
    );
  });

  it('keeps globally reachable addresses working', () => {
    for (const ip of [
      '8.8.8.8',
      '1.1.1.1',
      '93.184.216.34',
      '192.31.196.1', // AS112-v4
      '192.52.193.1', // AMT
      '192.175.48.1', // direct delegation AS112
      '192.88.99.1', // deprecated 6to4 relay anycast; the registry leaves it blank
      '2001:4860:4860::8888',
      '2606:4700:4700::1111',
      '2a00:1450:4009:81f::200e',
      '2002:808:808::', // 6to4 with a public embedded IPv4
      '::ffff:808:808', // IPv4-mapped public address
    ]) {
      expect(allowed(ip), ip).toBe(true);
    }
  });

  it('refuses the story examples through safeFetch without calling fetch', async () => {
    const f = createFakeFetch();
    for (const host of [
      '[2001:2::1]',
      '[2001:20::1]',
      '[2001:1ff::1]',
      '[3fff::1]',
      '[3fff:fff::1]',
      '192.88.99.2',
    ]) {
      const res = await safeFetch(`http://${host}/`, { fetch: f.fetch, appOrigin: APP_ORIGIN });
      expect(res, host).toMatchObject({ kind: 'error', code: 'blocked_address' });
    }
    expect(f.calls).toHaveLength(0);
    const ok = createFakeFetch();
    ok.route(/./, { body: 'x' });
    const res = await safeFetch('http://[2001:4860:4860::8888]/', {
      fetch: ok.fetch,
      appOrigin: APP_ORIGIN,
    });
    expect(res.kind).toBe('ok');
  });
});
