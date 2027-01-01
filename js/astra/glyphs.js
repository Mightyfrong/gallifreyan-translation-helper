// rows = stem shape
const ROWS = [["b","d","g","l","j","r"],["ch","h","k","p","w","t"],["m","n","ng","y","x","sh"],["f","c","th","v","s","z"]];
export const consonants = {};
ROWS.forEach((row, r) => row.forEach((l, c) => consonants[l] = { row: r, col: c }));
export const vowels = "aeiou";

const TAU = Math.PI * 2;
export const pt = (x, y, r, a) => [x + r * Math.cos(a), y + r * Math.sin(a)];
export const line = (ctx, a, b, w = 3, extra = {}) => ctx.drawShape("path", w, { d: `M ${a} L ${b}`, ...extra });
export const ring = (ctx, x, y, r, w = 3, extra = {}) => ctx.drawShape("circle", w, { cx: x, cy: y, r, ...extra });
export const dot = (ctx, x, y, r) => ctx.drawShape("circle", 0, { cx: x, cy: y, r });
export function arc(ctx, x, y, r, from, to, w = 3, extra = {}) { // clockwise on screen
	const span = ((to - from) % TAU + TAU) % TAU;
	ctx.drawShape("path", w, { d: `M ${pt(x, y, r, from)} A ${r} ${r} 0 ${span > Math.PI ? 1 : 0} 1 ${pt(x, y, r, to)}`, ...extra });
}

export function stem(ctx, row, x, y, s, capital) {
	const extra = capital ? { "stroke-dasharray": "3 3" } : {};
	if (row == 0) ring(ctx, x, y, s, 3, extra);
	else if (row == 1) ctx.drawShape("path", 3, { d: `M ${x} ${y - s} A ${s} ${s} 0 1 0 ${x + s} ${y} A ${s * .75} ${s * .75} 0 0 1 ${x} ${y - s} Z`, ...extra });
	else if (row == 2) {
		const p = [...Array(8).keys()].map(i => pt(x, y, i % 2 ? s * .36 : s * 1.05, i * TAU / 8 - Math.PI / 2));
		ctx.drawShape("path", 3, { d: `M ${p.join(" L ")} Z`, ...extra });
	} else {
		ring(ctx, x - s * .28, y + s * .2, s * .75, 2.5, extra);
		ring(ctx, x + s * .28, y - s * .2, s * .75, 2.5, extra);
	}
}

export function orbit(ctx, col, x, y, r, out, capital) {
	if (col < 1 || col > 4) return;
	ring(ctx, x, y, r, 3, capital ? {} : { "stroke-dasharray": "6 4" });
	const angles = { 2: [.8], 3: [-2.2, .8], 4: [-1.6, .8, 2.8] }[col] || [];
	angles.forEach(a => dot(ctx, ...pt(x, y, r, out + a), 5.5));
}

// dist from vowel mid to dot
export const vowelOffset = (v, cap) => (cap ? { a: 0, e: 14, u: 18, i: 20, o: 23 } : { a: 0, e: 10, u: 16, i: 18, o: 21 })[v];

export function vowel(ctx, v, cx, cy, r, a, cap) { // (cx, cy, r) = word ring, a = angle of the vowel on it
	const d = vowelOffset(v, cap);
	const halo = (x, y) => ring(ctx, x, y, 9, 2.5, { "stroke-dasharray": "4.5 2.5" });
	if (v == "a") {
		const [x, y] = pt(cx, cy, r, a);
		if (cap) halo(x, y); else ring(ctx, x, y, 9);
		dot(ctx, x, y, 4);
		return;
	}
	[-d, d].forEach(s => {
		const [x, y] = pt(cx, cy, r, a + s / r);
		dot(ctx, x, y, cap && v == "e" ? 5 : 6);
		if (cap && v == "e") halo(x, y);
	});
	const section = (from, to, extra) => arc(ctx, cx, cy, r, a + from / r, a + to / r, 3, extra);
	if (v == "u") {
		if (!cap) section(-d, d);
		else { // dashed, but still joined to both dots
			section(-d, 5 - d);
			section(d - 5, d);
			section(8 - d, d - 8, { "stroke-dasharray": `${(2 * d - 24) / 2} 4` });
		}
	}
	const dashDot = cap ? { "stroke-dasharray": "2 3 6 3" } : {};
	if (v == "i") section(cap ? 8 - d : -d, cap ? d - 8 : d, dashDot);
	if (v == "o") section((cap ? 9 : 11) - d, d - (cap ? 9 : 11), dashDot);
	if (v == "i") line(ctx, pt(cx, cy, r - 9, a), pt(cx, cy, r + 9, a));
}

export function number(ctx, n, x, y) {
	const rings = Math.floor(n / 4);
	ring(ctx, x, y, 24);
	for (let i = 0; i <= rings; i++) ring(ctx, x, y, 6 + i * 4.5, 2.5);
	const angles = [[], [Math.PI / 2], [Math.PI / 2, -Math.PI / 2], [Math.PI / 2, -.6, Math.PI + .6]][n % 4];
	angles.forEach(a => line(ctx, pt(x, y, 6, a), pt(x, y, 24, a)));
}

// - and ' inner
export function mark(ctx, { m, opening }, cx, cy, r, a, dir) {
	const inside = m == "-" || m == "'";
	const R = r + (inside ? -11 : m == '"' ? 19 : 13);
	const at = d => a + dir * d / R; // d > 0 is forward in reading order
	const [x, y] = pt(cx, cy, R, a);
	const curve = (from, to, extra) => arc(ctx, cx, cy, R, at(dir > 0 ? from : to), at(dir > 0 ? to : from), 3, extra);
	const dashed = (from, to) => curve(from, to, { "stroke-dasharray": "8 5" });
	const arrow = tip => [-1, 1].forEach(s => line(ctx, pt(cx, cy, R, at(tip)), pt(cx, cy, R + s * 6, at(tip - 8))));
	if (m == "-") curve(-13, 13);
	else if (m == "'") { curve(-17, -3); curve(3, 17); }
	else if (m == ".") ring(ctx, x, y, 6);
	else if (m == ",") { ring(ctx, x, y, 6); dashed(-16, 16); }
	else if (m == "?") { dot(ctx, x, y, 7); dashed(-18, 18); }
	else if (m == "!") { dot(ctx, ...pt(cx, cy, R, at(-12)), 7); dashed(-6, 17); arrow(17); }
	else if (m == ":") { dashed(-16, 16); arrow(16); }
	else if (m == ";") { dashed(-6, 14); arrow(14); }
	else { // quotation mark
		const facing = a + dir * (opening ? -1 : 1) * Math.PI / 2;
		ring(ctx, x, y, 5);
		arc(ctx, x, y, 11, facing - Math.PI / 2, facing + Math.PI / 2);
		[-1, 1].forEach(s => line(ctx, pt(x, y, 5, facing + s * Math.PI / 2), pt(x, y, 11, facing + s * Math.PI / 2)));
	}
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
