(() => {
    let inventory = [];
    let live = { state: 'loading' };
    let selected = [];
    let mapRegion = 'world';
    let restoreMapFocus = true;
    let bridgeSort = { key: '', direction: 1 };
    let tableSort = { key: 'region', direction: 1 };
    let tableComparator;
    const camera = { zoom: 1, x: 600, y: 242 };
    let mapFrame;
    let drag;
    const namespace = 'http://www.w3.org/2000/svg';
    const slug = name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const cardFor = relay => document.getElementById(`relay-${slug(relay.name)}`);
    const node = (tag, text, className) => {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        if (className) element.className = className;
        return element;
    };
    const svgNode = (tag, attributes) => {
        const element = document.createElementNS(namespace, tag);
        for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
        return element;
    };

    function stateFor(relay) {
        if (relay.comingSoon) return { text: 'Coming soon', className: 'planned' };
        if (live.state === 'failed') return { text: 'Live unavailable', className: 'unknown' };
        if (live.state !== 'ready') return { text: 'Checking', className: 'unknown' };
        const card = cardFor(relay);
        if (card?.classList.contains('running')) return { text: 'Running', className: 'running' };
        if (card?.classList.contains('offline')) return { text: 'Offline', className: 'offline' };
        return { text: 'Lookup pending', className: 'unknown' };
    }

    function switchView(group, view, persist = false) {
        const cards = document.getElementById(group === 'bridge' ? 'bridgeGrid' : 'relayRegionContainer');
        const table = document.getElementById(group + 'TableRegion');
        if (!cards || !table) return;
        cards.hidden = view !== 'cards';
        table.hidden = view !== 'table';
        const hint = document.getElementById(group + 'TableHint');
        if (hint) hint.hidden = table.hidden;
        for (const suffix of ['Cards', 'Table']) {
            const button = document.getElementById(group + suffix + 'View');
            const active = view === suffix.toLowerCase();
            button?.classList.toggle('active', active);
            button?.setAttribute('aria-pressed', String(active));
        }
        if (persist) {
            try { localStorage.setItem('shinobi.' + group + '-view', view); } catch (_) {}
        }
    }

    const switcher = document.querySelector('.fleet-switch');
    function showInventory(id, animate = false) {
        if (!switcher || !['relays', 'bridges'].includes(id)) return;
        const target = document.getElementById(id);
        const changed = target.hidden;
        for (const button of switcher.querySelectorAll('button')) {
            const panel = document.getElementById(button.getAttribute('aria-controls'));
            panel.hidden = panel !== target;
            button.setAttribute('aria-pressed', String(panel === target));
        }
        if (changed) document.dispatchEvent(new Event('shinobi:panel'));
        if (changed && animate && target.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            target.animate([
                { transform: 'perspective(1200px) rotateY(' + (id === 'bridges' ? 68 : -68) + 'deg)', opacity: 0.15 },
                { transform: 'perspective(1200px) rotateY(0deg)', opacity: 1 }
            ], { duration: 330, easing: 'ease-out' });
        }
    }

    if (switcher) {
        switcher.hidden = false;
        showInventory(location.hash === '#bridges' ? 'bridges' : 'relays');
        switcher.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
            const id = button.getAttribute('aria-controls');
            showInventory(id, true);
            history.replaceState(null, '', '#' + id);
        }));
        document.addEventListener('click', event => {
            const link = event.target.closest('a[href="#bridges"], a[href="#relays"]');
            if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) showInventory(link.hash.slice(1));
        }, true);
    }

    function openLinkedCard() {
        if (location.hash === '#bridges' || location.hash === '#relays') {
            showInventory(location.hash.slice(1));
            switcher?.scrollIntoView({block: 'start'});
            return;
        }
        const relay = relayFromHash(inventory, location.hash) ||
            inventory.find(item => '#relay-' + slug(item.name) === location.hash.toLowerCase());
        if (relay) openRelay(relay, true);
    }

    function openRelay(relay, linked = false) {
        showInventory(relay.kind === 'bridge' ? 'bridges' : 'relays');
        if (relay.kind === 'bridge') {
            switchView('bridge', 'cards');
        } else {
            const dialog = document.getElementById('atlasDialog');
            if (dialog?.open) {
                restoreMapFocus = false;
                dialog.close();
            }
            const search = document.getElementById('relaySearch');
            if (search) {
                search.value = '';
                search.dispatchEvent(new Event('input', { bubbles: true }));
            }
            document.querySelector('[data-filter="all"]')?.click();
            switchView('relay', 'cards');
        }
        const card = cardFor(relay);
        if (!card) return;
        if (!linked) history.replaceState(null, '', '#' + relayFragment(relay));
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const frame = card.closest('.inventory-frame');
        const tall = frame && card.offsetHeight > frame.clientHeight - 36;
        const behavior = linked || reduced ? 'instant' : 'smooth';
        card.scrollIntoView({ behavior, block: tall ? 'start' : 'center' });
        if (tall) frame.scrollIntoView({ behavior, block: 'center' });
        card.tabIndex = -1;
        card.focus({ preventScroll: true });
        if (!reduced) {
            card.classList.add('pulse');
            setTimeout(() => card.classList.remove('pulse'), 900);
        }
    }

    function renderTable() {
        const byName = new Map(inventory.filter(r => r.kind === 'public').map(r => [r.name, r]));
        const cards = Array.from(document.querySelectorAll('#relays .relay-card:not(.hidden)'));
        if (tableComparator) cards.sort(tableComparator);
        renderRows('relay', cards.map(card => byName.get(card.dataset.relayName)).filter(Boolean));
    }

    function renderBridges() {
        const bridges = inventory.filter(r => r.kind === 'bridge');
        const { key, direction } = bridgeSort;
        if (key) {
            const value = r => key === 'status' ? stateFor(r).text : stripLeadingEmoji(r[key]);
            bridges.sort((a, b) => direction * value(a).localeCompare(value(b)));
        }
        renderRows('bridge', bridges);
    }

    function renderRows(group, entries) {
        const body = document.getElementById(group + 'TableBody');
        if (!body) return;
        const rows = entries.map(relay => {
            const row = node('tr');
            row.dataset.relayName = relay.name;
            const identity = node('th');
            identity.scope = 'row';
            identity.append(node('strong', `Shinobi${relay.name}`));
            if (group === 'bridge') {
                row.append(identity);
                for (const method of [stripLeadingEmoji(relay.distribution), 'obfs4']) {
                    const cell = node('td');
                    cell.append(bridgeChip(method));
                    row.append(cell);
                }
            } else {
                identity.append(node('small', relay.host || ''));
                appendIncidentLink(identity, relay);
                const platform = node('td');
                platform.append(platformChip(relay));
                row.append(identity, node('td', relay.location || 'Unknown'), platform, node('td', relay.asn || 'Pending'));
            }
            const status = stateFor(relay);
            const statusCell = node('td');
            statusCell.append(node('span', status.text, `explorer-status ${status.className}`));
            const fingerprint = node('td');
            const fingerprintContent = node('div', undefined, 'table-fingerprint');
            const fingerprintValue = node('code');
            if (relay.fingerprint) {
                for (const half of relay.fingerprint.match(/.{1,20}/g)) {
                    fingerprintValue.append(node('span', half.match(/.{1,4}/g).join(' ')));
                }
            } else {
                fingerprintValue.textContent = 'Awaiting fingerprint';
            }
            fingerprintContent.append(fingerprintValue);
            if (relay.fingerprint) {
                const copy = node('button', 'Copy', 'table-copy');
                copy.type = 'button';
                copy.dataset.copy = relay.fingerprint;
                copy.setAttribute('aria-label', `Copy Shinobi${relay.name} ${group === 'bridge' ? 'hashed ' : ''}fingerprint`);
                fingerprintContent.append(copy);
            }
            fingerprint.append(fingerprintContent);
            const details = node('td');
            const button = node('button', 'View card ↗', 'explorer-link');
            button.type = 'button';
            button.setAttribute('aria-label', `View Shinobi${relay.name} card`);
            button.addEventListener('click', () => openRelay(relay));
            details.append(button, cardLink(relay, true));
            row.append(statusCell, fingerprint, details);
            return row;
        });
        body.replaceChildren(...rows);
        const empty = document.getElementById(group + 'TableEmpty');
        if (empty) empty.hidden = rows.length !== 0;
    }

    function renderSelection(names) {
        const panel = document.getElementById('relayAtlasSelection');
        if (!panel) return;
        selected = names;
        panel.classList.toggle('is-overview', names.length === 0);
        if (names.length === 0) {
            renderMapOverview(panel);
            markSelected();
            return;
        }
        const relays = names.map(name => inventory.find(relay => relay.name === name)).filter(Boolean);
        const title = relays.length === 1 ? relays[0].location : `${relays.length} nearby public relays`;
        panel.replaceChildren(node('span', 'SELECTED LOCATION', 'explorer-eyebrow'), node('h3', title));
        const back = node('button', '← Map overview', 'explorer-link atlas-back');
        back.type = 'button';
        back.addEventListener('click', () => renderSelection([]));
        panel.append(back);
        for (const relay of relays) {
            const block = node('div', undefined, 'atlas-selected-relay');
            const state = stateFor(relay);
            const button = node('button', 'View relay card ↗', 'explorer-link');
            button.type = 'button';
            button.addEventListener('click', () => openRelay(relay));
            const meta = node('span', undefined, 'atlas-selected-meta');
            meta.append(platformChip(relay), ' · ', relay.asn || 'ASN pending');
            block.append(node('strong', `Shinobi${relay.name} ${relay.emoji || ''}`), node('span', relay.location), meta, node('span', state.text, `explorer-status ${state.className}`), button);
            appendIncidentLink(block, relay);
            panel.append(block);
        }
        markSelected();
    }

    function renderMapOverview(panel) {
        const publicRelays = mapMembers();
        const counts = summarizeRelayInventory(publicRelays);
        const region = relayMapRegions.find(item => item.id === mapRegion);
        panel.replaceChildren(node('span', mapRegion === 'world' ? 'PUBLIC RELAY FOOTPRINT' : region.label.toUpperCase(), 'explorer-eyebrow'), node('h3', `${publicRelays.length} relay${publicRelays.length === 1 ? '' : 's'}. ${counts.countries} countr${counts.countries === 1 ? 'y' : 'ies'}.`));
        const regions = new Map();
        for (const relay of publicRelays) {
            const key = mapRegion === 'world' ? relayMapRegion(relay) : relay.country || 'Location pending';
            regions.set(key, (regions.get(key) || 0) + 1);
        }
        const labels = Object.fromEntries(relayMapRegions.map(item => [item.id, item.label]));
        labels.unmapped = 'Location pending';
        const breakdown = node('div', undefined, 'atlas-region-breakdown');
        for (const [region, count] of regions) {
            const row = node('div', undefined, 'atlas-region-row');
            const meter = node('meter');
            meter.min = 0;
            meter.max = publicRelays.length;
            meter.value = count;
            meter.setAttribute('aria-label', `${labels[region] || region}: ${count} public relays`);
            row.append(node('span', labels[region] || region), node('strong', String(count)), meter);
            breakdown.append(row);
        }
        panel.append(breakdown);
        const upcoming = publicRelays.find(relay => relay.comingSoon);
        if (upcoming) {
            const next = node('div', undefined, 'atlas-next-relay');
            const button = node('button', `Shinobi${upcoming.name} ↗`, 'explorer-link');
            button.type = 'button';
            button.addEventListener('click', () => { renderSelection([upcoming.name]); });
            next.append(node('span', 'NEXT TO JOIN', 'explorer-eyebrow'), button, node('small', upcoming.location));
            panel.append(next);
        }
    }

    function markSelected() {
        document.querySelectorAll('.atlas-marker').forEach(marker => {
            const active = marker.dataset.names.split('|').some(name => selected.includes(name));
            marker.classList.toggle('is-selected', active);
            marker.setAttribute('aria-pressed', String(active));
        });
        updateMapRegions();
    }

    function mapMembers() {
        return inventory.filter(relay => relay.kind === 'public' && (mapRegion === 'world' || relayMapRegion(relay) === mapRegion));
    }

    function updateMapRegions() {
        document.querySelectorAll('[data-map-view]').forEach(button => {
            const active = button.dataset.mapView === mapRegion;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function selectMapRegion(region) {
        if (!relayMapRegions.some(item => item.id === region)) return;
        mapRegion = region;
        Object.assign(camera, region === 'world' ? { zoom: 1, x: 600, y: 242 } : fitRelayMap(mapMembers()));
        renderMap();
        renderSelection([]);
    }

    function focusMapRelays(relays) {
        Object.assign(camera, fitRelayMap(relays));
        renderMap();
        renderSelection(relays.map(relay => relay.name));
    }

    function cameraBounds() {
        const width = 1200 / camera.zoom, height = 484 / camera.zoom;
        camera.x = Math.max(width / 2, Math.min(1200 - width / 2, camera.x));
        camera.y = Math.max(height / 2, Math.min(484 - height / 2, camera.y));
        return { x: camera.x - width / 2, y: camera.y - height / 2, width, height };
    }

    function scheduleMap() {
        cancelAnimationFrame(mapFrame);
        mapFrame = requestAnimationFrame(renderMap);
    }

    function changeZoom(multiplier) {
        if (selected.length && multiplier > 1) {
            const locations = inventory.filter(relay => selected.includes(relay.name) && relay.coordinates);
            if (locations.length) {
                camera.x = locations.reduce((sum, relay) => sum + (relay.coordinates[1] + 180) / 360 * 1200, 0) / locations.length;
                camera.y = locations.reduce((sum, relay) => sum + (85 - relay.coordinates[0]) / 145 * 484, 0) / locations.length;
            }
        }
        camera.zoom = Math.max(1, Math.min(4, camera.zoom * multiplier));
        renderMap();
    }

    function resetMap() {
        selectMapRegion('world');
    }

    function renderMap() {
        const canvas = document.getElementById('relayAtlasCanvas');
        const layer = document.getElementById('relayAtlasMarkers');
        const points = document.getElementById('relayAtlasPoints');
        if (!canvas || !layer || !points || inventory.length === 0) return;
        const focusedMarker = document.activeElement?.closest('.atlas-marker');
        canvas.classList.add('is-enhanced');
        canvas.classList.toggle('is-zoomed', camera.zoom > 1);
        const bounds = cameraBounds();
        layer.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
        const scale = bounds.width / Math.max(canvas.clientWidth, 260);
        const zoomLabel = document.getElementById('atlasZoomLevel');
        const zoomText = `${Math.round(camera.zoom * 100)}%`;
        if (zoomLabel && zoomLabel.textContent !== zoomText) zoomLabel.textContent = zoomText;
        document.getElementById('atlasZoomOut').disabled = camera.zoom <= 1;
        document.getElementById('atlasZoomIn').disabled = camera.zoom >= 4;
        const threshold = 38 * scale;
        const groups = relayMapLocations(mapMembers()).map(relay => ({
            relays: [relay], ...relayMapPosition(relay),
        }));
        let merged = true;
        while (merged) {
            merged = false;
            outer: for (let i = 0; i < groups.length; i++) {
                for (let j = i + 1; j < groups.length; j++) {
                    const a = groups[i], b = groups[j];
                    if (Math.hypot(a.x - b.x, a.y - b.y) < threshold) {
                        const count = a.relays.length + b.relays.length;
                        a.x = (a.x * a.relays.length + b.x * b.relays.length) / count;
                        a.y = (a.y * a.relays.length + b.y * b.relays.length) / count;
                        a.relays.push(...b.relays);
                        groups.splice(j, 1);
                        merged = true;
                        break outer;
                    }
                }
            }
        }
        points.replaceChildren(...groups.map(group => {
            const planned = group.relays.every(relay => relay.comingSoon);
            const running = group.relays.every(relay => stateFor(relay).className === 'running');
            const offline = group.relays.every(relay => stateFor(relay).className === 'offline');
            const visible = group.x >= bounds.x && group.x <= bounds.x + bounds.width && group.y >= bounds.y && group.y <= bounds.y + bounds.height;
            const label = group.relays.length === 1 ? `Shinobi${group.relays[0].name}, ${group.relays[0].location}` : `${group.relays.length} public relays: ${group.relays.map(relay => relay.name).join(', ')}`;
            const marker = svgNode('g', { transform: `translate(${group.x.toFixed(2)} ${group.y.toFixed(2)})`, tabindex: visible ? 0 : -1, role: 'button', class: `atlas-marker${planned ? ' is-planned' : ''}${running ? ' is-running' : ''}${offline ? ' is-offline' : ''}`, 'aria-label': label, 'aria-hidden': String(!visible), 'data-relay-count': group.relays.length, 'data-names': group.relays.map(relay => relay.name).join('|') });
            const title = svgNode('title', {});
            title.textContent = `${label} · ${group.relays.map(relay => stateFor(relay).text).filter((state, index, values) => values.indexOf(state) === index).join(', ')}`;
            const hit = svgNode('circle', { r: (22 * scale).toFixed(2), class: 'atlas-marker-hit' });
            const ring = svgNode('circle', { r: ((group.relays.length > 1 ? 13 : 8) * scale).toFixed(2), class: 'atlas-marker-ring' });
            const dot = svgNode('circle', { r: ((group.relays.length > 1 ? 9 : 4) * scale).toFixed(2), class: 'atlas-marker-dot' });
            marker.append(title, hit, ring, dot);
            if (group.relays.length > 1) {
                const text = svgNode('text', { 'text-anchor': 'middle', dy: '.35em', 'font-size': (10 * scale).toFixed(2) });
                text.textContent = group.relays.length;
                marker.append(text);
            } else {
                const nearRight = group.x > bounds.x + bounds.width * 0.72;
                const caption = svgNode('text', { x: (nearRight ? -15 : 15) * scale, dy: '.35em', 'text-anchor': nearRight ? 'end' : 'start', 'font-size': 11 * scale, class: 'atlas-marker-caption', 'aria-hidden': 'true' });
                caption.textContent = String(group.relays[0].location || group.relays[0].name).split(',')[0];
                marker.append(caption);
            }
            const activate = () => group.relays.length > 1 ? focusMapRelays(group.relays) : renderSelection(group.relays.map(relay => relay.name));
            marker.addEventListener('click', activate);
            marker.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
            });
            return marker;
        }));
        markSelected();
        if (focusedMarker) layer.focus({ preventScroll: true });
    }

    function publicationAge(raw) {
        const published = Date.parse(String(raw).replace(' ', 'T') + 'Z');
        if (!Number.isFinite(published)) return 'time unavailable';
        const minutes = Math.floor(Math.max(0, Date.now() - published) / 60000);
        if (minutes < 1) return 'just published';
        if (minutes < 60) return `${minutes} min old`;
        if (minutes < 1440) return `${Math.floor(minutes / 60)} hr old`;
        const days = Math.floor(minutes / 1440);
        return `${days} day${days === 1 ? '' : 's'} old`;
    }

    function renderFleet() {
        const count = document.getElementById('fleetRunningCount');
        const detail = document.getElementById('fleetRunningDetail');
        const freshness = document.getElementById('fleetDataFreshness');
        if (!count || !detail || !freshness) return;
        const ready = inventory.filter(relay => !relay.comingSoon && relay.fingerprint);
        const checked = ready.filter(relay => ['running', 'offline'].some(value => cardFor(relay)?.classList.contains(value)));
        const running = checked.filter(relay => cardFor(relay)?.classList.contains('running')).length;
        count.dataset.kind = live.state === 'ready' && checked.length ? 'number' : 'label';
        count.textContent = live.state === 'ready' ? (checked.length ? String(running) : 'Unknown') : live.state === 'failed' ? 'Unavailable' : 'Checking';
        detail.textContent = live.state === 'ready' ? `${checked.length} checked · ${ready.length - checked.length} lookup pending` : live.state === 'failed' ? 'Inventory remains available' : 'Awaiting Onionoo';
        freshness.replaceChildren();
        if (live.state === 'ready') {
            freshness.append(document.createTextNode('Network data '));
            const raw = String(live.published || '');
            if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
                const time = node('time', publicationAge(raw));
                time.dateTime = raw.replace(' ', 'T') + 'Z';
                time.dataset.published = raw;
                time.title = `Onionoo publication: ${raw} UTC`;
                const details = node('details', undefined, 'freshness-details');
                details.append(node('summary', 'Exact times'));
                const exact = node('span', `Published ${raw} UTC · Lookup ${new Date(live.checked).toISOString()}`);
                details.append(exact);
                freshness.append(time, details);
            } else freshness.append(document.createTextNode('time unavailable'));
            const checkedAt = new Date(live.checked);
            freshness.append(document.createTextNode(` · Checked ${checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`));
        } else freshness.textContent = live.state === 'failed' ? 'The live lookup failed. Relay details remain available.' : 'Checking live status with Onionoo.';
    }

    for (const group of ['relay', 'bridge']) {
        document.getElementById(group + 'CardsView')?.addEventListener('click', () => switchView(group, 'cards', true));
        document.getElementById(group + 'TableView')?.addEventListener('click', () => switchView(group, 'table', true));
    }
    const bridgeHeaders = document.querySelectorAll('[data-bridge-sort]');
    bridgeHeaders.forEach(button => {
        button.addEventListener('click', () => {
            const key = button.dataset.bridgeSort;
            bridgeSort = { key, direction: bridgeSort.key === key ? -bridgeSort.direction : 1 };
            for (const header of bridgeHeaders) {
                const order = bridgeSort.direction === 1 ? 'ascending' : 'descending';
                header.closest('th').setAttribute('aria-sort', header === button ? order : 'none');
            }
            renderBridges();
        });
    });
    document.querySelectorAll('[data-table-sort]').forEach(button => {
        button.addEventListener('click', () => {
            const key = button.dataset.tableSort;
            document.dispatchEvent(new CustomEvent('shinobi:sort', { detail: { key, direction: tableSort.key === key ? -tableSort.direction : 1 } }));
        });
    });
    document.querySelectorAll('[data-map-view]').forEach(button => button.addEventListener('click', () => selectMapRegion(button.dataset.mapView)));
    window.addEventListener('hashchange', openLinkedCard);
    document.addEventListener('shinobi:inventory', async event => {
        inventory = event.detail;
        renderTable(); renderBridges(); renderMap(); renderFleet(); renderSelection(selected);
        try {
            for (const group of ['relay', 'bridge']) {
                const stored = localStorage.getItem('shinobi.' + group + '-view');
                if (stored === 'cards' || stored === 'table') switchView(group, stored);
            }
        } catch (_) {}
        const initialHash = location.hash;
        if (typeof relayGlobe !== 'undefined') {
            atlas.classList.add('has-globe');
            const ready = await relayGlobe.mount(inventory, openRelay, stateFor).catch(() => false);
            if (!ready) {
                atlas.classList.remove('has-globe');
                atlas.querySelector('.atlas-globe').hidden = true;
                scheduleMap();
            }
        }
        if (initialHash && location.hash === initialHash) requestAnimationFrame(openLinkedCard);
    });
    document.addEventListener('shinobi:status', event => {
        live = event.detail;
        renderTable(); renderBridges(); renderMap(); renderFleet(); renderSelection(selected);
    });
    document.addEventListener('shinobi:filter', renderTable);
    document.addEventListener('shinobi:sort-state', event => {
        tableSort = { key: event.detail.key, direction: event.detail.direction };
        tableComparator = event.detail.compare;
        document.querySelectorAll('[data-table-sort]').forEach(button => {
            button.closest('th').setAttribute('aria-sort', button.dataset.tableSort === tableSort.key ? (tableSort.direction === 1 ? 'ascending' : 'descending') : 'none');
        });
        renderTable();
    });
    document.addEventListener('shinobi:open-relay', event => {
        const relay = inventory.find(item => item.name === event.detail);
        if (relay) openRelay(relay);
    });
    const canvas = document.getElementById('relayAtlasCanvas');
    if (canvas && typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleMap).observe(canvas);
    document.getElementById('atlasZoomIn')?.addEventListener('click', () => changeZoom(1.5));
    document.getElementById('atlasZoomOut')?.addEventListener('click', () => changeZoom(1 / 1.5));
    document.getElementById('atlasReset')?.addEventListener('click', resetMap);
    const layer = document.getElementById('relayAtlasMarkers');
    layer?.addEventListener('keydown', event => {
        if (event.key === '+' || event.key === '=') { event.preventDefault(); changeZoom(1.5); }
        else if (event.key === '-') { event.preventDefault(); changeZoom(1 / 1.5); }
        else if (event.key === 'Home') { event.preventDefault(); resetMap(); }
        else if (camera.zoom > 1 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            const bounds = cameraBounds();
            camera.x += (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0) * bounds.width * 0.12;
            camera.y += (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0) * bounds.height * 0.12;
            renderMap();
        }
    });
    layer?.addEventListener('pointerdown', event => {
        if (camera.zoom <= 1 || event.button !== 0 || event.target.closest('.atlas-marker')) return;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, centerX: camera.x, centerY: camera.y };
        layer.setPointerCapture(event.pointerId);
    });
    layer?.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const bounds = cameraBounds();
        camera.x = drag.centerX - (event.clientX - drag.x) * bounds.width / canvas.clientWidth;
        camera.y = drag.centerY - (event.clientY - drag.y) * bounds.height / canvas.clientHeight;
        scheduleMap();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layer?.addEventListener(type, () => { drag = undefined; });
    const dialog = document.getElementById('atlasDialog');
    const atlas = document.getElementById('relay-atlas');
    const layout = atlas?.querySelector('.atlas-layout');
    const expand = document.getElementById('atlasExpand');
    const fullMap = document.getElementById('earthMap');
    fullMap?.addEventListener('click', () => {
        const city = document.getElementById('earthLocation').value;
        resetMap();
        if (city) renderSelection([city]);
        expand.click();
    });
    expand?.addEventListener('click', () => {
        if (!dialog || !layout) return;
        dialog.append(layout);
        dialog.showModal();
        expand.setAttribute('aria-expanded', 'true');
        document.documentElement.classList.add('atlas-modal-open');
        scheduleMap();
    });
    document.getElementById('atlasDialogClose')?.addEventListener('click', () => dialog.close());
    dialog?.addEventListener('close', () => {
        atlas.insertBefore(layout, dialog);
        expand.setAttribute('aria-expanded', 'false');
        document.documentElement.classList.remove('atlas-modal-open');
        if (restoreMapFocus) (atlas.classList.contains('has-globe') ? fullMap : expand).focus({ preventScroll: true });
        restoreMapFocus = true;
        scheduleMap();
    });
    setInterval(() => {
        const time = document.querySelector('#fleetDataFreshness time[data-published]');
        if (time) time.textContent = publicationAge(time.dataset.published);
    }, 60000);
})();
