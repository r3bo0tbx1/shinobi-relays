        let relays = [];
        const counterTimers = new WeakMap();
        const copyStates = new WeakMap();
        let copyFeedbackTimer;

        async function loadRelayData() {
            const configuredVersion = document.querySelector('meta[name="shinobi-relay-data-version"]')?.content || '';
            const version = /^[a-f0-9]{12}$/i.test(configuredVersion) ? `?v=${configuredVersion}` : '';
            const response = await fetch(`src/data/relays.json${version}`, {
                cache: 'no-cache',
                credentials: 'same-origin'
            });
            if (!response.ok) {
                throw new Error(`Relay data request failed with HTTP ${response.status}`);
            }
            const data = await response.json();
            if (!Array.isArray(data)) {
                throw new TypeError('Relay data must be an array');
            }
            return data;
        }

        const relayRegions = [
            { id: 'asia-oceania', title: '🌏 Asia-Oceania' },
            { id: 'africa', title: '🌍 Africa' },
            { id: 'north-america', title: '🌎 North America' },
            { id: 'south-america', title: '🌎 South America' }
        ];

        const relayTypeBadges = {
            bridge: { iconName: 'git-branch', label: 'Hidden Bridge' },
            guard: { iconName: 'shield', label: 'Guard' },
            middle: { iconName: 'shuffle', label: 'Middle' },
            exit: { iconName: 'door-open', label: 'Exit' }
        };
        const customLucideIcons = {
            Canary: [
                ['path', { d: 'M16 7h.01' }],
                ['path', { d: 'M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20' }],
                ['path', { d: 'm20 7 2 .5-2 .5' }],
                ['path', { d: 'M10 18v3' }],
                ['path', { d: 'M14 17.75V21' }],
                ['path', { d: 'M7 18a6 6 0 0 0 3.84-10.61' }]
            ],
            Onion: [
                ['circle', { cx: '12', cy: '12', r: '2' }],
                ['circle', { cx: '12', cy: '12', r: '6' }],
                ['path', { d: 'M2.8 8.1a10 10 0 1 0 5.3-5.3C5 4 3 2 3 2L2 3s2 2 .8 5.1' }],
                ['path', { d: 'M18 20v2' }],
                ['path', { d: 'm21 21-1.9-1.9' }],
                ['path', { d: 'M22 18h-2' }]
            ]
        };
        const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');

        function prefersReducedMotion() {
            return reducedMotionQuery?.matches === true;
        }

        function refreshIcons() {
            if (window.lucide) {
                window.lucide.createIcons({
                    icons: {
                        ...window.lucide.icons,
                        ...customLucideIcons
                    },
                    attrs: {
                        'aria-hidden': 'true',
                        focusable: 'false'
                    }
                });
            }
        }

        function appendChildren(parent, children) {
            children.flat(Infinity).forEach(child => {
                if (child === null || child === undefined || child === false) return;
                parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
            });
            return parent;
        }

        function createEl(tagName, options = {}, ...children) {
            const el = document.createElement(tagName);
            if (options.className) el.className = options.className;
            if (options.text !== undefined) el.textContent = String(options.text);
            if (options.title !== undefined) el.title = String(options.title);
            if (options.type) el.type = options.type;
            if (options.href) el.href = safeURL(options.href);
            if (options.target) el.target = options.target;
            if (options.rel) el.rel = options.rel;
            if (options.ariaLabel) el.setAttribute('aria-label', String(options.ariaLabel));
            if (options.dataTooltip) el.setAttribute('data-tooltip', String(options.dataTooltip));
            if (options.attrs) {
                Object.entries(options.attrs).forEach(([name, value]) => {
                    if (value !== null && value !== undefined) el.setAttribute(name, String(value));
                });
            }
            if (options.dataset) {
                Object.entries(options.dataset).forEach(([name, value]) => {
                    if (value !== null && value !== undefined) el.dataset[name] = String(value);
                });
            }
            return appendChildren(el, children);
        }

        function fragment(...children) {
            return appendChildren(document.createDocumentFragment(), children);
        }

        function safeClassToken(value = '') {
            return String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
        }

        function safeIconName(value = '') {
            const iconName = String(value).toLowerCase().replace(/[^a-z0-9-]+/g, '');
            return iconName || 'circle';
        }

        function safeURL(value = '') {
            try {
                const url = new URL(String(value), window.location.href);
                if (url.protocol === 'https:' || url.protocol === 'mailto:' || url.origin === window.location.origin ||
                    url.href === blogLinks.article) {
                    return url.href;
                }
            } catch (err) {
                console.warn('Blocked unsafe URL', value, err);
            }
            return '#';
        }

        function safeSelectorValue(value = '') {
            return window.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&');
        }

        function iconNode(name, className = 'row-icon') {
            return createEl('span', { className, attrs: { 'aria-hidden': 'true' } },
                createEl('i', { attrs: { 'data-lucide': safeIconName(name) } })
            );
        }

        function setStatusPill(id, iconName, text) {
            const el = document.getElementById(id);
            if (!el) return;
            el.replaceChildren(iconNode(iconName, 'chip-icon'), document.createTextNode(String(text)));
        }

        function copyButton(value, label) {
            return createEl('button', {
                className: 'copy-btn',
                type: 'button',
                title: `Copy ${label}`,
                ariaLabel: `Copy ${label}`,
                dataset: { copy: value }
            }, iconNode('copy', 'button-icon'));
        }

        function copyValue(value, label, display = value, displayClass = 'copy-text') {
            return createEl('span', { className: 'copy-value' },
                createEl('span', { className: displayClass, title: value }, display instanceof Node ? display : document.createTextNode(String(display))),
                copyButton(value, label)
            );
        }

        function stripLeadingEmoji(value = '') {
            return String(value).replace(/^[^\p{L}\p{N}]+/u, '').trim();
        }

        function platformChip(relay) {
            const name = torPlatformName(relay) || 'Unknown';
            const href = platformProjects.get(name);
            return createEl(href ? 'a' : 'span', {
                className: 'platform-chip',
                dataset: { platform: name },
                title: name,
                ...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}),
                text: name
            });
        }

        function appendIncidentLink(parent, relay) {
            const incident = relayIncident(relay);
            if (!incident) return;
            const link = createEl('a', {
                className: 'incident-link',
                text: incident.label + ' ↗',
                target: '_blank',
                rel: 'noopener noreferrer'
            });
            link.href = incident.href;
            parent.append(link);
        }

        function cardLink(relay, table = false) {
            const url = new URL(location.pathname, location.origin);
            url.hash = relayFragment(relay);
            const label = 'Copy link to Shinobi' + relay.name;
            return createEl('a', {
                className: table ? 'explorer-link card-link-text' : 'relay-copy-line card-link',
                href: url.href, title: label, ariaLabel: label,
                dataset: { copy: url.href }
            }, table ? 'Copy link' : iconNode('link-2', 'button-icon'));
        }

        function bridgeChip(method) {
            return createEl('span', { className: 'bridge-chip', dataset: { method }, text: method });
        }

        function asnChip(asn = '') {
            return createEl('span', { className: 'asn-chip' }, createEl('span', { text: asn || 'N/A' }));
        }

        function relayCopyLine(relay) {
            if (relay.kind === 'bridge') {
                return [`Shinobi${relay.name}`, relay.fingerprint, 'bridge', 'obfs4', stripLeadingEmoji(relay.distribution)].filter(Boolean).join(' ');
            }
            return [`Shinobi${relay.name}`, relay.fingerprint, relay.ipv4 || 'N/A', relay.ipv6 || 'N/A', relay.host || ''].filter(Boolean).join(' ');
        }

        function updateBridgeDistributionSummary(bridges) {
            const summary = document.getElementById('bridgeDistributionSummary');
            if (!summary) return;
            const counts = new Map();
            bridges.forEach(bridge => {
                const method = stripLeadingEmoji(bridge.distribution);
                if (!method) return;
                counts.set(method, (counts.get(method) || 0) + 1);
            });

            const preferredOrder = ['Email', 'HTTPS', 'Telegram', 'Settings'];
            const orderedMethods = [
                ...preferredOrder.filter(method => counts.has(method)),
                ...Array.from(counts.keys()).filter(method => !preferredOrder.includes(method)).sort()
            ];
            const chips = orderedMethods.map(method => {
                return createEl('span', { className: `distribution-chip ${safeClassToken(method)}`, title: `${method} distribution` },
                    bridgeChip(method),
                    createEl('span', { className: 'distribution-count', text: counts.get(method) })
                );
            });
            summary.replaceChildren(...chips);
        }

        function parseOnionooTime(value) {
            if (!value) return null;
            const normalized = String(value).trim().replace(' ', 'T');
            const withTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`;
            const date = new Date(withTimezone);
            return Number.isNaN(date.getTime()) ? null : date;
        }

        function relativeTimeFrom(value) {
            const date = parseOnionooTime(value);
            if (!date) return null;
            const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
            const units = [
                ['year', 31536000],
                ['month', 2592000],
                ['day', 86400],
                ['hour', 3600],
                ['minute', 60]
            ];
            for (const [unit, size] of units) {
                const amount = Math.floor(seconds / size);
                if (amount >= 1) return `${amount} ${unit}${amount === 1 ? '' : 's'} ago`;
            }
            return 'just now';
        }

        function lastSeenTitle(relay) {
            const relative = relativeTimeFrom(relay?.last_seen);
            return relative ? `Last seen: ${relative}` : 'Last seen unavailable from Onionoo.';
        }

        function exactOnionooDate(value) {
            const date = parseOnionooTime(value);
            if (!date) return null;
            return date.toLocaleString([], {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            }).replace(/\s?(am|pm)$/i, match => match.toUpperCase());
        }

        function firstSeenStatusChip(label, title, className = 'age-pending', iconName = 'hourglass') {
            return createEl('span', { className: `stat-chip age-chip ${safeClassToken(className)}`, title },
                iconNode(iconName, 'chip-icon'),
                document.createTextNode(label)
            );
        }

        function firstSeenChip(relay) {
            const relative = relativeTimeFrom(relay?.first_seen);
            if (!relative) return firstSeenStatusChip('Awaiting first_seen', 'Onionoo returned this relay, but first_seen is not available yet.', 'age-pending', 'hourglass');
            const exact = exactOnionooDate(relay.first_seen);
            const title = exact ? `First seen by Onionoo: ${exact}` : 'First seen by Onionoo.';
            return createEl('span', { className: 'stat-chip age-chip', title },
                iconNode('calendar-clock', 'chip-icon'),
                document.createTextNode(`First seen ${relative}`)
            );
        }

        function setAgeState(card, chip) {
            const ageContainer = card?.querySelector('[data-age]');
            if (ageContainer) ageContainer.replaceChildren(...(chip ? [chip] : []));
        }

        function metricsUrl(relay) {
            if (!relay.fingerprint) return '';
            if (relay.kind === 'bridge') return `https://metrics.torproject.org/rs.html#details/${relay.fingerprint}`;
            return `https://metrics.1aeo.com/relay/${relay.fingerprint}/`;
        }

        function relayNameHTML(relay) {
            return fragment(
                'Shinobi',
                createEl('span', { dataTooltip: relay.tooltip },
                    createEl('span', { className: 'tooltip-underline', text: relay.name }),
                    ` ${relay.emoji}`
                )
            );
        }

        function relayDetailTile({ iconName, label, value, className = 'neutral', href = '' }) {
            const content = [
                iconNode(iconName, 'detail-icon'),
                createEl('span', { className: 'detail-copy' },
                    createEl('span', { className: 'detail-label', text: label }),
                    createEl('span', { className: 'detail-value' }, value)
                )
            ];
            if (href) {
                return createEl('a', { className: `relay-detail-tile ${safeClassToken(className)}`, href, target: '_blank', rel: 'noopener noreferrer' }, content);
            }
            return createEl('div', { className: `relay-detail-tile ${safeClassToken(className)}` }, content);
        }

        function relayDetailGrid(relay) {
            return createEl('div', { className: 'relay-detail-grid' },
                relayDetailTile({ iconName: 'radio-tower', label: 'IPv4', value: copyValue(relay.ipv4 || 'N/A', 'IPv4 address'), className: 'ipv4' }),
                relayDetailTile({
                    iconName: 'satellite',
                    label: 'IPv6',
                    value: copyValue(relay.ipv6 || 'N/A', 'IPv6 address'),
                    className: 'ipv6'
                }),
                relayDetailTile({ iconName: 'map-pin', label: 'Location', value: relay.location, className: 'location' }),
                relayDetailTile({ iconName: 'server-cog', label: 'Tor platform', value: platformChip(relay), className: 'platform' }),
                relayDetailTile({ iconName: 'network', label: 'ASN', value: asnChip(relay.asn), className: 'asn' }),
                relayDetailTile({ iconName: 'bar-chart-3', label: 'Metrics', value: relay.fingerprint ? 'View →' : 'Awaiting fingerprint', className: 'metrics', href: metricsUrl(relay) })
            );
        }

        function bridgeCapabilityTile({ iconName, label, value, className = 'identity', href = '' }) {
            const content = [
                iconName ? iconNode(iconName, 'capability-icon') :
                    createEl('span', { className: 'capability-icon', attrs: { 'aria-hidden': 'true' } }),
                createEl('span', { className: 'capability-copy' },
                    createEl('span', { className: 'capability-label', text: label }),
                    createEl('span', { className: 'capability-value', text: value })
                )
            ];
            if (href) {
                return createEl('a', { className: `bridge-capability-tile ${safeClassToken(className)}`, href, target: '_blank', rel: 'noopener noreferrer' }, content);
            }
            return createEl('div', {
                className: `bridge-capability-tile ${safeClassToken(className)}`,
                dataset: iconName ? undefined : { method: value }
            }, content);
        }

        function bridgeCapabilityGrid(relay) {
            return createEl('div', { className: 'bridge-capability-grid' },
                bridgeCapabilityTile({ iconName: 'fingerprint', label: 'Fingerprint', value: 'Hashed', className: 'identity' }),
                bridgeCapabilityTile({ iconName: 'target', label: 'Purpose', value: 'Stealth Entry', className: 'purpose' }),
                bridgeCapabilityTile({ iconName: 'satellite', label: 'IPv6', value: 'Enabled', className: 'enabled' }),
                bridgeCapabilityTile({ label: 'Distribution', value: stripLeadingEmoji(relay.distribution), className: 'distribution' }),
                bridgeCapabilityTile({ label: 'Transport', value: 'obfs4', className: 'transport' }),
                bridgeCapabilityTile({ iconName: 'activity', label: 'Status', value: 'Check →', className: 'status', href: metricsUrl(relay) })
            );
        }

        function regionSummary(regionRelays) {
            const countries = new Set(regionRelays.map(relay => relay.country).filter(Boolean)).size;
            const platforms = new Set(regionRelays.map(torPlatformName).filter(Boolean)).size;
            const asns = new Set(regionRelays.map(relay => relay.asn).filter(Boolean)).size;
            return [
                { iconName: 'map', label: `${countries} countr${countries === 1 ? 'y' : 'ies'}` },
                { iconName: 'cpu', label: `${platforms} platform${platforms === 1 ? '' : 's'}` },
                { iconName: 'network', label: `${asns} ASN${asns === 1 ? '' : 's'}` }
            ].map(item => createEl('span', { className: 'region-summary-chip' }, iconNode(item.iconName, 'chip-icon'), item.label));
        }

        function renderRelayCard(relay) {
            const cardClasses = ['relay-card', relay.type, relay.layout].filter(Boolean).map(safeClassToken).join(' ');
            const relayIndex = relays.indexOf(relay);
            const card = createEl('div', {
                className: cardClasses,
                title: undefined,
                dataset: {
                    fp: relay.fingerprint,
                    relayName: relay.name,
                    country: relay.country || '',
                    location: relay.location || '',
                    asn: relay.asn || '',
                    platform: torPlatformName(relay),
                    relayType: relay.type || '',
                    region: relay.region || '',
                    relayIndex
                }
            });
            card.id = `relay-${safeClassToken(relay.name)}`;
            if (relay.comingSoon) {
                card.dataset.comingSoon = 'true';
                card.classList.add('is-muted');
            }

            const titleSection = createEl('div', { className: 'relay-title-section' },
                createEl('div', { className: 'relay-name' }, relayNameHTML(relay))
            );
            if (relay.host) {
                titleSection.appendChild(createEl('div', { className: 'relay-sub' },
                    createEl('span', { className: 'relay-host', title: relay.host },
                        iconNode('badge-info', 'host-icon'),
                        createEl('span', { className: 'host-text', text: relay.host })
                    )
                ));
            }

            appendIncidentLink(titleSection, relay);

            const badgeMeta = relayTypeBadges[relay.type] || relayTypeBadges.middle;
            const actions = createEl('div', { className: 'relay-actions' },
                createEl('div', { className: 'relay-badges' },
                    createEl('span', { className: `relay-badge ${safeClassToken(relay.type)}` }, iconNode(badgeMeta.iconName, 'chip-icon'), badgeMeta.label)
                ),
                createEl('div', { className: 'card-actions' },
                    cardLink(relay),
                    createEl('button', {
                        className: 'relay-copy-line',
                        type: 'button',
                        title: 'Copy relay line',
                        ariaLabel: 'Copy relay line',
                        dataset: { copy: relayCopyLine(relay) }
                    }, iconNode('copy', 'button-icon'))
                )
            );

            const detail = relay.kind === 'bridge'
                ? bridgeCapabilityGrid(relay)
                : relayDetailGrid(relay);
            card.replaceChildren(
                createEl('div', {
                    className: 'relay-header',
                    attrs: { id: relay.fingerprint ? relayFragment(relay) : null }
                }, titleSection, actions),
                createEl('div', { className: 'relay-flags', attrs: { 'data-flags': '' } },
                    relay.comingSoon ? statusChip('Coming soon', 'planned-chip') : null
                ),
                createEl('div', { className: 'fingerprint', title: relay.fingerprint || 'Awaiting fingerprint' },
                    createEl('span', { className: 'fingerprint-value', text: relay.fingerprint ? relay.fingerprint.match(/.{1,4}/g).join(' ') : 'Awaiting fingerprint' }),
                    relay.fingerprint ? copyButton(relay.fingerprint, 'fingerprint') : null
                ),
                createEl('div', { className: 'relay-age-slot', attrs: { 'data-age': '' } }),
                detail
            );
            return card;
        }

        function renderRelayCards() {
            const bridgeGrid = document.getElementById('bridgeGrid');
            if (bridgeGrid) {
                bridgeGrid.replaceChildren(...relays.filter(relay => relay.kind === 'bridge').map(renderRelayCard));
            }

            const regionContainer = document.getElementById('relayRegionContainer');
            if (regionContainer) {
                const sections = relayRegions.map(region => {
                    const regionRelays = relays.filter(relay => relay.kind === 'public' && relay.region === region.id);
                    const section = createEl('div', { className: `region-section region-${safeClassToken(region.id)}` });
                    section.replaceChildren(
                        createEl('div', { className: 'region-header' },
                            createEl('div', { className: 'region-heading' },
                                createEl('span', { className: 'region-title', text: region.title }),
                                createEl('span', { className: 'region-count', text: regionRelays.length })
                            ),
                            createEl('div', { className: 'region-summary' },
                                createEl('span', { className: 'region-health', dataset: { regionHealth: region.id } }),
                                regionSummary(regionRelays)
                            )
                        ),
                        createEl('div', { className: 'relay-grid' }, regionRelays.map(renderRelayCard))
                    );
                    return section;
                });
                regionContainer.replaceChildren(...sections);
            }
        }

        function syncDerivedCounts() {
            const counts = summarizeRelayInventory(relays);
            const bridges = relays.filter(relay => relay.kind === 'bridge');
            const ready = relays.filter(relay => !relay.comingSoon);
            const readyPublic = ready.filter(relay => relay.kind === 'public');

            const setCount = (id, value, text = value) => {
                const el = document.getElementById(id);
                if (!el) return;
                clearInterval(counterTimers.get(el));
                counterTimers.delete(el);
                el.dataset.count = value;
                el.textContent = el.classList.contains('counted') ? value : text;
            };

            setCount('countryStat', String(counts.countries), '0');
            setCount('relayTypeStat', String(counts.types), '0');
            setCount('ipv6Stat', `${counts.ipv6}/${counts.total}`, `0/${counts.total}`);
            setCount('platformStat', String(counts.platforms), '0');
            setCount('asnStat', String(counts.asns), '0');
            updateBridgeDistributionSummary(bridges);

            const bridgeSectionCount = document.getElementById('bridgeSectionCount');
            if (bridgeSectionCount) bridgeSectionCount.textContent = bridges.length;
            const publicRelaySectionCount = document.getElementById('publicRelaySectionCount');
            if (publicRelaySectionCount) publicRelaySectionCount.textContent = counts.public;
            const bridgeEl = document.getElementById('bridgeCount');
            if (bridgeEl) setStatusPill('bridgeCount', 'git-branch', `${bridges.length} Bridges`);
            const exitEl = document.getElementById('exitCount');
            if (exitEl) setStatusPill('exitCount', 'door-open', `${counts.exits} Exit${counts.exits !== 1 ? 's' : ''}`);

            updateTopologyCounts({
                bridges: ready.filter(relay => relay.kind === 'bridge').length,
                guards: 0,
                middles: readyPublic.filter(relay => relay.type !== 'exit').length,
                exits: readyPublic.filter(relay => relay.type === 'exit').length
            });
        }

        function updateTopologyCounts({ bridges, guards, middles, exits }) {
            const bridgeLabel = document.getElementById('topologyBridgeLabel');
            const guardLabel = document.getElementById('topologyGuardLabel');
            const middleLabel = document.getElementById('topologyMiddleLabel');
            const exitLabel = document.getElementById('topologyExitLabel');

            if (bridgeLabel) bridgeLabel.textContent = `Bridge Entry · ${bridges}`;
            if (guardLabel) guardLabel.textContent = guards > 0 ? `Guard Entry · ${guards}` : 'Guard Entry';
            if (middleLabel) middleLabel.textContent = `Middle Layer · ${middles}`;
            if (exitLabel) exitLabel.textContent = `Exit · ${exits}`;
        }
        const sectionNav = document.getElementById('scrollNav');
        const sectionsButton = sectionNav.querySelector('button');
        const sectionLinks = Array.from(sectionNav.querySelectorAll('a'));
        const closeSections = () => sectionsButton.setAttribute('aria-expanded', 'false');
        sectionsButton.addEventListener('click', () => {
            const open = sectionsButton.getAttribute('aria-expanded') !== 'true';
            sectionsButton.setAttribute('aria-expanded', String(open));
        });
        document.addEventListener('click', event => {
            if (!sectionsButton.contains(event.target)) closeSections();
        });
        sectionNav.addEventListener('focusout', event => {
            if (!sectionNav.contains(event.relatedTarget)) closeSections();
        });
        sectionNav.addEventListener('keydown', event => {
            if (event.key === 'Escape' && sectionsButton.getAttribute('aria-expanded') === 'true') {
                closeSections();
                sectionsButton.focus({ preventScroll: true });
            }
        });

        function updateActiveNav() {
            const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
            let current = sectionLinks[0];
            let latest = -Infinity;
            for (const link of sectionLinks) {
                const section = document.getElementById(link.hash.slice(1));
                if (!section || section.hidden) continue;
                const top = section.getBoundingClientRect().top;
                const selected = location.hash === link.hash;
                if (atBottom && selected && top >= 20 && top < innerHeight) {
                    current = link;
                    break;
                }
                if ((top <= 116 || atBottom) && (top > latest || (top === latest && selected))) {
                    current = link;
                    latest = top;
                }
            }
            if (current.hasAttribute('aria-current')) return;
            sectionNav.querySelector('[aria-current]')?.removeAttribute('aria-current');
            current.setAttribute('aria-current', 'location');
        }

        function setFaqExpanded(item, expanded) {
            if (!item) return;
            item.classList.toggle('active', expanded);
            item.querySelector('.faq-question')?.setAttribute('aria-expanded', String(expanded));
            item.querySelector('.faq-answer')?.setAttribute('aria-hidden', String(!expanded));
        }

        function flagIcon(flag) {
            const map = {
                Guard: 'shield',
                Exit: 'door-open',
                Fast: 'zap',
                Stable: 'target',
                Running: 'circle-check',
                Valid: 'badge-check',
                HSDir: 'folder',
                V2Dir: 'clipboard-list',
                StaleDesc: 'clock-alert'
            };
            return iconNode(map[flag] || 'flag', 'chip-icon');
        }

        function flagClass(flag) {
            return `flag-${String(flag).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        }

        function applyRelayBadges(card, flags) {
            if (!card || card.classList.contains('bridge')) return;
            const header = card.querySelector('.relay-header');
            if (!header) return;

            let badgeWrap = header.querySelector('.relay-badges');
            if (!badgeWrap) {
                badgeWrap = document.createElement('div');
                badgeWrap.className = 'relay-badges';
                header.appendChild(badgeWrap);
            }

            const hasExit = flags.includes('Exit');
            const hasGuard = flags.includes('Guard');
            const badges = [];
            if (hasExit) badges.push({
                iconName: 'door-open',
                label: 'Exit',
                className: 'exit'
            });
            if (hasGuard) badges.push({
                iconName: 'shield',
                label: 'Guard',
                className: 'guard'
            });
            if (badges.length === 0) badges.push({
                iconName: 'shuffle',
                label: 'Middle',
                className: 'middle'
            });

            badgeWrap.replaceChildren(...badges.map(({ iconName, label, className }) =>
                createEl('span', { className: `relay-badge ${safeClassToken(className)}` }, iconNode(iconName, 'chip-icon'), label)
            ));

            card.classList.remove('guard', 'exit', 'middle', 'offline', 'live-guard', 'live-exit', 'live-middle', 'is-muted');
            if (hasExit) card.classList.add('exit', 'live-exit');
            if (hasGuard) card.classList.add('guard', 'live-guard');
            if (!hasExit && !hasGuard) card.classList.add('middle', 'live-middle');
        }

        function flagChip(flag) {
            return createEl('span', { className: `stat-chip flag-chip ${flagClass(flag)}` },
                flagIcon(flag),
                document.createTextNode(` ${String(flag)}`)
            );
        }

        function statusChip(text, className = '', title = '') {
            return createEl('span', { className: `stat-chip flag-chip ${safeClassToken(className)}`.trim(), title }, text);
        }

        function setFlagStatus(container, text, className = '', title = '') {
            if (container) container.replaceChildren(statusChip(text, className, title));
        }

        function loadingSkeleton(sizeClass = 'md') {
            return createEl('span', { className: `loading-skeleton skeleton-${safeClassToken(sizeClass)}` });
        }

        function renderRelayFlags(relay, updatedSet) {
            const fp = relay.fingerprint || relay.hashed_fingerprint;
            if (!fp) return;
            const card = document.querySelector(`[data-fp="${safeSelectorValue(fp)}"]`);
            if (!card) return;
            const container = card.querySelector('[data-flags]');
            if (!container || typeof relay.running !== 'boolean') return;
            updatedSet.add(fp);
            card.classList.remove('lookup-pending', 'offline', 'running', 'is-muted');
            const flags = Array.isArray(relay.flags) ? relay.flags.map(flag => String(flag)) : [];
            const isRunning = relay.running === true;
            const lastSeen = lastSeenTitle(relay);
            setAgeState(card, firstSeenChip(relay));
            if (isRunning) card.classList.add('running');
            if (flags.length === 0 && !isRunning) {
                container.replaceChildren(statusChip('🔴 Temporarily offline', 'offline-chip', lastSeen));
                applyRelayBadges(card, flags);
                card.classList.add('offline', 'is-muted');
                return;
            }
            const displayFlags = flags.filter(flag => isRunning || flag !== 'Running');
            if (isRunning && !displayFlags.includes('Running')) displayFlags.unshift('Running');
            const chips = [];
            if (!isRunning) chips.push(statusChip('🔴 Temporarily offline', 'offline-chip', lastSeen));
            const prominentFlags = new Set(['Running', 'Guard', 'Exit', 'BadExit', 'StaleDesc']);
            chips.push(...displayFlags.filter(flag => prominentFlags.has(flag)).map(flagChip));
            const secondaryFlags = displayFlags.filter(flag => !prominentFlags.has(flag));
            if (secondaryFlags.length) {
                chips.push(createEl('details', { className: 'relay-flag-details' },
                    createEl('summary', { text: `${secondaryFlags.length} more flag${secondaryFlags.length === 1 ? '' : 's'}`, ariaLabel: `More flags for Shinobi${card.dataset.relayName}` }),
                    createEl('div', { className: 'relay-secondary-flags' }, secondaryFlags.map(flagChip))
                ));
            }
            container.replaceChildren(...chips);
            applyRelayBadges(card, flags);
            if (!isRunning) {
                card.classList.add('offline', 'is-muted');
            }
        }

        function formatBandwidth(bytes) {
            if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB/s';
            if (bytes >= 1e6) return (bytes / 1e6).toFixed(2) + ' MB/s';
            if (bytes >= 1e3) return (bytes / 1e3).toFixed(2) + ' KB/s';
            return bytes + ' B/s';
        }

        function updateNetworkHealth(onlineCount, totalCount, pendingCount = 0) {
            const healthEl = document.getElementById('networkHealth');
            if (!healthEl) return;
            const checkedCount = Math.max(totalCount - pendingCount, 0);
            const ratio = checkedCount > 0 ? onlineCount / checkedCount : 0;
            let status, dotClass;
            if (ratio >= 0.9) {
                status = 'Healthy';
                dotClass = 'healthy';
            } else if (ratio >= 0.7) {
                status = 'Degraded';
                dotClass = 'degraded';
            } else {
                status = 'Critical';
                dotClass = 'critical';
            }
            const pendingLabel = pendingCount > 0 ? `, ${pendingCount} pending` : '';
            healthEl.replaceChildren(
                createEl('span', { className: `health-dot ${safeClassToken(dotClass)}` }),
                document.createTextNode(` ${status} (${onlineCount}/${checkedCount}${pendingLabel})`)
            );
            const offlineCount = Math.max(checkedCount - onlineCount, 0);
            healthEl.title = `Running ${onlineCount} · Offline ${offlineCount} · Pending ${pendingCount}. Checked relays are relays returned by Onionoo in this lookup.`;
            healthEl.classList.add('fade-in');
            setTimeout(() => healthEl.classList.remove('fade-in'), 600);
        }

        function regionHealthChip(className, text) {
            return createEl('span', { className: `region-health-chip ${safeClassToken(className)}`, text });
        }

        function updateRegionHealth(state = 'live') {
            document.querySelectorAll('[data-region-health]').forEach(node => {
                const regionId = node.dataset.regionHealth;
                const cards = Array.from(document.querySelectorAll(`#relays .relay-card[data-region="${safeSelectorValue(regionId)}"]:not([data-coming-soon="true"])`));
                if (cards.length === 0) {
                    node.replaceChildren();
                    return;
                }
                if (state === 'loading') {
                    node.replaceChildren(regionHealthChip('loading', 'Checking live'));
                    return;
                }
                if (state === 'unavailable') {
                    node.replaceChildren(regionHealthChip('pending', 'Live unavailable'));
                    return;
                }

                const running = cards.filter(card => card.classList.contains('running')).length;
                const pending = cards.filter(card => card.classList.contains('lookup-pending')).length;
                const offline = cards.filter(card => card.classList.contains('offline')).length;
                if (running + pending + offline === 0) {
                    node.replaceChildren(regionHealthChip('loading', 'Checking live'));
                    return;
                }

                const chips = [regionHealthChip('running', `Running ${running}`)];
                if (offline > 0) chips.push(regionHealthChip('offline', `Offline ${offline}`));
                if (pending > 0) chips.push(regionHealthChip('pending', `Pending ${pending}`));
                node.replaceChildren(...chips);
            });
        }

        async function fetchRelayFlags() {
            const inventoryCounts = summarizeRelayInventory(relays);
            const relayCards = Array.from(document.querySelectorAll('[data-fp]'));
            const activeRelayCards = relayCards.filter(card => card.dataset.comingSoon !== 'true');
            const fingerprints = activeRelayCards.map(el => el.getAttribute('data-fp')?.trim()).filter(Boolean);
            const totalRelayCount = activeRelayCards.length;
            if (fingerprints.length === 0) return;

            const refreshBtn = document.getElementById('refreshBtn');
            if (refreshBtn) {
                refreshBtn.disabled = true;
                refreshBtn.classList.add('spinning');
            }

            const healthEl = document.getElementById('networkHealth');
            const bwEl = document.getElementById('totalBandwidth');
            const timeEl = document.getElementById('lastUpdated');
            const guardEl = document.getElementById('guardCount');
            const middleEl = document.getElementById('middleCount');
            const bridgeEl = document.getElementById('bridgeCount');
            const exitEl = document.getElementById('exitCount');

            if (healthEl) healthEl.replaceChildren(loadingSkeleton('lg'));
            if (bwEl) bwEl.replaceChildren(loadingSkeleton('md'));
            if (timeEl) timeEl.replaceChildren(loadingSkeleton('sm'));
            if (bridgeEl) bridgeEl.replaceChildren(loadingSkeleton('chip'));
            if (guardEl) guardEl.replaceChildren(loadingSkeleton('chip'));
            if (middleEl) middleEl.replaceChildren(loadingSkeleton('chip'));
            if (exitEl) exitEl.replaceChildren(loadingSkeleton('chip'));

            document.querySelectorAll('[data-flags]').forEach(node => {
                setAgeState(node.closest('.relay-card'), firstSeenStatusChip('First seen loading', 'Fetching first_seen from Onionoo.', 'age-loading', 'loader'));
                if (node.closest('[data-coming-soon="true"]')) {
                    setAgeState(node.closest('.relay-card'), '');
                    setFlagStatus(node, 'Coming soon', 'planned-chip');
                    return;
                }
                node.closest('.relay-card')?.classList.remove('lookup-pending');
                node.closest('.relay-card')?.classList.remove('offline', 'running', 'is-muted');
                setFlagStatus(node, 'Loading flags...');
            });
            updateRegionHealth('loading');
            const url = `https://onionoo.torproject.org/details?lookup=${fingerprints.map(fingerprint => encodeURIComponent(fingerprint)).join(',')}`;
            document.dispatchEvent(new CustomEvent('shinobi:status', { detail: { state: 'loading' } }));
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error('Onionoo request failed');
                const data = await res.json();
                const updated = new Set();
                let totalBandwidth = 0;
                let onlineCount = 0;
                let guardCount = 0;
                let middleCount = 0;
                let liveExitCount = 0;
                let pendingLookupCount = 0;
                const allRelays = [...(data.relays || []), ...(data.bridges || [])];
                allRelays.forEach(relay => {
                    renderRelayFlags(relay, updated);
                    const advertisedBandwidth = Number(relay.advertised_bandwidth);
                    if (Number.isFinite(advertisedBandwidth) && advertisedBandwidth > 0) {
                        totalBandwidth += advertisedBandwidth;
                    }
                    if (relay.running) onlineCount++;
                });
                document.querySelectorAll('[data-fp]').forEach(card => {
                    if (card.dataset.comingSoon === 'true') {
                        const container = card.querySelector('[data-flags]');
                        setFlagStatus(container, 'Coming soon', 'planned-chip');
                        setAgeState(card, '');
                        card.classList.remove('lookup-pending', 'offline', 'running');
                        card.classList.add('is-muted');
                        return;
                    }
                    const fp = card.getAttribute('data-fp')?.trim();
                    if (!fp) {
                        const container = card.querySelector('[data-flags]');
                        setFlagStatus(container, 'Pending fingerprint', 'pending-chip');
                        setAgeState(card, firstSeenStatusChip('Awaiting Onionoo', 'This card is missing a fingerprint, so first_seen cannot be queried yet.', 'age-pending', 'hourglass'));
                        card.classList.remove('offline', 'running');
                        card.classList.add('lookup-pending');
                        card.classList.add('is-muted');
                        return;
                    }
                    if (updated.has(fp)) return;
                    const container = card.querySelector('[data-flags]');
                    if (!container) return;
                    setFlagStatus(container, 'Lookup pending', 'pending-chip', 'Configured here but not returned by Onionoo yet. Last seen unavailable from Onionoo.');
                    setAgeState(card, firstSeenStatusChip('Awaiting Onionoo', 'Onionoo has not returned this relay yet, so first_seen is pending.', 'age-pending', 'hourglass'));
                    card.classList.remove('offline', 'running');
                    card.classList.add('lookup-pending');
                    card.classList.add('is-muted');
                    pendingLookupCount++;
                });
                updateRegionHealth();
                const publicRelayCards = Array.from(document.querySelectorAll('#relays .relay-card')).filter(card => card.dataset.comingSoon !== 'true');
                guardCount = publicRelayCards.filter(card => card.classList.contains('guard')).length;
                middleCount = publicRelayCards.filter(card => card.classList.contains('middle')).length;
                liveExitCount = publicRelayCards.filter(card => card.classList.contains('exit')).length;
                const liveBridgeCount = document.querySelectorAll('#bridges .relay-card:not([data-coming-soon="true"])').length;
                updateTopologyCounts({
                    bridges: liveBridgeCount,
                    guards: guardCount,
                    middles: middleCount,
                    exits: liveExitCount
                });
                const bwEl = document.getElementById('totalBandwidth');
                if (bwEl) {
                    bwEl.textContent = formatBandwidth(totalBandwidth);
                    bwEl.classList.add('fade-in');
                    setTimeout(() => bwEl.classList.remove('fade-in'), 600);
                }
                const timeEl = document.getElementById('lastUpdated');
                if (timeEl) {
                    const now = new Date();
                    const localTime = now.toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true
                    }).replace(/\s?(am|pm)$/i, match => match.toUpperCase());
                    timeEl.textContent = `Updated ${localTime}`;
                    const localStamp = now.toLocaleString([], {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: true
                    }).replace(/\s?(am|pm)$/i, match => match.toUpperCase());
                    timeEl.title = `Latest successful Onionoo lookup by this page: ${localStamp}.`;
                    timeEl.classList.add('fade-in');
                    setTimeout(() => timeEl.classList.remove('fade-in'), 600);
                }
                updateNetworkHealth(onlineCount, totalRelayCount, pendingLookupCount);
                const guardEl = document.getElementById('guardCount');
                const middleEl = document.getElementById('middleCount');
                if (guardEl) {
                    setStatusPill('guardCount', 'shield', `${guardCount} Guard${guardCount !== 1 ? 's' : ''}`);
                    guardEl.classList.add('fade-in');
                    setTimeout(() => guardEl.classList.remove('fade-in'), 600);
                }
                if (middleEl) {
                    setStatusPill('middleCount', 'shuffle', `${middleCount} Middle${middleCount !== 1 ? 's' : ''}`);
                    middleEl.classList.add('fade-in');
                    setTimeout(() => middleEl.classList.remove('fade-in'), 600);
                }
                const bridgeEl = document.getElementById('bridgeCount');
                const exitEl = document.getElementById('exitCount');
                if (bridgeEl) {
                    const configuredBridges = inventoryCounts.bridges;
                    setStatusPill('bridgeCount', 'git-branch', `${configuredBridges} Bridge${configuredBridges === 1 ? '' : 's'}`);
                    bridgeEl.classList.add('fade-in');
                    setTimeout(() => bridgeEl.classList.remove('fade-in'), 600);
                }
                if (exitEl) {
                    setStatusPill('exitCount', 'door-open', `${liveExitCount} Exit${liveExitCount !== 1 ? 's' : ''}`);
                    exitEl.classList.add('fade-in');
                    setTimeout(() => exitEl.classList.remove('fade-in'), 600);
                }
                window.applyRelayFilters?.();
                document.dispatchEvent(new CustomEvent('shinobi:status', { detail: { state: 'ready', published: data.relays_published, checked: new Date().toISOString() } }));
                refreshIcons();
                if (refreshBtn) {
                    refreshBtn.disabled = false;
                    refreshBtn.classList.remove('spinning');
                }
            } catch (err) {
                console.warn('Failed to fetch Onionoo flags', err);
                document.dispatchEvent(new CustomEvent('shinobi:status', { detail: { state: 'failed' } }));
                document.querySelectorAll('[data-flags]').forEach(node => {
                    setAgeState(node.closest('.relay-card'), firstSeenStatusChip('First seen unavailable', 'Onionoo lookup failed, so first_seen could not be refreshed.', 'age-unavailable', 'circle-alert'));
                    if (node.closest('[data-coming-soon="true"]')) {
                        setAgeState(node.closest('.relay-card'), '');
                        setFlagStatus(node, 'Coming soon', 'planned-chip');
                        return;
                    }
                    setFlagStatus(node, 'Flag lookup unavailable');
                });
                updateRegionHealth('unavailable');
                if (healthEl) {
                    healthEl.textContent = 'Unavailable';
                    healthEl.removeAttribute('title');
                }
                const bwEl = document.getElementById('totalBandwidth');
                if (bwEl) bwEl.textContent = 'Unavailable';
                const timeEl = document.getElementById('lastUpdated');
                if (timeEl) timeEl.textContent = 'Failed';
                const guardEl = document.getElementById('guardCount');
                const middleEl = document.getElementById('middleCount');
                const bridgeEl = document.getElementById('bridgeCount');
                const exitEl = document.getElementById('exitCount');
                if (guardEl) setStatusPill('guardCount', 'shield', '-- Guards');
                if (middleEl) setStatusPill('middleCount', 'shuffle', '-- Middles');
                if (bridgeEl) setStatusPill('bridgeCount', 'git-branch', `${inventoryCounts.bridges} Bridge${inventoryCounts.bridges === 1 ? '' : 's'}`);
                if (exitEl) setStatusPill('exitCount', 'door-open', `${inventoryCounts.exits} Exit${inventoryCounts.exits === 1 ? '' : 's'}`);
                refreshIcons();
                if (refreshBtn) {
                    refreshBtn.disabled = false;
                    refreshBtn.classList.remove('spinning');
                }
            }
        }
        let scrollFrame;
        function scheduleScrollUpdate() {
            if (scrollFrame) return;
            scrollFrame = requestAnimationFrame(() => {
                updateActiveNav();
                const scrollBtn = document.getElementById('scrollToTop');
                const scrollPosition = window.scrollY + window.innerHeight;
                const bottomThreshold = document.documentElement.scrollHeight - 500;
                scrollBtn?.classList.toggle('visible', scrollPosition >= bottomThreshold);
                scrollFrame = null;
            });
        }
        window.addEventListener('scroll', scheduleScrollUpdate, { passive: true });
        window.addEventListener('resize', scheduleScrollUpdate, { passive: true });
        window.addEventListener('hashchange', updateActiveNav);
        document.addEventListener('shinobi:panel', scheduleScrollUpdate);
        document.getElementById('scrollToTop').addEventListener('click', () => {
            const scrollBtn = document.getElementById('scrollToTop');
            if (!prefersReducedMotion()) {
                scrollBtn.classList.add('rocket-launch');
                setTimeout(() => {
                    scrollBtn.classList.remove('rocket-launch');
                }, 800);
            }
            window.scrollTo({
                top: 0,
                behavior: prefersReducedMotion() ? 'auto' : 'smooth'
            });
        });
        document.addEventListener('DOMContentLoaded', async () => {
            const donate = document.querySelector('a.donation-cta__button');
            if (donate) donate.href = blogLinks.donate;

            try {
                relays = await loadRelayData();
                renderRelayCards();
                syncDerivedCounts();
                document.dispatchEvent(new CustomEvent('shinobi:inventory', { detail: relays }));
                updateRegionHealth('loading');
                fetchRelayFlags();
            } catch (err) {
                console.error('Failed to load relay inventory', err);
                const message = createEl('p', {
                    className: 'no-results',
                    text: 'Relay inventory unavailable. Please try the static no-JavaScript view.'
                });
                const fallback = createEl('a', {
                    className: 'proof-link',
                    text: 'Open static view',
                    href: '/nojs/'
                });
                document.getElementById('bridgeGrid')?.replaceChildren(message.cloneNode(true));
                document.getElementById('relayRegionContainer')?.replaceChildren(message, fallback);
                const health = document.getElementById('networkHealth');
                if (health) health.textContent = 'Inventory unavailable';
            }
            updateActiveNav();
            refreshIcons();

            document.querySelectorAll('a[target="_blank"]').forEach(link => {
                link.setAttribute('rel', 'noopener noreferrer');
            });

            document.querySelectorAll('.faq-question').forEach(button => {
                button.addEventListener('click', () => {
                    const currentItem = button.closest('.faq-item');
                    const shouldExpand = !currentItem?.classList.contains('active');
                    document.querySelectorAll('.faq-item.active').forEach(item => {
                        setFaqExpanded(item, false);
                    });
                    setFaqExpanded(currentItem, shouldExpand);
                });
            });

            document.querySelectorAll('.glossary-group').forEach(group => {
                group.addEventListener('toggle', () => {
                    if (!group.open) return;
                    document.querySelectorAll('.glossary-group').forEach(other => {
                        if (other !== group) other.open = false;
                    });
                });
            });

            document.addEventListener('click', async (event) => {
                const button = event.target.closest('[data-copy]');
                if (!button) return;
                if (button.tagName === 'A') {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                }
                const value = button.dataset.copy || '';
                if (!value) return;

                try {
                    await navigator.clipboard.writeText(value);
                    const previous = copyStates.get(button);
                    if (previous) clearTimeout(previous.timer);
                    const original = previous?.children || Array.from(button.childNodes).map(child => child.cloneNode(true));
                    const hasLabel = original.map(child => child.textContent || '').join('').trim().length > 0;
                    button.classList.add('copied');
                    button.replaceChildren(iconNode('check', 'button-icon'), ...(hasLabel ? [document.createTextNode('Copied')] : []));
                    let feedback = document.getElementById('copyFeedback');
                    if (!feedback) {
                        feedback = createEl('div', { className: 'copy-feedback', attrs: { id: 'copyFeedback', role: 'status', 'aria-live': 'polite' } });
                        document.body.append(feedback);
                    }
                    feedback.textContent = 'Copied to clipboard';
                    feedback.classList.add('is-visible');
                    clearTimeout(copyFeedbackTimer);
                    copyFeedbackTimer = setTimeout(() => feedback.classList.remove('is-visible'), 1600);
                    refreshIcons();
                    const timer = setTimeout(() => {
                        button.classList.remove('copied');
                        button.replaceChildren(...original);
                        copyStates.delete(button);
                        refreshIcons();
                    }, 1600);
                    copyStates.set(button, { children: original, timer });
                } catch (err) {
                    if (button.tagName === 'A') {
                        window.prompt('Copy card link', value);
                    } else {
                        console.warn('Clipboard copy failed', err);
                    }
                }
            });

            if ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 768) {
                document.querySelectorAll('[data-tooltip]').forEach(el => {
                    el.addEventListener('click', (e) => {
                        const wasActive = el.classList.contains('tooltip-active');

                        document.querySelectorAll('[data-tooltip].tooltip-active').forEach(t => {
                            if (t !== el) {
                                t.classList.remove('tooltip-active');
                            }
                        });

                        if (!wasActive) {
                            e.preventDefault();
                            e.stopPropagation();
                            el.classList.add('tooltip-active');

                            el.classList.toggle('p-tooltip', Boolean(el.closest('p') || el.classList.contains('title-tooltip')));
                        } else {
                            el.classList.remove('tooltip-active');
                            el.classList.remove('p-tooltip');
                            el.classList.remove('tooltip-above');
                        }
                    }, {
                        passive: false
                    });
                });

                document.addEventListener('click', (e) => {
                    if (!e.target.closest('[data-tooltip]')) {
                        document.querySelectorAll('[data-tooltip].tooltip-active').forEach(t => {
                            t.classList.remove('tooltip-active');
                        });
                    }
                });

                document.addEventListener('touchstart', (e) => {
                    const activeTooltip = document.querySelector('[data-tooltip].tooltip-active');
                    if (activeTooltip && !e.target.closest('[data-tooltip]')) {
                        document.querySelectorAll('[data-tooltip].tooltip-active').forEach(t => {
                            t.classList.remove('tooltip-active');
                        });
                    }
                });
            }

            const refreshBtn = document.getElementById('refreshBtn');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', async () => {
                    await fetchRelayFlags();
                    document.querySelectorAll('.stat-value[data-count]').forEach(stat => {
                        stat.classList.remove('counted');
                        animateCounter(stat);
                    });
                });
            }

            const searchInput = document.getElementById('relaySearch');
            const searchWrapper = document.getElementById('searchWrapper');
            const searchClear = document.getElementById('searchClear');
            const filterChips = document.querySelectorAll('[data-filter]');
            const sortChips = document.querySelectorAll('[data-sort]');
            let activeFilter = 'all';
            let activeSort = 'region';
            let sortDirection = 1;

            function updateSearchWrapper() {
                if (searchWrapper) {
                    if (searchInput && searchInput.value.length > 0) {
                        searchWrapper.classList.add('has-value');
                    } else {
                        searchWrapper.classList.remove('has-value');
                    }
                }
            }

            function filterRelays() {
                updateSearchWrapper();
                const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
                const relayCards = document.querySelectorAll('#relays .relay-card');
                const regionContainer = document.getElementById('relayRegionContainer');
                const searchFeedback = document.getElementById('searchFeedback');
                let visibleCount = 0;
                const visibleCards = [];

                relayCards.forEach(card => {
                    const name = card.dataset.relayName?.toLowerCase() || '';
                    const country = card.dataset.country?.toLowerCase() || '';
                    const location = card.dataset.location?.toLowerCase() || '';
                    const asn = card.dataset.asn?.toLowerCase() || '';
                    const subName = card.querySelector('.relay-sub')?.textContent.toLowerCase() || '';
                    const cardBody = card.textContent.toLowerCase();
                    const fingerprint = card.getAttribute('data-fp')?.toLowerCase() || '';
                    const cardText = `${name} ${country} ${location} ${asn} ${subName} ${cardBody} ${fingerprint}`;

                    const matchesSearch = !searchTerm || cardText.includes(searchTerm);
                    const cardType = card.classList.contains('guard') ? 'guard' :
                        card.classList.contains('exit') ? 'exit' :
                        card.classList.contains('middle') ? 'middle' : 'middle';
                    const matchesFilter = activeFilter === 'all' || cardType === activeFilter;

                    if (matchesSearch && matchesFilter) {
                        card.classList.remove('hidden');
                        visibleCount++;
                        visibleCards.push(card);
                    } else {
                        card.classList.add('hidden');
                    }
                });

                document.querySelectorAll('#relays .region-section').forEach(section => {
                    const cards = Array.from(section.querySelectorAll('.relay-card'));
                    cards.forEach(card => card.classList.remove('filtered-orphan'));
                    const visible = cards.filter(card => !card.classList.contains('hidden'));
                    if (visible.length % 2 === 1) visible[visible.length - 1].classList.add('filtered-orphan');
                    section.classList.toggle('hidden', visible.length === 0);
                });

                let noResults = regionContainer?.querySelector('.no-results');
                if (visibleCount === 0 && regionContainer) {
                    if (!noResults) {
                        noResults = document.createElement('div');
                        noResults.className = 'no-results';
                        noResults.textContent = '🔍 No relays found matching your search.';
                        regionContainer.appendChild(noResults);
                    }
                } else if (noResults) {
                    noResults.remove();
                }

                if (searchFeedback) {
                    const filtering = Boolean(searchTerm) || activeFilter !== 'all';
                    searchFeedback.replaceChildren();
                    if (filtering) {
                        const count = document.createElement('span');
                        count.textContent = `${visibleCount} matching relay${visibleCount === 1 ? '' : 's'}`;
                        searchFeedback.appendChild(count);
                        visibleCards.slice(0, 3).forEach(card => {
                            const chip = document.createElement('button');
                            chip.type = 'button';
                            chip.className = 'match-chip';
                            chip.textContent = `Shinobi${card.dataset.relayName || ''}`;
                            chip.addEventListener('click', () => {
                                if (!document.getElementById('relayTableRegion')?.hidden) {
                                    document.dispatchEvent(new CustomEvent('shinobi:open-relay', { detail: card.dataset.relayName }));
                                    return;
                                }
                                card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
                                card.classList.add('pulse');
                                setTimeout(() => card.classList.remove('pulse'), 900);
                            });
                            searchFeedback.appendChild(chip);
                        });
                    }
                }
                document.dispatchEvent(new CustomEvent('shinobi:filter'));
            }

            function relayStatusRank(card) {
                if (card.classList.contains('running')) return 0;
                if (card.classList.contains('lookup-pending')) return 2;
                if (card.classList.contains('offline')) return 3;
                return 1;
            }

            function relayTypeRank(card) {
                if (card.classList.contains('guard')) return 0;
                if (card.classList.contains('middle')) return 1;
                if (card.classList.contains('exit')) return 2;
                return 3;
            }

            function compareRelayCards(a, b) {
                const nameA = a.dataset.relayName || '';
                const nameB = b.dataset.relayName || '';
                let comparison;
                if (activeSort === 'country') {
                    comparison = (a.dataset.country || '').localeCompare(b.dataset.country || '') || nameA.localeCompare(nameB);
                } else if (activeSort === 'type') {
                    comparison = relayTypeRank(a) - relayTypeRank(b) || nameA.localeCompare(nameB);
                } else if (activeSort === 'status') {
                    comparison = relayStatusRank(a) - relayStatusRank(b) || nameA.localeCompare(nameB);
                } else if (activeSort === 'name') {
                    comparison = nameA.localeCompare(nameB);
                } else if (activeSort === 'platform' || activeSort === 'asn') {
                    comparison = (a.dataset[activeSort] || '').localeCompare(b.dataset[activeSort] || '', undefined, { numeric: true }) || nameA.localeCompare(nameB);
                } else if (activeSort === 'fingerprint') {
                    comparison = (a.dataset.fp || '').localeCompare(b.dataset.fp || '') || nameA.localeCompare(nameB);
                } else comparison = Number(a.dataset.relayIndex || 0) - Number(b.dataset.relayIndex || 0);
                return comparison * sortDirection;
            }

            function sortRelayCards() {
                document.querySelectorAll('#relays .relay-grid').forEach(grid => {
                    const cards = Array.from(grid.querySelectorAll(':scope > .relay-card'));
                    cards.sort(compareRelayCards).forEach(card => grid.appendChild(card));
                });
            }

            window.applyRelayFilters = () => {
                sortRelayCards();
                filterRelays();
                document.dispatchEvent(new CustomEvent('shinobi:sort-state', { detail: { key: activeSort, direction: sortDirection, compare: compareRelayCards } }));
            };

            document.addEventListener('shinobi:sort', event => {
                const { key, direction } = event.detail || {};
                if (!['name', 'country', 'platform', 'asn', 'status', 'fingerprint'].includes(key)) return;
                activeSort = key;
                sortDirection = direction === -1 ? -1 : 1;
                sortChips.forEach(chip => {
                    const active = chip.dataset.sort === activeSort;
                    chip.classList.toggle('active', active);
                    chip.setAttribute('aria-pressed', String(active));
                });
                window.applyRelayFilters();
            });

            if (searchInput) {
                searchInput.addEventListener('input', filterRelays);
            }

            if (searchClear) {
                searchClear.addEventListener('click', () => {
                    if (searchInput) {
                        searchInput.value = '';
                        filterRelays();
                        searchInput.focus();
                    }
                });
            }

            filterChips.forEach(chip => {
                chip.addEventListener('click', () => {
                    filterChips.forEach(c => {
                        c.classList.remove('active');
                        c.setAttribute('aria-pressed', 'false');
                    });
                    chip.classList.add('active');
                    chip.setAttribute('aria-pressed', 'true');
                    activeFilter = chip.getAttribute('data-filter');
                    window.applyRelayFilters();
                });
            });

            sortChips.forEach(chip => {
                chip.addEventListener('click', () => {
                    sortChips.forEach(c => {
                        c.classList.remove('active');
                        c.setAttribute('aria-pressed', 'false');
                    });
                    chip.classList.add('active');
                    chip.setAttribute('aria-pressed', 'true');
                    activeSort = chip.getAttribute('data-sort') || 'region';
                    sortDirection = 1;
                    window.applyRelayFilters();
                });
            });

            window.applyRelayFilters();
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.glossary-group')) {
                document.querySelectorAll('.glossary-group[open]').forEach(group => { group.open = false; });
            }
            if (!e.target.closest('.faq-item')) {
                document.querySelectorAll('.faq-item.active').forEach(item => setFaqExpanded(item, false));
            }
        });

        function animateCounter(element) {
            const target = element.getAttribute('data-count');
            clearInterval(counterTimers.get(element));
            if (!/^\d+(?:\/\d+)?$/.test(target)) {
                element.textContent = '--';
                return;
            }
            if (prefersReducedMotion()) {
                element.textContent = target;
                return;
            }
            const isRatio = target.includes('/');

            if (isRatio) {
                const [numerator, denominator] = target.split('/');
                let current = 0;
                const end = parseInt(numerator);
                const duration = 1500;
                const increment = end / (duration / 16);

                const timer = setInterval(() => {
                    current += increment;
                    if (current >= end) {
                        element.textContent = target;
                        clearInterval(timer);
                    } else {
                        element.textContent = Math.floor(current) + '/' + denominator;
                    }
                }, 16);
                counterTimers.set(element, timer);
            } else {
                const end = parseInt(target);
                let current = 0;
                const duration = 1500;
                const increment = end / (duration / 16);

                const timer = setInterval(() => {
                    current += increment;
                    if (current >= end) {
                        element.textContent = end;
                        clearInterval(timer);
                    } else {
                        element.textContent = Math.floor(current);
                    }
                }, 16);
                counterTimers.set(element, timer);
            }
        }
        const statsObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting && !entry.target.classList.contains('counted')) {
                    entry.target.classList.add('counted');
                    animateCounter(entry.target);
                }
            });
        }, {
            threshold: 0.5
        });
        document.querySelectorAll('.stat-value[data-count]').forEach(stat => {
            statsObserver.observe(stat);
        });
