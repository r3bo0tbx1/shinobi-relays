const { test } = require('node:test');
const assert = require('node:assert/strict');
const { relayBlogLinks, relayIncident, summarizeRelayInventory, relayFragment, relayFromHash, torPlatformName, platformProjects } = require('../src/js/relay-stats.js');

const inventory = [
    { kind: 'bridge', type: 'bridge' },
    { kind: 'public', type: 'middle', name: 'Existing', country: 'Japan', os: '🐧 Linux', asn: 'AS20473', ipv6: '2001:db8::1' },
    { kind: 'public', type: 'middle', name: 'Kondoru', country: 'Chile', os: '🍃 Haiku', asn: 'AS20473', ipv6: '2001:db8::2', fingerprint: '', comingSoon: true },
];

const expected = {
    total: 3, bridges: 1, public: 2, middles: 2, exits: 0,
    countries: 2, platforms: 2, asns: 1, types: 2, ipv6: 3, upcoming: 1,
};

test('Kondoru contributes to every inventory count while awaiting its fingerprint', () => {
    assert.deepEqual(summarizeRelayInventory(inventory), expected);
});

test('making a pending relay ready does not change inventory totals', () => {
    const ready = inventory.map(relay => relay.name === 'Kondoru'
        ? { ...relay, comingSoon: false, fingerprint: 'A'.repeat(40) } : relay);
    assert.deepEqual(summarizeRelayInventory(ready), { ...expected, upcoming: 0 });
});

test('a future relay updates unique dimensions and IPv6 coverage without page edits', () => {
    const future = [...inventory, {
        kind: 'public', type: 'exit', country: 'Test country', os: '🚀 Plan 9',
        asn: 'AS64501', fingerprint: '', comingSoon: true,
    }];
    assert.deepEqual(summarizeRelayInventory(future), {
        ...expected, total: 4, public: 3, exits: 1, countries: 3,
        platforms: 3, asns: 2, types: 3, upcoming: 2,
    });
});

test('a future bridge updates bridge totals and coverage without changing public dimensions', () => {
    assert.deepEqual(summarizeRelayInventory([...inventory, { kind: 'bridge', comingSoon: true }]), {
        ...expected, total: 4, bridges: 2, ipv6: 4, upcoming: 2,
    });
});

test('empty inventory produces zero counts', () => {
    assert.deepEqual(summarizeRelayInventory([]), Object.fromEntries(Object.keys(expected).map(key => [key, 0])));
});

test('MX relay migration adds GNU without removing FreeBSD or changing other totals', () => {
    const current = require('../src/data/relays.json');
    const mx = current.find(relay => relay.host === 'mx-relay.brokenbotnet.com');
    assert.ok(mx);
    assert.equal(mx.os.replace(/^[^\p{L}\p{N}]+/u, '').trim(), 'GNU');
    assert.ok(current.some(relay => relay.kind === 'public' && relay.os.endsWith(' FreeBSD')));
    const previous = current.map(relay => relay === mx ? { ...relay, os: '😈 FreeBSD' } : relay);
    const before = summarizeRelayInventory(previous);
    assert.deepEqual(summarizeRelayInventory(current), { ...before, platforms: before.platforms + 1 });
});

test('Midori keeps its identity and adds SerenityOS while DragonFlyBSD remains represented', () => {
    const current = require('../src/data/relays.json');
    const br = current.find(relay => relay.host === 'br-relay.brokenbotnet.com');
    assert.equal(br.name, 'Midori');
    assert.equal(br.fingerprint, '01DBD999270E5F730AF584BAA89E8328E0F3947F');
    assert.equal(br.os, '☯ SerenityOS');
    assert.ok(current.some(relay => relay.kind === 'public' && relay.os.endsWith(' DragonFlyBSD')));
    const previous = current.map(relay => relay === br ? { ...relay, os: '🐉 DragonFlyBSD' } : relay);
    const before = summarizeRelayInventory(previous);
    assert.deepEqual(summarizeRelayInventory(current), { ...before, platforms: before.platforms + 1 });
});

test('Tor platform names are counted once each with an OS fallback', () => {
    const current = require('../src/data/relays.json');
    const labels = current.filter(r => r.torPlatform);
    assert.deepEqual(Object.fromEntries(labels.map(r => [r.name, r.torPlatform])), {
        Kaede: 'ShinobiUtsusemi', Busouge: 'QNX', Houou: 'Redox', Hasu: 'NuttX', Washi: 'Sortix',
    });
    assert.ok(labels.every(r => r.kind === 'public' && r.os.endsWith(' Linux')));
    assert.equal(summarizeRelayInventory(labels).platforms, 5);
    const hosts = current.map(({ torPlatform, ...relay }) => relay);
    const baseline = summarizeRelayInventory(hosts);
    assert.deepEqual(summarizeRelayInventory(current), { ...baseline, platforms: baseline.platforms + 5 });
});

test('public and bridge links resolve to one card and known platforms have project links', () => {
    const relays = require('../src/data/relays.json');
    for (const relay of relays) {
        if (relay.kind === 'public') assert.match(platformProjects.get(torPlatformName(relay)), /^https:/);
        if (!relay.fingerprint) continue;
        const id = relayFragment(relay);
        assert.match(id, /^[A-F0-9]{8}$/);
        assert.equal(relayFromHash(relays, '#' + id.toLowerCase()), relay);
    }
    const kaede = relayFromHash(relays, '#B05A4E4A');
    assert.equal(kaede.name, 'Kaede');
    assert.equal(platformProjects.get(torPlatformName(kaede)), 'https://brokenbot.net/shinobi-utsusemi/');
});

test('short links must be unique and must leave section anchors alone', () => {
    const a = { fingerprint: 'abcd1234'.padEnd(40, '0') };
    const b = { fingerprint: 'abcd3456'.padEnd(40, '0') };
    assert.equal(relayFromHash([a], '#ABCD'), a);
    assert.equal(relayFromHash([a, b], '#ABCD'), undefined);
    assert.equal(relayFromHash([a], '#abc'), undefined);
    assert.equal(relayFromHash([a], '#relays'), undefined);
});

test('incident links are optional and limited to public relay posts', () => {
    const relay = { kind: 'public', name: 'Example', incidentPost: '2026/12/29/example' };
    assert.equal(relayIncident(relay).href, 'https://brokenbot.net/example/');
    assert.equal(relayIncident(relay, { noJS: true }).href, 'https://brokenbotnet.com/nojs/2026/12/29/example/');
    assert.equal(relayIncident({ ...relay, kind: 'bridge' }), null);
    assert.equal(relayIncident({ ...relay, incidentPost: 'https://example.com/' }), null);
    delete relay.incidentPost;
    assert.equal(relayIncident(relay), null);
});

test('blog links follow only the published relay mirrors', () => {
    const statement = require('node:fs').readFileSync(require.resolve('../onion-mirror.txt'), 'utf8');
    const mirrors = [...statement.matchAll(/^(?:Primary|Fallback):\s+http:\/\/relays\.([a-z2-7]{56}\.onion)\s*$/gm)];
    assert.equal(mirrors.length, 2);
    const publicLinks = { article: 'https://brokenbot.net/shinobi-utsusemi/', donate: 'https://brokenbot.net/donate/' };
    assert.deepEqual(relayBlogLinks('relays.brokenbotnet.com'), publicLinks);
    for (const [, host] of mirrors) {
        assert.deepEqual(relayBlogLinks('relays.' + host), {
            article: 'http://' + host + '/shinobi-utsusemi/',
            donate: 'http://' + host + '/donate/',
        });
        const relay = { kind: 'public', name: 'Example', incidentPost: '2026/12/29/example' };
        assert.equal(relayIncident(relay, { hostname: 'relays.' + host }).href, 'http://' + host + '/example/');
        assert.deepEqual(relayBlogLinks('relays.' + host + '.example'), publicLinks);
    }
});
