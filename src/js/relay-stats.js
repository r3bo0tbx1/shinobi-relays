function relayBlogOrigin(hostname) {
    const mirrors = [
        'brokenbotqk7v7y3xpvr6ik7rofivu2dsr5rpkx6xons45reksaykuad.onion',
        'brokenbotcukepazwp3zhgxhh5jdklnm4kyxqduqrk5gxmh3xcmt7oad.onion',
    ];
    const blog = mirrors.find(host => hostname === 'relays.' + host);
    return blog ? 'http://' + blog : 'https://brokenbot.net';
}

function relayBlogLinks(hostname) {
    const origin = relayBlogOrigin(hostname);
    return {
        article: origin + '/shinobi-utsusemi/',
        donate: origin + '/donate/',
    };
}

function relayIncident(relay, { hostname = globalThis.location?.hostname, noJS = false } = {}) {
    if (relay.kind !== 'public' || !relay.incidentPost) return null;
    const match = /^\d{4}\/\d{2}\/\d{2}\/([a-z0-9-]+)$/.exec(relay.incidentPost);
    if (!match) return null;
    return {
        label: 'Why ' + relay.name + ' went offline',
        href: noJS ? 'https://brokenbotnet.com/nojs/' + relay.incidentPost + '/'
            : relayBlogOrigin(hostname) + '/' + match[1] + '/',
    };
}

const blogLinks = relayBlogLinks(globalThis.location?.hostname);

const platformProjects = new Map([
    ['Linux', 'https://www.kernel.org/'],
    ['OpenBSD', 'https://www.openbsd.org/'],
    ['FreeBSD', 'https://www.freebsd.org/'],
    ['QNX', 'https://qnx.software/en'],
    ['Redox', 'https://www.redox-os.org/'],
    ['NuttX', 'https://nuttx.apache.org/'],
    ['NetBSD', 'https://www.netbsd.org/'],
    ['MidnightBSD', 'https://www.midnightbsd.org/'],
    ['DragonFlyBSD', 'https://www.dragonflybsd.org/'],
    ['SunOS', 'https://omnios.org/'],
    ['ShinobiUtsusemi', blogLinks.article],
    ['Sortix', 'https://sortix.org/'],
    ['GNU', 'https://www.gnu.org/software/hurd/hurd.html'],
    ['SerenityOS', 'https://serenityos.org/'],
    ['Haiku', 'https://www.haiku-os.org/'],
]);

function relayFragment(relay) {
    const fp = String(relay.fingerprint || '');
    if (/^[a-f0-9]{40}$/i.test(fp)) return fp.slice(0, 8).toUpperCase();
    return 'relay-' + relay.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
}

function relayFromHash(inventory, hash) {
    const id = hash.slice(1).toLowerCase();
    if (!/^[a-f0-9]{4,40}$/.test(id)) return undefined;
    const matches = inventory.filter(r => r.fingerprint?.toLowerCase().startsWith(id));
    return matches.length === 1 ? matches[0] : undefined;
}

function torPlatformName(relay) {
    return String(relay.torPlatform || relay.os || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

function summarizeRelayInventory(relays) {
    const bridges = relays.filter(relay => relay.kind === 'bridge');
    const publicRelays = relays.filter(relay => relay.kind === 'public');
    const unique = values => new Set(values.filter(Boolean)).size;
    return {
        total: relays.length,
        bridges: bridges.length,
        public: publicRelays.length,
        middles: publicRelays.filter(relay => relay.type === 'middle').length,
        exits: publicRelays.filter(relay => relay.type === 'exit').length,
        countries: unique(publicRelays.map(relay => relay.country)),
        platforms: unique(publicRelays.map(torPlatformName)),
        asns: unique(publicRelays.map(relay => relay.asn)),
        types: unique(relays.map(relay => relay.kind === 'bridge' ? 'bridge' : relay.type)),
        ipv6: relays.filter(relay => relay.kind === 'bridge' || relay.ipv6).length,
        upcoming: relays.filter(relay => relay.comingSoon).length,
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { relayBlogLinks, relayIncident, summarizeRelayInventory, torPlatformName, platformProjects, relayFragment, relayFromHash };
}
