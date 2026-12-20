const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { point, camera, landDots } = require('../src/js/relay-globe.js');
const inventory = require('../src/data/relays.json');
const { relayMapRegions, relayMapLocations, relayMapRegion, relayMapPosition, fitRelayMap } = require('../src/js/relay-map.js');

const publicRelay = coordinates => ({ kind: 'public', coordinates });

function assertFits(relays) {
    const camera = fitRelayMap(relays);
    const halfWidth = 600 / camera.zoom, halfHeight = 242 / camera.zoom;
    assert.ok(Number.isFinite(camera.zoom) && camera.zoom >= 1 && camera.zoom <= 3.2);
    assert.ok(camera.x >= halfWidth && camera.x <= 1200 - halfWidth);
    assert.ok(camera.y >= halfHeight && camera.y <= 484 - halfHeight);
    for (const relay of relayMapLocations(relays)) {
        const point = relayMapPosition(relay);
        assert.ok(Math.abs(point.x - camera.x) <= halfWidth + 1e-8);
        assert.ok(Math.abs(point.y - camera.y) <= halfHeight + 1e-8);
    }
}

test('map helpers exclude private bridges and invalid or out-of-extent locations', () => {
    const rejected = [
        { kind: 'bridge', coordinates: [40, 20] },
        ...[undefined, [], [0], [0, 0, 0], [NaN, 0], [0, Infinity], ['0', 0], [-61, 0], [86, 0], [0, 181], [0, -181]].map(publicRelay),
    ];
    assert.deepEqual(relayMapLocations(rejected), []);
    for (const relay of rejected) assert.equal(relayMapRegion(relay), 'unmapped');
    assert.deepEqual(fitRelayMap(rejected), { x: 600, y: 242, zoom: 1 });
});

test('each published public location belongs to exactly one region view', () => {
    const publicRelays = inventory.filter(relay => relay.kind === 'public');
    assert.equal(relayMapLocations(inventory).length, publicRelays.length);
    const regions = relayMapRegions.filter(region => region.id !== 'world');
    assert.deepEqual(regions.map(region => region.id), ['americas', 'africa', 'asia-oceania']);
    const members = regions.flatMap(region => publicRelays.filter(relay => relayMapRegion(relay) === region.id));
    assert.deepEqual(members.map(relay => relay.name).sort(), publicRelays.map(relay => relay.name).sort());
    for (const [name, region] of [['Kondoru', 'americas'], ['Kuma', 'asia-oceania'], ['Okami', 'asia-oceania'], ['Shishi', 'africa'], ['Mamori', 'asia-oceania'], ['Hishoken', 'asia-oceania']]) {
        assert.equal(relayMapRegion(publicRelays.find(relay => relay.name === name)), region);
    }
    for (const region of regions) assertFits(publicRelays.filter(relay => relayMapRegion(relay) === region.id));
});

test('camera fits contain all selected cities and remain inside the map', () => {
    assert.deepEqual(fitRelayMap([]), { x: 600, y: 242, zoom: 1 });
    assertFits(inventory);
    for (const relay of relayMapLocations(inventory)) assertFits([relay]);
    const corners = [[85, -180], [85, 180], [-60, -180], [-60, 180]].map(publicRelay);
    assertFits(corners);
    for (const corner of corners) assertFits([corner]);
    assertFits([publicRelay([35.68, 139.69]), publicRelay([34.69, 135.5])]);
    assert.deepEqual(relayMapPosition(publicRelay([85, -180])), { x: 0, y: 0 });
    assert.deepEqual(relayMapPosition(publicRelay([-60, 180])), { x: 1200, y: 484 });
});

test('the globe centres each public city and hides its antipode', () => {
    for (const { coordinates: [lat, lon] } of relayMapLocations(inventory)) {
        const project = camera(lat, lon);
        const [x, y, z] = project(point(lat, lon));
        assert.ok(Math.hypot(x, y) < 1e-9 && z > 0.99999);
        assert.ok(project(point(-lat, lon + 180))[2] < 0);
        assert.ok(project(point(lat, lon + 1))[0] > 0);
        assert.ok(project(point(lat + 1, lon))[1] < 0);
    }
});

test('the bundled coastline projects land and open water in the correct hemispheres', () => {
    const svg = fs.readFileSync(require.resolve('../src/maps/world-land.svg'), 'utf8');
    const dots = landDots(svg.match(/\sd="(M[^"]+)"/)[1]);
    function nearLand(lat, lon) {
        const project = camera(lat, lon);
        return dots.some(dot => project(dot)[2] > Math.cos(2 * Math.PI / 180));
    }
    assert.ok(nearLand(42, 105));
    assert.ok(nearLand(-24, 132));
    assert.ok(nearLand(40, -101));
    assert.ok(!nearLand(0, -140));
});
