import { consonants, vowels, vowelOffset, pt, line, ring, dot, arc, stem, orbit, vowel, number, mark } from './glyphs.js';

const TAU = Math.PI * 2, BOTTOM = Math.PI / 2;
const MARKS = `.,?!:;"'()-`;
const MAX_FLAT = 6; // more sentences than this start a second orbit
const GAP = 66, SLOT = 62;

const isBracket = u => u.type == "m" && "()".includes(u.m);
const letterLimit = (opt, unpacked) => opt.as_multiword && Number(opt.as_max) || unpacked;
const sum = list => list.reduce((total, n) => total + n, 0);
const last = list => list[list.length - 1];

// text -> sentences -> words -> units
function parse(input, opt, unsupported) {
	let text = input.trim().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...")
		.replace(/q(u?)/gi, (m, u) => (m[0] == "Q" ? "K" : "k") + (u ? "w" : ""));
	text = text.replace(/\d+/g, n => BigInt(n).toString(12).replace(/a/g, "↊").replace(/b/g, "↋"));
	const sentences = [[]];
	text.split(/(\|)|\s+/).filter(Boolean).forEach(raw => {
		if (raw == "|") return sentences.push([]); // translator only qol feature for system break, not drawn
		const units = [];
		let opening = false, started = false; // brackets attach to glyhs, quotes need a direction
		(raw.match(/ch|sh|th|ng|./giu) || []).forEach((token, i, tokens) => {
			const l = token.toLowerCase(), text = token;
			const cap = token[0] != l[0];
			if (consonants[l]) addConsonant(units, { ...consonants[l], cap }, text, opt, opening);
			else if (vowels.includes(l)) units.push({ type: "v", v: l, cap, text });
			else if (/[0-9↊↋]/.test(l)) units.push({ type: "n", n: "0123456789↊↋".indexOf(l), text });
			else if (MARKS.includes(l)) {
				// brackets encapsulate neighbouring letter or number else stands alone
				const glyph = t => t && /^([a-z]+|[0-9↊↋])$/i.test(t);
				if (l == "(" && glyph(tokens[i + 1])) opening = true;
				else if (l == ")" && glyph(tokens[i - 1])) units[units.length - 1].close = true;
				else units.push({ type: "m", m: l, text, opening: l == '"' && !started });
				return;
			}
			else return unsupported.add(token);
			started = true;
			if (opening) { units[units.length - 1].open = true; opening = false; }
		});
		if (units.length) last(sentences).push(units);
		if (/[.!?]["')]*$/.test(raw)) sentences.push([]);
	});
	return sentences.filter(s => s.length);
}

// try stacking if possible
function addConsonant(units, c, text, opt, opening) {
	const unit = last(units);
	const dotted = col => col >= 1 && col <= 4;
	if (!opening && unit?.type == "c" && !unit.close && unit.text.length + text.length <= letterLimit(opt, Infinity)) {
		const part = last(unit.parts), col = last(part.cols);
		const sameStem = part.row == c.row && part.cap == c.cap;
		let stacked = true;
		if (opt.as_double && sameStem && col == c.col && c.col < 5 && !part.big) { // double
			if (c.col) part.cols.push(c.col); else part.big = true;
		} else if (opt.stacking && sameStem && col != c.col && dotted(col) && dotted(c.col)) part.cols.push(c.col); // normal
		else if (opt.as_reverse && part.row != c.row && col == c.col && dotted(col)) unit.parts.push({ ...c, cols: [c.col] });
		else stacked = false;
		if (stacked) return void (unit.text += text);
	}
	units.push({ type: "c", parts: [{ ...c, cols: [c.col] }], text });
}

// decide which words go on which ring
function toRings(words, opt) {
	const rings = [];
	const max = letterLimit(opt, 7); // letters per ring
	const count = units => sum(units.map(u => u.type == "m" ? 0 : u.text.length));
	// gap to the next ring and width of one letter slot, for a ring holding these units
	let radius = 28, before = 0;
	const room = (units, k, prior = before) => {
		const big = Math.max(...units.map(reach));
		return {
			gap: k ? Math.max(GAP, prior + big + 14) : Math.max(GAP, big + 36), // room for big stacks and their letters
			after: opt.as_labels && big > 22 ? big + 26 : big + 6,
			slot: Math.max(SLOT, ...units.map(u => 2 * halfWidth(u) + 16))
		};
	};
	const place = (r, k) => {
		const { gap, after, slot } = room(r.units, k);
		before = after;
		radius = Math.max(radius + gap, r.units.length * slot / TAU);
		r.r = radius;
		r.units.forEach((u, i) => u.a = BOTTOM - i * TAU / r.units.length); // counter-clockwise from the bottom
	};
	// without packing, a ring is final once added, so the next one knows how much space it has
	const growing = opt.as_cont && !opt.as_multiword;
	const add = ring => {
		rings.push(ring);
		if (growing) place(ring, rings.length - 1);
	};
	// split a long word so each ring holds letters in proportion to its circumference
	// split a long word so every ring is equally full and none has to be pushed outwards
	const spread = units => {
		// lay the word out with each ring filled to at most `fill` of its real circumference
		const attempt = fill => {
			const chunks = [];
			let r = radius, prior = before;
			for (let i = 0; i < units.length;) {
				const k = rings.length + chunks.length;
				let take = 1;
				while (i + take < units.length) {
					const { gap, slot } = room(units.slice(i, i + take + 1), k, prior);
					if ((take + 1) * slot > fill * TAU * (r + gap)) break;
					take++;
				}
				const chunk = units.slice(i, i += take);
				const { gap, after, slot } = room(chunk, k, prior);
				r = Math.max(r + gap, take * slot / TAU);
				prior = after;
				chunks.push(chunk);
			}
			return chunks;
		};
		// fewest rings possible, then the emptiest fill that still needs no more than that
		const fewest = attempt(1).length;
		let low = 0, high = 1;
		for (let step = 0; step < 12; step++) {
			const mid = (low + high) / 2;
			if (attempt(mid).length > fewest) low = mid; else high = mid;
		}
		return attempt(high);
	};
	const split = units => {
		const chunks = [[]];
		units.forEach(u => {
			const chunk = last(chunks);
			if (chunk.length && u.type != "m" && count(chunk) + u.text.length > max) chunks.push([u]);
			else chunk.push(u);
		});
		return chunks;
	};
	words.forEach(units => {
		if (opt.as_cont && count(units) > max) { // continuous word
			const chunks = growing ? spread(units) : split(units);
			chunks.forEach((c, i) => add({ units: c, breaks: [], unfinished: i < chunks.length - 1, split: i < chunks.length - 1 }));
			return;
		}
		const prev = last(rings);
		if (opt.as_multiword && prev && !prev.split && count(prev.units) + count(units) <= max) { // multi-word
			prev.breaks.push(prev.units.length);
			prev.units = prev.units.concat(units);
		} else add({ units: units.slice(), breaks: [] });
	});
	// space also at end
	rings.forEach(r => { if (r.breaks.length) r.breaks.push(r.units.length); });
	if (!growing) rings.forEach(place);
	return rings;
}

// radius of a consonant's outermost circle
const outer = p => p.col >= 1 && p.col <= 4 ? 22 + (p.cols.length - 1) * 7 : p.big ? 26 : 14;
// centres of a reverse stack's circles, measured along the word ring from its middle
function offsets(u) {
	const at = [0];
	for (let i = 1; i < u.parts.length; i++) at.push(at[i - 1] + (outer(u.parts[i - 1]) + outer(u.parts[i])) * .84);
	return at.map(d => d - at[at.length - 1] / 2);
}
const spread = u => offsets(u)[u.parts.length - 1];
// how far a glyph extends away from the word ring
const reach = u => u.type == "c" ? Math.max(...u.parts.map(outer)) : u.type == "n" ? 24 : u.m == '"' ? 27 : 20;
// gap in le word ring
const glyphHalf = u => u.type == "v" ? (u.v == "a" ? 13 : vowelOffset(u.v, u.cap) + (u.cap && u.v == "e" ? 11 : 7))
	: u.type == "n" ? 28 : u.type == "m" ? 14
	: (u.parts.length > 1 ? spread(u) : 0) + Math.max(...u.parts.map(outer)) + (u.parts[0].col % 5 ? 3 : 0);

const halfWidth = u => Math.max(glyphHalf(u), !(u.open || u.close) ? 0
	: u.type == "v" ? vowelOffset(u.v, u.cap) + 18 : u.type == "n" ? 33 : u.parts.length > 1 ? spread(u) + 22 : 22);
const clearance = (u, side) => isBracket(u)
	? (side == (u.m == "(" ? 1 : -1) ? -5 : 17)
	: halfWidth(u) + 5;

// bracket: -1 opening, 1 closing
function bracket(ctx, u, cx, cy, r, a, dir, side) {
	const stack = u.type == "c" && u.parts.length > 1;
	const along = u.type == "v" ? vowelOffset(u.v, u.cap) : stack ? spread(u) : 0;
	const part = stack ? u.parts[side < 0 ? 0 : u.parts.length - 1] : u.parts?.[0];
	const size = u.type == "v" ? (u.v == "a" ? 15 : u.cap && u.v == "e" ? 14 : 12) : u.type == "n" ? 30 : part.big ? 31 : part.row == 2 ? 19 : 17;
	const [x, y] = pt(cx, cy, r, a + side * dir * along / r);
	halfCircle(ctx, x, y, size, a + side * dir * Math.PI / 2);
}

const halfCircle = (ctx, x, y, size, facing) => arc(ctx, x, y, size, facing - 1.25, facing + 1.25);

// canon double f
function casing(ctx, x, y, s, capital) {
	const dx = s * .28, dy = -s * .2, r = s * .75;
	const towards = Math.atan2(dy, dx), cut = Math.acos(Math.hypot(dx, dy) / r);
	const extra = capital ? { "stroke-dasharray": "3 3" } : {};
	arc(ctx, x - dx, y - dy, r, towards + cut, towards - cut, 3, extra);
	arc(ctx, x + dx, y + dy, r, towards + Math.PI + cut, towards + Math.PI - cut, 3, extra);
}

// reverse stack
function reverseStack(ctx, u, at, out) {
	const centres = offsets(u).map(at); // first letter is read first
	u.parts.forEach((p, i) => {
		const [x, y] = centres[i], mine = outer(p);
		const dashes = p.cap ? {} : { "stroke-dasharray": "6 4" };
		stem(ctx, p.row, x, y, 11, p.cap);
		p.cols.slice(0, -1).forEach((col, k) => {
			if (col == p.col) ring(ctx, x, y, 22 + k * 7, 3, dashes);
			else orbit(ctx, col, x, y, 22 + k * 7, out, p.cap);
		});
		
		const hidden = [i - 1, i + 1].filter(j => u.parts[j]).map(j => {
			const [ox, oy] = centres[j], theirs = outer(u.parts[j]), d = Math.hypot(ox - x, oy - y);
			return { to: Math.atan2(oy - y, ox - x), cut: Math.acos((d * d + mine * mine - theirs * theirs) / (2 * d * mine)) };
		});
		hidden.forEach((h, k) => {
			const next = hidden[(k + 1) % hidden.length];
			arc(ctx, x, y, mine, h.to + h.cut, next.to - next.cut, 3, dashes);
		});
	});
	const last = u.parts.length - 1;
	[[0, 0], [last, 0], [Math.floor(last / 2), Math.PI]].slice(0, u.parts[0].col - 1)
		.forEach(([i, turn]) => dot(ctx, ...pt(...centres[i], outer(u.parts[i]), out + turn), 5.5));
}

// one glyph at angle a of the word ring (cx, cy, r)
function drawUnit(ctx, u, cx, cy, r, a, dir, opt) {
	const [x, y] = pt(cx, cy, r, a);
	if (opt.as_labels) {
		const off = r + Math.max(30, reach(u) + 17) + (u.text.length - 1) * 4 * Math.abs(Math.cos(a));
		const [tx, ty] = pt(cx, cy, off, a);
		ctx.drawText((u.open ? "(" : "") + u.text + (u.close ? ")" : ""), { x: tx, y: ty + 5 });
	}
	if (u.open) bracket(ctx, u, cx, cy, r, a, dir, -1);
	if (u.close) bracket(ctx, u, cx, cy, r, a, dir, 1);
	if (u.type == "v") vowel(ctx, u.v, cx, cy, r, a, u.cap);
	else if (u.type == "n") number(ctx, u.n, x, y);
	else if (isBracket(u)) halfCircle(ctx, x, y, 12, a + (u.m == "(" ? -1 : 1) * dir * Math.PI / 2);
	else if (u.type == "m") {
		mark(ctx, u, cx, cy, r, a, dir);
		arc(ctx, cx, cy, r, a - 19 / r, a + 19 / r);
	} else if (u.parts.length > 1) reverseStack(ctx, u, d => pt(cx, cy, r, a + dir * d / r), a);
	else drawConsonant(ctx, u.parts[0], x, y, a);
}

function drawConsonant(ctx, p, x, y, out) {
	const size = p.big ? (p.row == 1 ? 8 : 10) : 11;
	const nudge = p.big && p.row == 1 ? 4 : 0;
	stem(ctx, p.row, x - nudge, y + nudge, size, p.cap);
	if (p.big && p.row == 3) casing(ctx, x, y, 24, p.cap);
	else if (p.big) stem(ctx, p.row, x, y, 24, p.cap);
	p.cols.forEach((col, k) => orbit(ctx, col, x, y, 22 + k * 7, out, p.cap));
	if (p.col == 5) line(ctx, pt(x, y, size + 8, out + .8), pt(x, y, size + 8, out + .8 + Math.PI));
}

function drawSentence(ctx, rings, cx, cy, opt) {
	dot(ctx, cx, cy, 12); // core
	rings.forEach(word => {
		const { r, units } = word;
		units.forEach((u, i) => {
			const next = units[(i + 1) % units.length];
			const from = next.a + clearance(next, -1) / r, to = u.a - clearance(u, 1) / r;
			const closing = i == units.length - 1;
			if (units.length == 1 || (u.a - next.a + TAU * 2) % TAU > (clearance(u, 1) + clearance(next, -1)) / r)
				arc(ctx, cx, cy, r, from, to, word.breaks.includes(i + 1) ? 1 : 3,
					closing && word.unfinished ? { "stroke-dasharray": "2 7" } : {});
			drawUnit(ctx, u, cx, cy, r, u.a, -1, opt);
		});
	});
}

// linear
function renderLinear(words, opt, SVGRenderingContext) {
	const FLAT = 20000, ROW = 130, WIDTH = 900, rows = [[]];
	let x = 20, width = 200;
	words.forEach(units => {
		let end = 0;
		const places = units.map((u, i) => {
			end += i ? halfWidth(units[i - 1]) + halfWidth(u) + 18 : halfWidth(u);
			return end;
		});
		const length = end + halfWidth(units[units.length - 1]);
		if (x > 20 && x + length > WIDTH) { rows.push([]); x = 20; }
		rows[rows.length - 1].push({ units, places: places.map(p => p + x), from: x, to: x + length });
		x += length + 45;
		width = Math.max(width, x - 25);
	});
	const height = rows.length * ROW, scale = Math.min(1, opt.maxWidth / width);
	const ctx = new SVGRenderingContext(width * scale, height * scale);
	ctx.scale(scale, scale);
	rows.forEach((row, n) => row.forEach(({ units, places, from, to }) => {
		const y = n * ROW + 75;
		let start = from - 8;
		units.forEach((u, i) => {
			const stop = places[i] - clearance(u, -1);
			if (stop > start) line(ctx, [start, y], [stop, y]);
			start = places[i] + clearance(u, 1);
			drawUnit(ctx, u, places[i], y + FLAT, FLAT, -BOTTOM, 1, opt);
		});
		line(ctx, [start, y], [Math.max(start, to + 8), y]);
	}));
	return ctx;
}

// Math galore for sentence placements
function orbits(systems) {
	const radii = [], placed = [];
	let edge = 0;
	for (let i = 0; i < systems.length;) {
		const rest = systems.slice(i);
		let R = radii.length ? radii[radii.length - 1] + Math.min(...rest.map(s => s.size)) : 60 + rest[0].size;
		for (let done = false; !done; R += 10) {
			let used = 0, count = 0;
			while (count < rest.length && rest[count].size < R && used + 2 * Math.asin(rest[count].size / R) <= TAU)
				used += 2 * Math.asin(rest[count++].size / R);
			if (count < Math.min(radii.length ? 1 : 3, rest.length)) continue;
			const items = rest.slice(0, count);
			const halves = items.map(s => Math.asin(s.size / R)), spare = (TAU - used) / count;
			done = [0, .25, -.25, .5].some(turn => {
				let a = BOTTOM - turn * TAU / count;
				const spots = items.map((s, k) => {
					if (k) a -= halves[k - 1] + halves[k] + spare;
					const [x, y] = pt(0, 0, R, a);
					return { x, y, size: s.size, a };
				});
				if (spots.some(p => placed.some(o => Math.hypot(p.x - o.x, p.y - o.y) < p.size + o.size - 6))) return false;
				items.forEach((s, k) => s.at = [R, spots[k].a]);
				placed.push(...spots);
				radii.push(R);
				edge = Math.max(edge, R + Math.max(...items.map(s => s.size)));
				i += count;
				return true;
			});
		}
	}
	return { radii, edge };
}

function layout(systems, grid) {
	const n = systems.length, big = Math.max(60, ...systems.map(s => s.size));
	if (grid) {
		const columns = Math.ceil(Math.sqrt(n)) || 1;
		const places = systems.map((s, i) => [big * (2 * (i % columns) + 1), big * (2 * Math.floor(i / columns) + 1)]);
		return { places, radii: [], width: 2 * big * columns, height: 2 * big * (Math.ceil(n / columns) || 1) };
	}
	
	const nested = n > MAX_FLAT ? orbits(systems) : null;
	const orbitR = !nested && n > 1 ? Math.max(big * 1.1, big / Math.sin(Math.PI / n)) : 0;
	const width = 2 * (nested ? nested.edge : orbitR + big), c = width / 2;
	const places = systems.map((s, i) => nested ? pt(c, c, ...s.at) : n > 1 ? pt(c, c, orbitR, BOTTOM - i * TAU / n) : [c, c]);
	return { places, radii: nested ? nested.radii : orbitR ? [orbitR] : [], width, height: width };
}

export function render(input, renderOptions, unsupportedCharacters, SVGRenderingContext) {
	const opt = renderOptions.get();
	let sentences = parse(input, opt, unsupportedCharacters);
	if (opt.as_grid && !opt.as_gridsent) sentences = sentences.flat().map(word => [word]);
	if (!opt.circular && sentences.length) {
		unsupportedCharacters.get();
		return renderLinear(sentences.flat(), opt, SVGRenderingContext);
	}
	const systems = sentences.map(words => {
		const rings = toRings(words, opt);
		return { rings, size: last(rings).r + 55 };
	});
	const { places, radii, width, height } = layout(systems, opt.as_grid);
	const scale = Math.min(1, opt.maxWidth / width);
	const ctx = new SVGRenderingContext(width * scale, height * scale);
	ctx.scale(scale, scale);
	radii.forEach(r => ring(ctx, width / 2, width / 2, r, 1));
	if (radii.length) dot(ctx, width / 2, width / 2, 17);
	systems.forEach((s, i) => drawSentence(ctx, s.rings, ...places[i], opt));
	unsupportedCharacters.get();
	return ctx;
}

/**Copyright 2020-2027 Mightyfrong, erroronline1, ModisR
 *
 * This file is part of the Gallifreyan Translation Helper,
 * henceforth referred to as "the GTH".
 *
 * The GTH is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * The GTH is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with the GTH.  If not, see <https://www.gnu.org/licenses/>.
 */
