(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MotorCodec = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // WGS84 / UTM Zone 35N (EPSG:32635) sabitleri
  var A = 6378137.0;
  var F = 1.0 / 298.257223563;
  var E2 = F * (2.0 - F);
  var E4 = E2 * E2;
  var E6 = E4 * E2;
  var EP2 = E2 / (1.0 - E2);
  var K0 = 0.9996;
  var LON0 = (27.0 * Math.PI) / 180.0;
  var FE = 500000.0;
  var E1 = (1.0 - Math.sqrt(1.0 - E2)) / (1.0 + Math.sqrt(1.0 - E2));
  var M_SCALE = 1.0 - E2 / 4.0 - (3.0 * E4) / 64.0 - (5.0 * E6) / 256.0;

  function decodeBase64Bytes(b64) {
    if (typeof Buffer === "function") {
      var buf = Buffer.from(b64, "base64");
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function decodeBitMatrix(obj) {
    var bytes = decodeBase64Bytes(obj.bit);
    var rows = Number(obj.satir);
    var cols = Number(obj.sutun);
    var bytesPerRow = (cols + 7) >> 3;
    return {
      rows: rows,
      cols: cols,
      bytesPerRow: bytesPerRow,
      data: bytes,
    };
  }

  function getBit(mat, r, c) {
    var b = mat.data[r * mat.bytesPerRow + (c >> 3)];
    return (b >> (7 - (c & 7))) & 1;
  }

  function decodeProbMatrix(obj) {
    var bytes = decodeBase64Bytes(obj.q);
    var rows = Number(obj.satir);
    var cols = Number(obj.sutun);
    var scale = Number(obj.olcek || 65535);
    var total = rows * cols;
    var out = new Float64Array(total);
    for (var i = 0; i < total; i++) {
      var u16 = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      out[i] = u16 / scale;
    }
    return {
      rows: rows,
      cols: cols,
      data: out,
    };
  }

  function lonLatToUtm35n(lonDeg, latDeg) {
    var lat = (Number(latDeg) * Math.PI) / 180.0;
    var lon = (Number(lonDeg) * Math.PI) / 180.0;
    var sinLat = Math.sin(lat);
    var cosLat = Math.cos(lat);
    var tanLat = sinLat / cosLat;

    var N = A / Math.sqrt(1.0 - E2 * sinLat * sinLat);
    var T = tanLat * tanLat;
    var C = EP2 * cosLat * cosLat;
    var aCos = cosLat * (lon - LON0);
    var a2 = aCos * aCos;
    var a3 = a2 * aCos;
    var a4 = a2 * a2;
    var a5 = a4 * aCos;
    var a6 = a4 * a2;

    var M =
      A *
      (M_SCALE * lat -
        ((3.0 * E2) / 8.0 + (3.0 * E4) / 32.0 + (45.0 * E6) / 1024.0) *
          Math.sin(2.0 * lat) +
        ((15.0 * E4) / 256.0 + (45.0 * E6) / 1024.0) * Math.sin(4.0 * lat) -
        ((35.0 * E6) / 3072.0) * Math.sin(6.0 * lat));

    var x =
      FE +
      K0 *
        N *
        (aCos +
          ((1.0 - T + C) * a3) / 6.0 +
          ((5.0 - 18.0 * T + T * T + 72.0 * C - 58.0 * EP2) * a5) / 120.0);

    var y =
      K0 *
      (M +
        N *
          tanLat *
          (a2 / 2.0 +
            ((5.0 - T + 9.0 * C + 4.0 * C * C) * a4) / 24.0 +
            ((61.0 -
              58.0 * T +
              T * T +
              600.0 * C -
              330.0 * EP2) *
              a6) /
              720.0));

    return [x, y];
  }

  function utm35nToLonLat(x, y) {
    var M = Number(y) / K0;
    var mu = M / (A * M_SCALE);
    var e12 = E1 * E1;
    var e13 = e12 * E1;
    var e14 = e12 * e12;

    var phi1 =
      mu +
      ((3.0 * E1) / 2.0 - (27.0 * e13) / 32.0) * Math.sin(2.0 * mu) +
      ((21.0 * e12) / 16.0 - (55.0 * e14) / 32.0) * Math.sin(4.0 * mu) +
      ((151.0 * e13) / 96.0) * Math.sin(6.0 * mu) +
      ((1097.0 * e14) / 512.0) * Math.sin(8.0 * mu);

    var sinP = Math.sin(phi1);
    var cosP = Math.cos(phi1);
    var tanP = sinP / cosP;
    var denom = 1.0 - E2 * sinP * sinP;
    var N1 = A / Math.sqrt(denom);
    var T1 = tanP * tanP;
    var C1 = EP2 * cosP * cosP;
    var R1 = (A * (1.0 - E2)) / Math.pow(denom, 1.5);
    var D = (Number(x) - FE) / (N1 * K0);
    var d2 = D * D;
    var d3 = d2 * D;
    var d4 = d2 * d2;
    var d5 = d4 * D;
    var d6 = d4 * d2;

    var lat =
      phi1 -
      ((N1 * tanP) / R1) *
        (d2 / 2.0 -
          ((5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * EP2) * d4) /
            24.0 +
          ((61.0 +
            90.0 * T1 +
            298.0 * C1 +
            45.0 * T1 * T1 -
            252.0 * EP2 -
            3.0 * C1 * C1) *
            d6) /
            720.0);

    var lon =
      LON0 +
      (D -
        ((1.0 + 2.0 * T1 + C1) * d3) / 6.0 +
        ((5.0 -
          2.0 * C1 +
          28.0 * T1 -
          3.0 * C1 * C1 +
          8.0 * EP2 +
          24.0 * T1 * T1) *
          d5) /
          120.0) /
        cosP;

    return [(lon * 180.0) / Math.PI, (lat * 180.0) / Math.PI];
  }

  function normCdf(z) {
    // Abramowitz & Stegun 7.1.26 (< 1.5e-7 hata)
    var x = Number(z);
    var sign = x < 0 ? -1 : 1;
    var ax = Math.abs(x) / Math.SQRT2;
    var t = 1.0 / (1.0 + 0.3275911 * ax);
    var poly =
      ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
        0.284496736) *
        t +
        0.254829592) *
      t;
    var erf = 1.0 - poly * Math.exp(-ax * ax);
    return 0.5 * (1.0 + sign * erf);
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
    };
  }

  function randn(rng) {
    var u1 = rng();
    if (u1 < 1e-12) u1 = 1e-12;
    var u2 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  function percentileLinear(arr, q) {
    if (!arr || !arr.length) return 0.0;
    var sorted = Array.prototype.slice.call(arr).sort(function (a, b) {
      return a - b;
    });
    if (sorted.length === 1) return sorted[0];
    var pos = (q / 100.0) * (sorted.length - 1);
    var lo = Math.floor(pos);
    var hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    var frac = pos - lo;
    return sorted[lo] * (1.0 - frac) + sorted[hi] * frac;
  }

  return {
    decodeBase64Bytes: decodeBase64Bytes,
    decodeBitMatrix: decodeBitMatrix,
    getBit: getBit,
    decodeProbMatrix: decodeProbMatrix,
    lonLatToUtm35n: lonLatToUtm35n,
    utm35nToLonLat: utm35nToLonLat,
    normCdf: normCdf,
    mulberry32: mulberry32,
    randn: randn,
    percentileLinear: percentileLinear,
  };
});
