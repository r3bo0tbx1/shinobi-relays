const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { publicLocations, locationCSS, renderAtlas, renderFamilies } = require('../scripts/explorer-build.js');
const relays = [
    { kind: 'bridge', name: 'SecretBridge', location: 'Private location', coordinates: [10, 20], fingerprint: 'PRIVATE_HASH' },
    { kind: 'public', name: 'Kondoru', location: 'Santiago, Chile', coordinates: [-33.45, -70.67], comingSoon: true },
    { kind: 'public', name: 'NoCoordinates', location: 'Public city' },
];

test('every public relay platform has a distinct local icon in the shared stylesheet', () => {
    const inventory = require('../src/data/relays.json');
    const cssDir = path.resolve(__dirname, '../src/css');
    const css = fs.readFileSync(path.join(cssDir, 'relay-explorer.css'), 'utf8');
    const { torPlatformName } = require('../src/js/relay-stats.js');
    const platforms = new Set(inventory.filter(r => r.kind === 'public').map(torPlatformName));
    const icons = new Set();
    for (const name of platforms) {
        const rule = css.split(`.platform-chip[data-platform="${name}"]`)[1]?.split('}')[0];
        const icon = rule?.match(/--platform-mark:\s*url\("([^"]+)"\)/)?.[1];
        assert.ok(icon?.startsWith('../icons/platforms/'), `Missing local icon for ${name}`);
        const svg = fs.readFileSync(path.resolve(cssDir, icon), 'utf8');
        assert.match(svg, /<svg\b/);
        icons.add(svg);
    }
    assert.equal(icons.size, platforms.size);
});

test('atlas includes public locations and never maps bridge metadata', () => {
    assert.deepEqual(publicLocations(relays).map(relay => relay.name), ['Kondoru']);
    for (const mode of [true, false]) {
        const html = renderAtlas(relays, mode);
        assert.ok(html.includes('Coming soon'));
        assert.ok(!/SecretBridge|Private location|PRIVATE_HASH/.test(html));
        assert.equal(html.includes('<svg'), mode);
    }
});

test('invalid coordinates and locations outside the map extent do not produce pins', () => {
    const malformed = [[Infinity, 0], ['0', 0], [-80, 0], [0, 181], [90, 0], [0]];
    assert.deepEqual(publicLocations(malformed.map(coordinates => ({ kind: 'public', coordinates }))), []);
});

test('map coordinates are generated as CSS without inline styles', () => {
    assert.match(locationCSS(relays), /^\.place-kondoru\{left:30\.369%;top:81\.690%\}/);
    assert.ok(!renderAtlas(relays, false).includes('style='));
});

test('untrusted relay metadata cannot inject markup into map pins', () => {
    const html = renderAtlas([{ kind: 'public', name: 'Test"><img src=x onerror=alert(1)>', location: '<img src=x onerror=alert(1)>', coordinates: [0, 0] }], false);
    assert.ok(html.includes('place-test-img-src-x-onerror-alert-1'));
    assert.ok(!/<img src=x|onerror=/.test(html));
});

test('family panels use the existing published IDs and only interactive mode has copy buttons', () => {
    const root = path.resolve(__dirname, '..');
    const live = renderFamilies(root, true);
    const staticPage = renderFamilies(root, false);
    assert.equal((live.match(/data-copy=/g) || []).length, 2);
    assert.ok(!staticPage.includes('<button'));
    assert.ok(staticPage.includes('Public relay family'));
    assert.ok(staticPage.includes('Bridge family'));
});

test('family identities are embedded once in the contact section of both templates', () => {
    for (const file of ['index.html', 'templates/nojs.html']) {
        const html = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
        assert.ok(!html.includes('family-panel'));
        assert.equal((html.match(/<!-- RELAY_FAMILIES -->/g) || []).length, 1);
        const contact = html.slice(html.indexOf('id="contact"'));
        assert.ok(contact.indexOf('id="relay-family"') > 0);
        assert.ok(contact.indexOf('id="relay-family"') < contact.indexOf('</section>'));
        assert.ok(!contact.includes('href=".well-known/tor-relay/ed25519-family-id.txt"'));
    }
});
