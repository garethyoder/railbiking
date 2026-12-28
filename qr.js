"use strict";
// Draws a QR code. Error correction level M, for up to 660 letters.
window.qr = (() => {
  // By size: all bytes, the bytes of error correction in each block, and the blocks.
  const SIZES = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4], [196, 18, 4], [242, 22, 4], [292, 22, 5], [346, 26, 5], [404, 30, 5], [466, 22, 8], [532, 22, 9], [581, 24, 9], [655, 24, 10], [733, 28, 10], [815, 28, 11], [901, 26, 13], [991, 26, 14], [1085, 26, 16]];
  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

  // Multiply in the field that the error correction counts in.
  function times(a, b) {
    let out = 0;
    for (let i = 7; i >= 0; i--) out = (out << 1) ^ ((out >>> 7) * 0x11d) ^ (((b >>> i) & 1) * a);
    return out;
  }
  function correction(data, count) {
    let divisor = [...Array(count - 1).fill(0), 1], root = 1;
    for (let i = 0; i < count; i++) {
      divisor = divisor.map((v, k) => times(v, root) ^ (divisor[k + 1] ?? 0));
      root = times(root, 2);
    }
    const rest = Array(count).fill(0);
    for (const byte of data) {
      const factor = byte ^ rest.shift();
      rest.push(0);
      divisor.forEach((v, k) => { rest[k] ^= times(v, factor); });
    }
    return rest;
  }
  // All bytes in the order in which they are drawn.
  function bytesOf(text) {
    const own = [...new TextEncoder().encode(text)], version = SIZES.findIndex((s, v) => s && s[0] - s[1] * s[2] >= own.length + (v < 10 ? 2 : 3));
    if (version < 1) return null;
    const [all, extra, blocks] = SIZES[version], room = all - extra * blocks;
    // "4" says that bytes follow, then how many: with two half bytes, or with four in the larger codes.
    const count = version < 10 ? [own.length >> 4, own.length & 15] : [12, 8, 4, 0].map((s) => (own.length >> s) & 15);
    const half = [4, ...count, ...own.flatMap((b) => [b >> 4, b & 15]), 0];
    if (half.length % 2) half.push(0);
    const data = Array.from({ length: half.length / 2 }, (_, i) => half[2 * i] * 16 + half[2 * i + 1]).slice(0, room);
    for (let fill = 0xec; data.length < room; fill ^= 0xec ^ 0x11) data.push(fill);
    // The last blocks can be one byte longer than the first ones.
    const short = Math.floor(room / blocks), parts = [];
    for (let i = 0, at = 0; i < blocks; i++) { const size = short + (i >= blocks - (room % blocks) ? 1 : 0); parts.push(data.slice(at, at + size)); at += size; }
    const ends = parts.map((part) => correction(part, extra)), woven = (rows) => Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => rows.flatMap((row) => (i < row.length ? [row[i]] : []))).flat();
    return { version, bytes: [...woven(parts), ...woven(ends)] };
  }
  // The squares: 1 is dark, 0 is light. `fixed` are the ones that every code has, and that no mask changes.
  function draw(text) {
    const made = bytesOf(text);
    if (!made) return null;
    const { version, bytes } = made, size = 17 + 4 * version, grid = Array.from({ length: size }, () => Array(size).fill(0)), fixed = grid.map((row) => row.map(() => false));
    const put = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { grid[y][x] = Number(dark); fixed[y][x] = true; } };
    for (let i = 0; i < size; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const far = Math.max(Math.abs(dx), Math.abs(dy)); put(cx + dx, cy + dy, far !== 2 && far !== 4); }
    // Smaller squares that help a camera with a bent or tilted code.
    const marks = [];
    if (version > 1) {
      const count = Math.floor(version / 7) + 2, step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
      for (let at = size - 7; marks.length < count - 1; at -= step) marks.unshift(at);
      marks.unshift(6);
    }
    for (const [i, x] of marks.entries()) for (const [j, y] of marks.entries()) {
      if ((!i && !j) || (!i && j === marks.length - 1) || (i === marks.length - 1 && !j)) continue; // a large one is there
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    // Which size it is, twice.
    if (version >= 7) {
      let rest = version;
      for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
      const bits = (version << 12) | rest;
      for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3), bit = (bits >>> i) & 1; put(a, b, bit); put(b, a, bit); }
    }
    // Which mask it is, twice.
    const mark = (mask) => {
      let rest = mask;
      for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
      const bits = ((mask << 10) | rest) ^ 0x5412, bit = (i) => (bits >>> i) & 1;
      for (let i = 0; i < 6; i++) put(8, i, bit(i));
      put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
      for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(i));
      put(8, size - 8, 1);
    };
    mark(0);
    // Up and down in columns of two, from the right.
    let n = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let i = 0; i < size; i++) for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - i : i;
        if (!fixed[y][x] && n < bytes.length * 8) { grid[y][x] = (bytes[n >> 3] >>> (7 - (n & 7))) & 1; n++; }
      }
    }
    const flip = (mask) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y) === 0) grid[y][x] ^= 1; };
    // The mask that leaves the fewest patterns that confuse a camera.
    const trouble = () => {
      const rows = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]))].map((row) => row.join(""));
      let sum = 0, dark = 0;
      for (const row of rows) {
        for (const [run] of row.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2;
        for (const _ of `0000${row}0000`.matchAll(/(?=00001011101|10111010000)/g)) sum += 40;
      }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        dark += grid[y][x];
        if (x && y && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y - 1][x - 1]) sum += 3;
      }
      return sum + 10 * Math.floor(Math.abs((dark * 20) / size ** 2 - 10));
    };
    const best = MASKS.map((_, mask) => { flip(mask); mark(mask); const bad = trouble(); flip(mask); return { mask, bad }; }).sort((a, b) => a.bad - b.bad)[0].mask;
    flip(best);
    mark(best);
    return grid;
  }
  // The code as a drawing for the page, or null if the text is too long for one. Always black on white, or cameras cannot read it.
  function svg(text) {
    const grid = draw(text);
    if (!grid) return null;
    const NS = "http://www.w3.org/2000/svg", wide = grid.length + 8, out = document.createElementNS(NS, "svg");
    const dark = grid.flatMap((row, y) => [...row.join("").matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`)).join("");
    for (const [k, v] of Object.entries({ viewBox: `-4 -4 ${wide} ${wide}`, role: "img", "aria-label": "QR code for the link below", "shape-rendering": "crispEdges" })) out.setAttribute(k, v);
    for (const [d, fill] of [[`M-4-4h${wide}v${wide}h-${wide}z`, "#fff"], [dark, "#000"]]) { const path = document.createElementNS(NS, "path"); path.setAttribute("d", d); path.setAttribute("fill", fill); out.append(path); }
    return out;
  }
  return { draw, svg };
})();
