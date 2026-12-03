const relayMapRegions = Object.freeze([
    { id: 'world', label: 'World' },
    { id: 'americas', label: 'Americas' },
    { id: 'africa', label: 'Africa' },
    { id: 'asia-oceania', label: 'Asia–Oceania' },
]);

function relayMapLocations(relays) {
    return relays.filter(relay => relay.kind === 'public' && Array.isArray(relay.coordinates)
        && relay.coordinates.length === 2 && relay.coordinates.every(Number.isFinite)
        && relay.coordinates[0] >= -60 && relay.coordinates[0] <= 85 && Math.abs(relay.coordinates[1]) <= 180);
}

function relayMapRegion(relay) {
    if (!relayMapLocations([relay]).length) return 'unmapped';
    if (relay.region === 'africa') return 'africa';
    if (relay.coordinates[1] < -25) return 'americas';
    return 'asia-oceania';
}

function relayMapPosition(relay) {
    return { x: (relay.coordinates[1] + 180) / 360 * 1200, y: (85 - relay.coordinates[0]) / 145 * 484 };
}

function fitRelayMap(relays) {
    const points = relayMapLocations(relays).map(relayMapPosition);
    if (!points.length) return { x: 600, y: 242, zoom: 1 };
    const xs = points.map(point => point.x), ys = points.map(point => point.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const zoom = Math.max(1, Math.min(3.2, 1200 / (right - left + 100), 484 / (bottom - top + 100)));
    const halfWidth = 600 / zoom, halfHeight = 242 / zoom;
    return {
        x: Math.max(halfWidth, Math.min(1200 - halfWidth, (left + right) / 2)),
        y: Math.max(halfHeight, Math.min(484 - halfHeight, (top + bottom) / 2)),
        zoom,
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { relayMapRegions, relayMapLocations, relayMapRegion, relayMapPosition, fitRelayMap };
}
