const relayGlobe = (() => {
    const rad = Math.PI / 180;
    const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n));

    function point(lat, lon) {
        const r = Math.cos(lat * rad);
        return [r * Math.sin(lon * rad), Math.sin(lat * rad), r * Math.cos(lon * rad)];
    }

    function camera(lat, lon) {
        const c = Math.cos(lon * rad), s = Math.sin(lon * rad);
        const u = Math.cos(lat * rad), v = Math.sin(lat * rad);
        return ([x, y, z]) => {
            const d = s * x + c * z;
            return [c * x - s * z, v * d - u * y, u * d + v * y];
        };
    }

    function landDots(path) {
        const rings = path.split('M').slice(1).map(ring =>
            ring.replace('Z', '').trim().split('L').map(pair => pair.split(',').map(Number)));
        const dots = [];
        for (let lat = -84; lat <= 84; lat += 1.45) {
            const y = (85 - lat) * 484 / 145;
            const cuts = [];
            for (const ring of rings) {
                let [a, b] = ring[ring.length - 1];
                for (const [x, h] of ring) {
                    if ((b > y) !== (h > y)) cuts.push(a + (x - a) * (y - b) / (h - b));
                    a = x;
                    b = h;
                }
            }
            cuts.sort((a, b) => a - b);
            const step = 1.45 / Math.cos(lat * rad);
            for (let i = 1; i < cuts.length; i += 2) {
                const west = cuts[i - 1] * 0.3 - 180;
                for (let lon = Math.ceil(west / step) * step; lon < cuts[i] * 0.3 - 180; lon += step) {
                    dots.push(point(lat, lon));
                }
            }
        }
        return dots;
    }

    const colors = { running: '#51fca8', offline: '#ff606c', planned: '#ffcf76', unknown: '#b0c2d5' };
    const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

    function cityMenu(pins, choose) {
        const button = document.getElementById('earthLocation');
        const panel = document.getElementById('cityPanel');
        const input = document.getElementById('citySearch');
        const list = document.getElementById('cityResults');
        const count = document.getElementById('cityCount');
        const empty = document.getElementById('cityEmpty');
        const rows = [...pins].sort((a, b) => a.relay.location.localeCompare(b.relay.location));
        let matches, cursor, selected;
        function highlight(i) {
            cursor = i;
            const option = matches[i]?.option;
            list.querySelector('.focused')?.classList.remove('focused');
            if (option) {
                option.classList.add('focused');
                input.setAttribute('aria-activedescendant', option.id);
                list.scrollTop += Math.min(0, option.offsetTop - list.scrollTop)
                    + Math.max(0, option.offsetTop + option.offsetHeight - list.scrollTop - list.clientHeight);
            } else input.removeAttribute('aria-activedescendant');
        }
        function filter() {
            const term = normalize(input.value);
            matches = rows.filter(pin => {
                pin.option.hidden = !pin.search.includes(term);
                return !pin.option.hidden;
            });
            count.textContent = matches.length + ' / ' + rows.length;
            empty.hidden = matches.length !== 0;
            list.scrollTop = 0;
            highlight(term ? 0 : Math.max(0, matches.indexOf(selected)));
        }
        function close(focus = false) {
            if (panel.hidden) return;
            panel.hidden = true;
            button.setAttribute('aria-expanded', 'false');
            if (focus) button.focus({ preventScroll: true });
        }
        function select(pin) {
            choose(pin);
            close(true);
        }
        for (const pin of rows) {
            const { name, location } = pin.relay;
            const option = document.createElement('div');
            option.id = 'city-' + name;
            option.setAttribute('role', 'option');
            const city = document.createElement('strong');
            city.textContent = location.split(',')[0];
            const country = document.createElement('small');
            country.textContent = location.split(', ')[1];
            const relay = document.createElement('span');
            relay.textContent = 'Shinobi' + name;
            const label = document.createElement('div');
            label.append(city, country);
            pin.statusLabel = document.createElement('span');
            pin.statusLabel.className = 'city-state';
            pin.option = option;
            pin.search = normalize(location + ' Shinobi' + name);
            option.append(label, relay, pin.statusLabel);
            option.addEventListener('click', () => select(pin));
            list.append(option);
        }
        button.addEventListener('click', () => {
            if (!panel.hidden) return close();
            panel.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            input.value = '';
            filter();
            input.focus({ preventScroll: true });
            panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        });
        input.addEventListener('input', filter);
        list.addEventListener('mousedown', e => { if (e.target.closest('[role=option]')) e.preventDefault(); });
        input.addEventListener('keydown', e => {
            if (e.key === 'Escape') close(true);
            else if (e.key === 'Enter' && matches[cursor]) select(matches[cursor]);
            else if (matches.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
                highlight((cursor + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
            } else return;
            e.preventDefault();
        });
        document.addEventListener('pointerdown', e => {
            if (!button.parentElement.contains(e.target)) close();
        });
        input.addEventListener('focusout', e => {
            if (e.relatedTarget && e.relatedTarget !== button) close();
        });
        return pin => {
            selected = pin;
            button.value = pin?.relay.name || '';
            button.querySelector('span').textContent = pin ? pin.relay.location.split(',')[0] + ' · Shinobi' + pin.relay.name
                : 'Explore ' + pins.length + ' public relays';
            for (const row of rows) row.option.setAttribute('aria-selected', String(row === pin));
        };
    }

    async function mount(relays, openCard, stateFor) {
        const canvas = document.getElementById('relayGlobe');
        const ctx = canvas?.getContext('2d');
        const locations = relayMapLocations(relays);
        if (!ctx || !locations.length) return;
        const response = await fetch('/src/maps/world-land.svg?v=' + canvas.dataset.landVersion, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) return;
        const path = (await response.text()).match(/\sd="(M[^"]+)"/);
        if (!path) return;
        const land = landDots(path[1]);
        if (!land.length) return;
        const spin = document.getElementById('earthSpin');
        const view = document.getElementById('earthOpen');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const pins = locations.map(relay => ({ relay, xyz: point(...relay.coordinates) }));
        const showSelection = cityMenu(pins, choose);
        showSelection(null);
        function syncStatus() {
            const totals = new Map();
            for (const pin of pins) {
                const state = stateFor(pin.relay);
                const kind = state.className;
                pin.color = colors[kind];
                pin.option.dataset.kind = kind;
                pin.statusLabel.textContent = kind === 'running' ? 'Online' : kind === 'unknown' ? 'Unknown' : state.text;
                totals.set(kind, (totals.get(kind) || 0) + 1);
            }
            const legend = document.getElementById('earthLegend');
            legend.replaceChildren();
            for (const [kind, label] of Object.entries({ running: 'online', offline: 'offline', planned: 'planned', unknown: 'unknown' })) {
                if (!totals.has(kind)) continue;
                const item = document.createElement('span');
                item.dataset.kind = kind;
                item.textContent = totals.get(kind) + ' ' + label;
                legend.append(item);
            }
        }
        syncStatus();
        let lon = 85, lat = 19, width, height, radius, frame, last = 0;
        let playing = !reduced.matches, visible = false, drag, hovered, active;
        const circles = [];
        for (let x = -180; x < 180; x += 30) {
            circles.push(Array.from({ length: 61 }, (_, i) => point(i * 3 - 90, x)));
        }
        for (let y = -60; y <= 60; y += 30) {
            circles.push(Array.from({ length: 121 }, (_, i) => point(y, i * 3 - 180)));
        }

        function draw() {
            const project = camera(lat, lon);
            const r = radius;
            ctx.clearRect(0, 0, width, height);
            ctx.save();
            ctx.translate(width / 2, height / 2);
            const ocean = ctx.createRadialGradient(-r * .4, -r * .55, 0, 0, 0, r);
            ocean.addColorStop(0, '#183f53');
            ocean.addColorStop(.6, '#102537');
            ocean.addColorStop(.94, '#0a1326');
            ocean.addColorStop(1, '#244064');
            ctx.shadowBlur = 32;
            ctx.shadowColor = '#4e9fe57d';
            ctx.fillStyle = ocean;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, 2 * Math.PI);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = '#83d3ed99';
            ctx.stroke();
            ctx.beginPath();
            for (const line of circles) {
                let pen = false;
                for (const vertex of line) {
                    const [x, y, z] = project(vertex);
                    if (z > 0) {
                        if (pen) ctx.lineTo(x * r, y * r);
                        else ctx.moveTo(x * r, y * r);
                    }
                    pen = z > 0;
                }
            }
            ctx.strokeStyle = '#80cfe629';
            ctx.lineWidth = .7;
            ctx.stroke();
            const paint = ctx.createLinearGradient(-r, -r, r, r);
            paint.addColorStop(0, '#9dffec');
            paint.addColorStop(.45, '#5099b4');
            paint.addColorStop(1, '#6860ac');
            ctx.fillStyle = paint;
            ctx.beginPath();
            for (const vertex of land) {
                const [x, y, z] = project(vertex);
                if (z <= 0) continue;
                const size = r * (.0035 + .004 * z);
                ctx.moveTo(x*r + size, y*r);
                ctx.arc(x*r, y*r, size, 0, Math.PI*2);
            }
            ctx.fill();
            for (const pin of pins) {
                const [x, y, z] = project(pin.xyz);
                pin.x = x * r;
                pin.y = y * r;
                pin.front = z > .025;
                if (!pin.front) continue;
                ctx.beginPath();
                ctx.arc(pin.x, pin.y, pin === (hovered || active) ? 10 : 7, 0, Math.PI*2);
                ctx.strokeStyle = pin === (hovered || active) ? '#fff' : pin.color + '99';
                ctx.stroke();
                ctx.fillStyle = pin.color;
                ctx.shadowColor = pin.color;
                ctx.shadowBlur = 11;
                ctx.beginPath();
                ctx.arc(pin.x, pin.y, 3.5, 0, Math.PI*2);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
            const label = hovered || active;
            if (label?.front) {
                const text = label.relay.location.split(',')[0] + ' · ' + stateFor(label.relay).text;
                ctx.font = '600 12px system-ui';
                const half = ctx.measureText(text).width / 2 + 10;
                const x = clamp(label.x, width / 2 - half - 3);
                const y = label.y + (label.y < -height / 2 + 44 ? 30 : -30);
                ctx.fillStyle = '#101926';
                ctx.fillRect(x-half, y-12, half*2, 24);
                ctx.strokeStyle = label.color;
                ctx.strokeRect(x-half, y-12, half*2, 24);
                ctx.fillStyle = '#ecf5ff';
                ctx.textAlign = 'center';
                ctx.fillText(text, x, y+4);
            }
            ctx.restore();
        }

        function tick(now) {
            if (now - last >= 1000 / 30) {
                lon = (lon + Math.min(now - last, 70) * .004) % 360;
                last = now;
                draw();
            }
            frame = requestAnimationFrame(tick);
        }

        function update() {
            cancelAnimationFrame(frame);
            if (visible && playing && !dialog?.open && !document.hidden && !drag && !hovered) frame = requestAnimationFrame(tick);
            spin.title = playing ? 'Pause rotation' : 'Rotate globe';
            spin.setAttribute('aria-label', spin.title);
            spin.classList.toggle('paused', !playing);
            view.disabled = !active;
            draw();
        }

        function choose(pin) {
            if (active !== pin) showSelection(pin);
            active = pin;
            hovered = null;
            if (pin) {
                [lat, lon] = pin.relay.coordinates;
                playing = false;
            }
            update();
        }

        function nearest(e) {
            const bounds = canvas.getBoundingClientRect();
            const x = e.clientX - bounds.left - width/2, y = e.clientY - bounds.top - height/2;
            let best, limit = e.pointerType === 'touch' ? 21 : 12;
            for (const pin of pins) {
                const distance = Math.hypot(pin.x-x, pin.y-y);
                if (pin.front && distance < limit) { best = pin; limit = distance; }
            }
            return best;
        }

        view.addEventListener('click', () => { if (active) openCard(active.relay); });
        spin.addEventListener('click', () => { playing = !playing; choose(null); });
        canvas.addEventListener('pointerdown', e => {
            if (!e.isPrimary || e.button !== 0) return;
            canvas.setPointerCapture(e.pointerId);
            drag = { x: e.clientX, y: e.clientY, lon, lat };
            update();
        });
        canvas.addEventListener('pointermove', e => {
            if (!e.isPrimary) return;
            if (drag) {
                const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
                if (!drag.moved && Math.hypot(dx, dy) < 4) return;
                drag.moved = true;
                playing = false;
                lon = drag.lon - dx * 65 / radius;
                lat = clamp(drag.lat + dy * 65 / radius, 85);
                choose(null);
            } else {
                const pin = nearest(e);
                if (pin !== hovered) { hovered = pin; update(); }
            }
        });
        canvas.addEventListener('pointerup', e => {
            if (!drag || !e.isPrimary) return;
            const pin = !drag.moved && nearest(e);
            drag = null;
            if (pin) choose(pin);
            else update();
        });
        canvas.addEventListener('lostpointercapture', () => { drag = null; update(); });
        canvas.addEventListener('pointerleave', () => { hovered = null; update(); });
        canvas.addEventListener('keydown', e => {
            const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
            if (!delta) return;
            e.preventDefault();
            playing = false;
            lon += delta[0];
            lat = clamp(lat + delta[1], 85);
            choose(null);
        });
        document.addEventListener('visibilitychange', update);
        document.addEventListener('shinobi:status', () => { syncStatus(); draw(); });
        const dialog = document.getElementById('atlasDialog');
        dialog?.addEventListener('toggle', update);
        reduced.addEventListener('change', () => { playing = !reduced.matches; update(); });
        new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
        function resize() {
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            const ratio = Math.min(devicePixelRatio || 1, 2);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            radius = Math.min(width, height) * .464;
            update();
        }
        canvas.closest('.atlas-globe').hidden = false;
        resize();
        new ResizeObserver(resize).observe(canvas);
        return true;
    }
    return { mount, point, camera, landDots };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = relayGlobe;
