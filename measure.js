"use strict";
// Miles, heights and distances along a line. Nothing here touches the page or the map.
window.measure = (() => {
  const KY = 111100, kx = (lat) => 111320 * Math.cos((lat * Math.PI) / 180); // metres per degree, as in scripts/common.py
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

  // ---------- the short text that the data files keep numbers in ----------
  // Whole numbers, each written as its distance from the one before (scripts/heights.py).
  function numbers(text) {
    const out = [];
    for (let i = 0, last = 0; i < text.length;) {
      let step = 0, shift = 0, bits;
      do { bits = text.charCodeAt(i++) - 63; step |= (bits & 31) << shift; shift += 5; } while (bits >= 32);
      out.push((last += step & 1 ? ~(step >> 1) : step >> 1));
    }
    return out;
  }
  // A line, as [lon, lat] (scripts/common.py). Latitudes and longitudes take turns there.
  function unpack(text) {
    const line = [];
    let lat = 0, lon = 0;
    for (let i = 0; i < text.length;) {
      for (const which of [0, 1]) {
        let step = 0, shift = 0, bits;
        do { bits = text.charCodeAt(i++) - 63; step |= (bits & 31) << shift; shift += 5; } while (bits >= 32);
        step = step & 1 ? ~(step >> 1) : step >> 1;
        if (which) lon += step; else lat += step;
      }
      line.push([lon / 1e5, lat / 1e5]);
    }
    return line;
  }

  // ---------- a route ----------
  // The main route of a line: one leg, or several where a part in between is missing. Miles run on from one leg to the
  // next. `parts` says what is left of the track from mile to mile. Turned around, everything counts from the other end.
  function route({ legs: counts, pieces }, feet, backward = false) {
    const turn = (list) => (backward ? [...list].reverse() : list), legs = [], parts = [];
    let end = 0, n = 0;
    const rows = turn(counts.map((count, i) => ({ own: pieces.slice(n, (n += count)), feet: feet?.[i] })));
    for (const { own, feet: heights } of rows) {
      const from = end, line = [];
      for (const piece of turn(own)) {
        const shape = turn(piece.line);
        line.push(...(line.length ? shape.slice(1) : shape));
        parts.push({ from: end, to: (end += piece.miles), piece });
      }
      const reach = [0], k = kx(line[0][1]);
      for (let i = 1; i < line.length; i++) reach.push(reach[i - 1] + Math.hypot((line[i][0] - line[i - 1][0]) * k, (line[i][1] - line[i - 1][1]) * KY));
      legs.push({ from, to: end, line, reach, heights: heights ? turn(heights) : null });
    }
    return { legs, parts, miles: end };
  }

  const legAt = ({ legs }, mile) => legs.find((leg) => mile <= leg.to) ?? legs[legs.length - 1];
  const share = (leg, mile) => clamp((mile - leg.from) / (leg.to - leg.from || 1), 0, 1);
  const partAt = ({ parts }, mile) => parts.find((part) => mile <= part.to) ?? parts[parts.length - 1];

  function heightAt(route, mile) {
    const leg = legAt(route, mile), { heights } = leg;
    if (!heights) return null;
    const k = share(leg, mile) * (heights.length - 1), i = Math.min(Math.floor(k), heights.length - 2);
    return heights[i] + (heights[i + 1] - heights[i]) * (k - i);
  }

  function spotAt(route, mile) {
    const leg = legAt(route, mile), { line, reach } = leg, want = share(leg, mile) * reach[reach.length - 1];
    let low = 0, high = reach.length - 1;
    while (high - low > 1) { const mid = (low + high) >> 1; if (reach[mid] <= want) low = mid; else high = mid; }
    const k = (want - reach[low]) / (reach[high] - reach[low] || 1);
    return [0, 1].map((d) => line[low][d] + (line[high][d] - line[low][d]) * k);
  }

  // The place on a line that is closest to a spot: how many metres away it is, on which piece, and how far along that.
  function closest(line, [lon, lat]) {
    const k = kx(lat);
    let best = { metres: Infinity, n: 1, part: 0 };
    for (let n = 1; n < line.length; n++) {
      const ax = (line[n - 1][0] - lon) * k, ay = (line[n - 1][1] - lat) * KY;
      const dx = (line[n][0] - line[n - 1][0]) * k, dy = (line[n][1] - line[n - 1][1]) * KY;
      const part = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1), 0, 1), metres = Math.hypot(ax + part * dx, ay + part * dy);
      if (metres < best.metres) best = { metres, n, part };
    }
    return best;
  }
  // The mile closest to a place, and how many metres away it is. Where a line comes back close to itself, `near`, the
  // mile someone was at a moment ago, decides which of the two it is.
  function mileAt({ legs }, spot, near = null) {
    let best = { metres: Infinity, mile: 0 }, least = Infinity;
    for (const { from, to, line, reach } of legs) {
      const k = kx(spot[1]);
      for (let n = 1; n < line.length; n++) {
        const ax = (line[n - 1][0] - spot[0]) * k, ay = (line[n - 1][1] - spot[1]) * KY;
        const dx = (line[n][0] - line[n - 1][0]) * k, dy = (line[n][1] - line[n - 1][1]) * KY;
        const part = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1), 0, 1), metres = Math.hypot(ax + part * dx, ay + part * dy);
        if (metres >= least) continue;
        const mile = from + ((to - from) * (reach[n - 1] + part * (reach[n] - reach[n - 1]))) / (reach[reach.length - 1] || 1), cost = metres + (near === null ? 0 : Math.min(60, 40 * Math.abs(mile - near)));
        if (cost < least) { least = cost; best = { metres, mile }; }
      }
    }
    return best;
  }

  // The closest place on any of some lines, and how many metres away it is.
  function nearest(lines, spot) {
    let best = { metres: Infinity, spot: null };
    for (const line of lines) {
      const { metres, n, part } = closest(line, spot);
      if (metres < best.metres) best = { metres, spot: [0, 1].map((d) => line[n - 1][d] + part * (line[n][d] - line[n - 1][d])) };
    }
    return best;
  }
  const metresBetween = (a, b) => Math.hypot((a[0] - b[0]) * kx((a[1] + b[1]) / 2), (a[1] - b[1]) * KY);
  // Which way one place lies from another: 0 is north, 90 is east.
  const bearing = (a, b) => ((Math.atan2((b[0] - a[0]) * kx(a[1]), (b[1] - a[1]) * KY) * 180) / Math.PI + 360) % 360;

  // The part of the route between two miles, as one line for each leg it touches.
  const between = (route, from, to) => route.legs.filter((leg) => leg.to > from && leg.from < to).map((leg) => {
    const a = Math.max(from, leg.from), b = Math.min(to, leg.to), length = leg.reach[leg.reach.length - 1];
    const inside = leg.line.filter((_, n) => { const mile = leg.from + ((leg.to - leg.from) * leg.reach[n]) / length; return mile > a && mile < b; });
    return [spotAt({ legs: [leg] }, a), ...inside, spotAt({ legs: [leg] }, b)];
  });

  // Feet climbed and dropped. Rises and dips under 15 feet are ignored: on a railroad they are mostly noise in the data.
  // The turning points are the same from either end, so going the other way swaps the two numbers.
  function climb(heights, least = 15) {
    const turns = [heights[0]];
    let low = heights[0], high = heights[0], going = 0;
    for (const h of heights) {
      if (going >= 0 && high - h >= least) { turns.push(high); going = -1; low = high = h; } else if (going <= 0 && h - low >= least) { turns.push(low); going = 1; low = high = h; }
      low = Math.min(low, h); high = Math.max(high, h);
    }
    if (going) turns.push(going > 0 ? high : low);
    turns.push(heights[heights.length - 1]);
    let up = 0, down = 0;
    for (let n = 1; n < turns.length; n++) { const change = turns[n] - turns[n - 1]; if (change > 0) up += change; else down -= change; }
    return { up, down };
  }

  // What the ground does between two miles. `steep` is the steepest half mile, in percent, and `at` where it starts.
  function ground({ legs }, from, to) {
    const found = { miles: to - from, up: 0, down: 0, low: Infinity, high: -Infinity, steep: 0, at: from };
    for (const leg of legs) {
      if (leg.to <= from || leg.from >= to || !leg.heights) continue;
      const count = leg.heights.length - 1, at = (mile) => Math.round(share(leg, mile) * count), first = at(from);
      const heights = leg.heights.slice(first, at(to) + 1), { up, down } = climb(heights), each = (leg.to - leg.from) / count, far = Math.max(1, Math.round(0.5 / each));
      found.up += up;
      found.down += down;
      for (const h of heights) { found.low = Math.min(found.low, h); found.high = Math.max(found.high, h); }
      for (let i = 0; i + far < heights.length; i++) {
        const grade = ((heights[i + far] - heights[i]) / (far * each * 5280)) * 100;
        if (Math.abs(grade) > Math.abs(found.steep)) { found.steep = grade; found.at = leg.from + (first + i) * each; }
      }
    }
    return found;
  }

  // How steep the line is around one mile, in percent. Over a fifth of a mile, so that a bump in the data does not count.
  function gradeAt(route, mile) {
    const leg = legAt(route, mile), a = Math.max(leg.from, mile - 0.1), b = Math.min(leg.to, mile + 0.1), alone = { legs: [leg] };
    return leg.heights && b > a ? ((heightAt(alone, b) - heightAt(alone, a)) / ((b - a) * 5280)) * 100 : null;
  }

  return { numbers, unpack, route, partAt, heightAt, gradeAt, spotAt, mileAt, nearest, metresBetween, bearing, between, climb, ground, clamp };
})();
