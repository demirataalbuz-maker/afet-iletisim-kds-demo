/* GL11 EK-1 Tarayıcı Deprem Simülatörü — Fizik ve Şiddet Motoru (site/sim/engine.js)
 *
 * Birebir Python eşleniği (41_fbs_rapid_shaking.py + sim_physics.py), sunucusuz çalışır
 * ve Node.js + tarayıcı (UMD) uyumludur.
 *
 * Doğrulanmış bilimsel kaynaklar:
 *  1) ASB14 R_jb GMPE (PGA, PGV medyan + toplam standart sapma):
 *     Akkar, S., Sandıkkaya, M. A., & Bommer, J. J. (2014). Empirical ground-motion models
 *     for point- and extended-source crustal earthquake scenarios in Europe and the Middle East.
 *     Bulletin of Earthquake Engineering, 12(1), 359–387, Table 4a (pp. 377–378).
 *     OpenQuake hazardlib AkkarEtAlRjb2014 (AKKAR_2014_RJB_MEAN.csv & STD_TOTAL.csv) ile < 1e-6 doğrulandı.
 *  2) Kırılma uzunluğu (WC94):
 *     Wells, D. L., & Coppersmith, K. J. (1994). New empirical relationships among magnitude,
 *     rupture length, rupture width, rupture area, and surface displacement.
 *     Bulletin of the Seismological Society of America, 84(4), 974–1002, Table 2A (p. 990):
 *     log10(L_km) = -3.55 + 0.74 * Mw (doğrultu atımlı yüzey/yüzeyaltı kırılma).
 *  3) MMI dönüşümü (Worden 2012):
 *     Worden, C. B., Gerstenberger, M. C., Rhoades, D. A., & Wald, D. J. (2012).
 *     Probabilistic relationships between ground-motion parameters and Modified Mercalli Intensity
 *     in California. BSSA, 102(1), 204–221, Table 1 (p. 208); resmi USGS esi-shakelib wgrw12.py.
 *  4) İsteğe bağlı USGS PAGER ampirik can kaybı aralığı (Türkiye TR):
 *     Jaiswal, K. S., Wald, D. J., & Hearne, M. (2009). USGS Open-File Report 2009-1136:
 *     Eq. (1)–(2) p. 7, Eq. (5)–(8) pp. 12–13, Turkey text pp. 27–28, Appendix II Table p. 49,
 *     Appendix III pp. 51–52, Fig. 17 p. 77; Jaiswal, K. S., & Wald, D. J. (2010),
 *     Earthquake Spectra 26(4):1017–1037; resmi USGS losspager v2.2 fatality.xml (commit 759a98a0f5e5,
 *     ccode="TR", status="InCountry", 81 deprem 1974–2005):
 *     theta = 11.067352, beta = 0.106337, zeta = 1.438822.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.SimEngine = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // 1) Akkar, Sandıkkaya & Bommer (2014) R_jb katsayıları (Table 4a, pp. 377–378)
  var ASB14_RJB_COEFFS = {
    pga: {
      a1: 1.85329, a2: 0.0029, a3: -0.02807, a4: -1.23452, a5: 0.2529, a6: 7.5,
      a7: -0.5096, a8: -0.1091, a9: 0.0937, c1: 6.75, Vcon: 1000.0, Vref: 750.0,
      c: 2.5, n: 3.2, b1: -0.41997, b2: -0.28846,
      phi: 0.6201, tau: 0.3501
    },
    pgv: {
      a1: 5.61201, a2: 0.0029, a3: -0.09980, a4: -0.98388, a5: 0.2529, a6: 7.5,
      a7: -0.5096, a8: -0.0616, a9: 0.0630, c1: 6.75, Vcon: 1000.0, Vref: 750.0,
      c: 2.5, n: 3.2, b1: -0.72057, b2: -0.19688,
      phi: 0.6014, tau: 0.3311
    }
  };

  var SIGMA_TOTAL_PGA = Math.sqrt(
    ASB14_RJB_COEFFS.pga.phi * ASB14_RJB_COEFFS.pga.phi +
    ASB14_RJB_COEFFS.pga.tau * ASB14_RJB_COEFFS.pga.tau
  );
  var SIGMA_TOTAL_PGV = Math.sqrt(
    ASB14_RJB_COEFFS.pgv.phi * ASB14_RJB_COEFFS.pgv.phi +
    ASB14_RJB_COEFFS.pgv.tau * ASB14_RJB_COEFFS.pgv.tau
  );

  // 2) Worden et al. (2012) BSSA 102(1):204-221 Table 1 (p. 208) & USGS esi-shakelib wgrw12.py
  var WGRW12_COEFFS = {
    pga: {
      C1: 1.78, C2: 1.55, C3: -1.60, C4: 3.70, C5: -0.91, C6: 1.02, C7: -0.17,
      T1: 1.57, T2: 4.22, SMMI: 0.66,
      lowC1: 1.71, lowC2: 2.08, lowT1: 0.14
    },
    pgv: {
      C1: 3.78, C2: 1.47, C3: 2.89, C4: 3.16, C5: 0.90, C6: 0.00, C7: -0.18,
      T1: 0.53, T2: 4.56, SMMI: 0.63,
      lowC1: 4.62, lowC2: 2.17, lowT1: -1.21
    }
  };
  var W_PGA_IV = 1.0 / (WGRW12_COEFFS.pga.SMMI * WGRW12_COEFFS.pga.SMMI);
  var W_PGV_IV = 1.0 / (WGRW12_COEFFS.pgv.SMMI * WGRW12_COEFFS.pgv.SMMI);
  var W_SUM_IV = W_PGA_IV + W_PGV_IV;
  var LOG10E = Math.LOG10E;
  var LOG10_981 = Math.log10(981.0);

  // 3) USGS PAGER Empirical Fatality Model — Turkey (TR)
  // Kaynak: Jaiswal, Wald & Hearne (2009) USGS OFR 2009-1136 (Eq. 1-2 s. 7, Eq. 8 s. 13,
  // Ek II s. 49, Ek III s. 51-52, Şek. 17 s. 77); Jaiswal & Wald (2010) Earthquake Spectra 26(4):1017-1037;
  // Resmi USGS losspager v2.2 fatality.xml (commit 759a98a0f5e5, ccode="TR", 81 deprem).
  var PAGER_TR = {
    ccode: "TR",
    theta: 11.067352,
    beta: 0.106337,
    zeta: 1.438822,
    n_cal_events: 81,
    source_citation:
      "Jaiswal & Wald (2010), Earthquake Spectra 26(4):1017–1037; USGS OFR 2009-1136 " +
      "(Eq. 1–2 s. 7, Ek II s. 49, Ek III s. 51–52); resmi USGS losspager v2.2 fatality.xml (ccode=TR)"
  };

  function _asb14RockLn(C, mag, rake, rjb) {
    var c1 = C.c1;
    var fMag = (mag <= c1 ? C.a2 * (mag - c1) : C.a7 * (mag - c1)) + C.a3 * (8.5 - mag) * (8.5 - mag);
    var fDist = (C.a4 + C.a5 * (mag - c1)) * Math.log(Math.sqrt(rjb * rjb + C.a6 * C.a6));
    var fn = (rake > -135.0 && rake < -45.0) ? 1.0 : 0.0;
    var fr = (rake > 45.0 && rake < 135.0) ? 1.0 : 0.0;
    return C.a1 + fMag + fDist + C.a8 * fn + C.a9 * fr;
  }

  function _asb14SiteLn(C, pgaRock, vs30) {
    var Vref = C.Vref;
    var Vcon = C.Vcon;
    if (vs30 < Vref) {
      var ratio = vs30 / Vref;
      var rn = Math.pow(ratio, C.n);
      return C.b1 * Math.log(ratio) + C.b2 * Math.log((pgaRock + C.c * rn) / ((pgaRock + C.c) * rn));
    }
    if (vs30 <= Vcon) {
      return C.b1 * Math.log(vs30 / Vref);
    }
    return C.b1 * Math.log(Vcon / Vref);
  }

  function asb14Rjb(mag, rake, rjbKm, vs30Ms) {
    var rjb = rjbKm > 0.0 ? rjbKm : 0.0;
    var vs30 = vs30Ms < 100.0 ? 100.0 : (vs30Ms > 2000.0 ? 2000.0 : vs30Ms);
    var cPga = ASB14_RJB_COEFFS.pga;
    var cPgv = ASB14_RJB_COEFFS.pgv;

    var lnPgaRock = _asb14RockLn(cPga, mag, rake, rjb);
    var pgaRock = Math.exp(lnPgaRock);
    var lnPga = lnPgaRock + _asb14SiteLn(cPga, pgaRock, vs30);
    var lnPgv = _asb14RockLn(cPgv, mag, rake, rjb) + _asb14SiteLn(cPgv, pgaRock, vs30);

    var pgaMed = Math.exp(lnPga);
    var pgvMed = Math.exp(lnPgv);
    return {
      pga_med: pgaMed,
      pgv_med: pgvMed,
      sigma_ln_pga: SIGMA_TOTAL_PGA,
      sigma_ln_pgv: SIGMA_TOTAL_PGV,
      pga_plus1: Math.exp(lnPga + SIGMA_TOTAL_PGA),
      pgv_plus1: Math.exp(lnPgv + SIGMA_TOTAL_PGV),
      pga_minus1: Math.exp(lnPga - SIGMA_TOTAL_PGA),
      pgv_minus1: Math.exp(lnPgv - SIGMA_TOTAL_PGV)
    };
  }

  function asb14RjbWithSigma(mag, rake, rjbKm, vs30Ms, nSigma) {
    var rjb = rjbKm > 0.0 ? rjbKm : 0.0;
    var vs30 = vs30Ms < 100.0 ? 100.0 : (vs30Ms > 2000.0 ? 2000.0 : vs30Ms);
    var s = nSigma || 0.0;
    var cPga = ASB14_RJB_COEFFS.pga;
    var cPgv = ASB14_RJB_COEFFS.pgv;
    var lnPgaRock = _asb14RockLn(cPga, mag, rake, rjb);
    var pgaRock = Math.exp(lnPgaRock);
    var lnPga = lnPgaRock + _asb14SiteLn(cPga, pgaRock, vs30) + s * SIGMA_TOTAL_PGA;
    var lnPgv = _asb14RockLn(cPgv, mag, rake, rjb) + _asb14SiteLn(cPgv, pgaRock, vs30) + s * SIGMA_TOTAL_PGV;
    return { pga: Math.exp(lnPga), pgv: Math.exp(lnPgv) };
  }

  function wc94LengthKm(mag) {
    return Math.pow(10.0, -3.55 + 0.74 * Number(mag));
  }

  // Birebir 41_fbs_rapid_shaking.py::compute_rjb_km_vectorized
  // segments: [[ax, ay, bx, by], ...] in planar meters; siteX/siteY arrays in planar meters -> km.
  function flattenSegments(polylines) {
    var segs = [];
    for (var p = 0; p < polylines.length; p++) {
      var line = polylines[p];
      if (!line || line.length < 2) continue;
      for (var i = 0; i < line.length - 1; i++) {
        var ax = line[i][0], ay = line[i][1];
        var bx = line[i + 1][0], by = line[i + 1][1];
        var abx = bx - ax, aby = by - ay;
        var ab2 = abx * abx + aby * aby;
        segs.push([ax, ay, abx, aby, ab2 > 1e-12 ? ab2 : 1.0]);
      }
    }
    return segs;
  }

  function computeRjbKmPlanar(siteX, siteY, polylines) {
    var segs = flattenSegments(polylines);
    var n = siteX.length;
    var out = new Float64Array(n);
    var m = segs.length;
    for (var i = 0; i < n; i++) {
      var px = siteX[i];
      var py = siteY[i];
      var minD2 = Infinity;
      for (var j = 0; j < m; j++) {
        var s = segs[j];
        var apx = px - s[0];
        var apy = py - s[1];
        var t = (apx * s[2] + apy * s[3]) / s[4];
        if (t < 0.0) t = 0.0;
        else if (t > 1.0) t = 1.0;
        var dx = px - (s[0] + t * s[2]);
        var dy = py - (s[1] + t * s[3]);
        var d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
      }
      out[i] = Math.sqrt(minD2) / 1000.0;
    }
    return out;
  }

  function pointToSegsKm(px, py, segs) {
    var minD2 = Infinity;
    for (var j = 0; j < segs.length; j++) {
      var s = segs[j];
      var apx = px - s[0];
      var apy = py - s[1];
      var t = (apx * s[2] + apy * s[3]) / s[4];
      if (t < 0.0) t = 0.0;
      else if (t > 1.0) t = 1.0;
      var dx = px - (s[0] + t * s[2]);
      var dy = py - (s[1] + t * s[3]);
      var d2 = dx * dx + dy * dy;
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2) / 1000.0;
  }

  // Yerel metrik projeksiyon (referans enlem/boylam etrafında WGS84 elipsoid eğrilik yarıçapları)
  function localMetersScale(refLatDeg) {
    var latRad = refLatDeg * Math.PI / 180.0;
    var sinL = Math.sin(latRad);
    var cosL = Math.cos(latRad);
    var a = 6378137.0;
    var e2 = 0.0066943799901413165;
    var denom = Math.sqrt(1.0 - e2 * sinL * sinL);
    var M = a * (1.0 - e2) / (denom * denom * denom);
    var N = a / denom;
    return {
      mPerDegLat: M * Math.PI / 180.0,
      mPerDegLon: N * cosL * Math.PI / 180.0
    };
  }

  function lonLatToLocalM(lon, lat, refLon, refLat, scale) {
    var sc = scale || localMetersScale(refLat);
    return [(lon - refLon) * sc.mPerDegLon, (lat - refLat) * sc.mPerDegLat];
  }

  function localMToLonLat(x, y, refLon, refLat, scale) {
    var sc = scale || localMetersScale(refLat);
    return [refLon + x / sc.mPerDegLon, refLat + y / sc.mPerDegLat];
  }

  // Worden et al. (2012) BSSA 102(1):204-221 Table 1 Eq. (6) & USGS esi-shakelib wgrw12.py
  // (Not: Eq. 6 saf yer hareketi-MMI tersinir bağıntısıdır; Kaliforniya M<=7,3 R_hypo artığı opsiyoneldir)
  function _wgrw12Single(lnAmp, isPgv, rjbKm, mag, useResidual) {
    var c = isPgv ? WGRW12_COEFFS.pgv : WGRW12_COEFFS.pga;
    var lamps = (isPgv ? 0.0 : LOG10_981) + lnAmp * LOG10E;
    var mmi;
    if (lamps < c.lowT1) {
      mmi = c.lowC1 + c.lowC2 * lamps;
    } else if (lamps < c.T1) {
      mmi = c.C1 + c.C2 * lamps;
    } else {
      mmi = c.C3 + c.C4 * lamps;
    }
    if (useResidual && rjbKm != null && mag != null) {
      var dClip = rjbKm < 10.0 ? 10.0 : (rjbKm > 300.0 ? 300.0 : rjbKm);
      var mClip = mag < 3.0 ? 3.0 : (mag > 7.3 ? 7.3 : mag);
      mmi += c.C5 + c.C6 * Math.log10(dClip) + c.C7 * mClip;
    }
    if (mmi < 1.0) mmi = 1.0;
    else if (mmi > 10.0) mmi = 10.0;
    return mmi;
  }

  function worden2012Mmi(pgaG, pgvCms, rjbKm, mag, useResidual) {
    var ur = Boolean(useResidual);
    var mmiPga = _wgrw12Single(Math.log(Math.max(pgaG, 1e-12)), false, rjbKm, mag, ur);
    var mmiPgv = _wgrw12Single(Math.log(Math.max(pgvCms, 1e-12)), true, rjbKm, mag, ur);
    var mmi = (W_PGA_IV * mmiPga + W_PGV_IV * mmiPgv) / W_SUM_IV;
    if (mmi < 1.0) mmi = 1.0;
    else if (mmi > 10.0) mmi = 10.0;
    return { mmi: mmi, mmiPga: mmiPga, mmiPgv: mmiPgv };
  }

  // Yüksek hassasiyetli erfc(x) (Cody / Press et al. Chebyshev yaklaşımı, mutlak/göreli hata < 1e-14)
  function erfcPrecise(x) {
    var z = Math.abs(x);
    var t = 2.0 / (2.0 + z);
    var ty = 4.0 * t - 2.0;
    // Press et al., Numerical Recipes 3rd ed., Chebyshev coeffs for erfc
    var cof = [
      -1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2,
      -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4,
      4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6,
      1.303655835580e-6, 1.5626441722e-8, -8.5238095915e-8,
      6.529054439e-9, 5.059343495e-9, -9.91364156e-10,
      -2.27365122e-10, 9.6467911e-11, 2.394038e-12,
      -6.886027e-12, 8.94487e-13, 3.13092e-13,
      -1.12708e-13, 3.81e-16, 7.106e-15,
      -1.523e-15, -9.4e-17, 1.21e-16, -2.8e-17
    ];
    var d = 0.0, dd = 0.0;
    for (var j = cof.length - 1; j > 0; j--) {
      var tmp = d;
      d = ty * d - dd + cof[j];
      dd = tmp;
    }
    var ans = t * Math.exp(-z * z + 0.5 * (cof[0] + ty * d) - dd);
    return x >= 0.0 ? ans : 2.0 - ans;
  }

  function normCdf(x) {
    return 0.5 * erfcPrecise(-x / Math.SQRT2);
  }

  function pagerFatalityRate(mmi) {
    if (mmi < 5.0) return 0.0;
    var s = mmi > 10.0 ? 10.0 : mmi;
    var z = Math.log(s / PAGER_TR.theta) / PAGER_TR.beta;
    return normCdf(z);
  }

  // USGS PAGER (Jaiswal & Wald 2010 / OFR 2009-1136 Eq. 1-2, Eq. 8, Appendix III; losspager v2.2 TR)
  // popByMmi: object mapping integer MMI 5..10 -> exposed population count
  // Tek sayı gösterilmez; PAGER aralıkları ve olasılıkları döndürülür.
  function pagerTurkeyFatality(popByMmi) {
    var expected = 0.0;
    for (var mmi = 5; mmi <= 10; mmi++) {
      var pop = Number((popByMmi && popByMmi[mmi]) || 0.0);
      if (pop > 0.0) {
        expected += pop * pagerFatalityRate(mmi);
      }
    }
    var G = PAGER_TR.zeta;
    var eAdj = expected + 0.00001;
    if (expected < 0.001) eAdj = 0.5 + 0.00001;

    var bins = [
      { key: "0", label: "0", lo: 0, hi: 1, alert: "green" },
      { key: "1-10", label: "1–10", lo: 1, hi: 10, alert: "yellow" },
      { key: "10-100", label: "10–100", lo: 10, hi: 100, alert: "yellow" },
      { key: "100-1000", label: "100–1.000", lo: 100, hi: 1000, alert: "orange" },
      { key: "1000-10000", label: "1.000–10.000", lo: 1000, hi: 10000, alert: "red" },
      { key: "10000-100000", label: "10.000–100.000", lo: 10000, hi: 100000, alert: "red" },
      { key: "100000+", label: "100.000+", lo: 100000, hi: Infinity, alert: "red" }
    ];

    var lnE = Math.log(eAdj);
    var alertProbs = { green: 0.0, yellow: 0.0, orange: 0.0, red: 0.0 };
    var binProbs = [];
    var modalBin = bins[0];
    var modalProb = -1.0;

    for (var i = 0; i < bins.length; i++) {
      var b = bins[i];
      var pHi = b.hi === Infinity ? 1.0 : normCdf((Math.log(b.hi + 0.00001) - lnE) / G);
      var pLo = b.lo === 0 ? 0.0 : normCdf((Math.log(b.lo + 0.00001) - lnE) / G);
      var prob = Math.max(0.0, pHi - pLo);
      alertProbs[b.alert] += prob;
      var item = { key: b.key, label: b.label, alert: b.alert, prob: prob };
      binProbs.push(item);
      if (prob > modalProb) {
        modalProb = prob;
        modalBin = b;
      }
    }

    // USGS PAGER alert level by expected median (OFR 2009-1136 Appendix III p. 51)
    var alertLevel = "green";
    var alertLabelTr = "Yeşil";
    var medianRangeLabel = "0";
    if (expected >= 100000) {
      alertLevel = "red"; alertLabelTr = "Kırmızı"; medianRangeLabel = "100.000+";
    } else if (expected >= 10000) {
      alertLevel = "red"; alertLabelTr = "Kırmızı"; medianRangeLabel = "10.000–100.000";
    } else if (expected >= 1000) {
      alertLevel = "red"; alertLabelTr = "Kırmızı"; medianRangeLabel = "1.000–10.000";
    } else if (expected >= 100) {
      alertLevel = "orange"; alertLabelTr = "Turuncu"; medianRangeLabel = "100–1.000";
    } else if (expected >= 10) {
      alertLevel = "yellow"; alertLabelTr = "Sarı"; medianRangeLabel = "10–100";
    } else if (expected >= 1) {
      alertLevel = "yellow"; alertLabelTr = "Sarı"; medianRangeLabel = "1–10";
    }

    return {
      expected_internal: expected,
      range_label: medianRangeLabel,
      modal_range_label: modalBin.label,
      alert_level: alertLevel,
      alert_label_tr: alertLabelTr,
      alert_probs: alertProbs,
      bin_probs: binProbs,
      params: PAGER_TR
    };
  }

  // ---- SİM2 Fay Seçimi ve WC94 Kırılma Çizimi (<= 30 km GAF-DB yakalama + zincirleme) ----
  function _polylineCumLengths(pts) {
    var cum = [0.0];
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0];
      var dy = pts[i][1] - pts[i - 1][1];
      cum.push(cum[i - 1] + Math.hypot(dx, dy));
    }
    return cum;
  }

  function _projectOntoPolyline(pts, cum, px, py) {
    var bestD2 = Infinity;
    var bestS = 0.0;
    for (var i = 0; i < pts.length - 1; i++) {
      var ax = pts[i][0], ay = pts[i][1];
      var bx = pts[i + 1][0], by = pts[i + 1][1];
      var abx = bx - ax, aby = by - ay;
      var ab2 = abx * abx + aby * aby;
      var t = ab2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby) / ab2 : 0.0;
      if (t < 0.0) t = 0.0;
      else if (t > 1.0) t = 1.0;
      var qx = ax + t * abx, qy = ay + t * aby;
      var d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestS = cum[i] + t * Math.sqrt(ab2);
      }
    }
    return { distM: Math.sqrt(bestD2), sM: bestS };
  }

  function _sliceOrExtendPolyline(pts, cum, sLo, sHi) {
    var L = cum[cum.length - 1];
    function endDir(atStart) {
      var pTip = atStart ? pts[0] : pts[pts.length - 1];
      var pIn = atStart ? pts[Math.min(3, pts.length - 1)] : pts[Math.max(0, pts.length - 4)];
      var vx = pTip[0] - pIn[0], vy = pTip[1] - pIn[1];
      var n = Math.hypot(vx, vy);
      return n > 1e-9 ? [vx / n, vy / n] : [1.0, 0.0];
    }
    function interpAt(s) {
      if (s <= 0.0) return pts[0];
      if (s >= L) return pts[pts.length - 1];
      for (var i = 0; i < cum.length - 1; i++) {
        if (s >= cum[i] && s <= cum[i + 1]) {
          var segL = cum[i + 1] - cum[i];
          var frac = segL > 1e-9 ? (s - cum[i]) / segL : 0.0;
          return [
            pts[i][0] + frac * (pts[i + 1][0] - pts[i][0]),
            pts[i][1] + frac * (pts[i + 1][1] - pts[i][1])
          ];
        }
      }
      return pts[pts.length - 1];
    }

    var out = [];
    if (sLo < 0.0) {
      var d0 = endDir(true);
      out.push([pts[0][0] + d0[0] * (-sLo), pts[0][1] + d0[1] * (-sLo)]);
    }
    var a = Math.max(0.0, sLo);
    var b = Math.min(L, sHi);
    if (b > a + 1.0) {
      out.push(interpAt(a));
      for (var i = 1; i < pts.length - 1; i++) {
        if (cum[i] > a + 1.0 && cum[i] < b - 1.0) out.push(pts[i]);
      }
      out.push(interpAt(b));
    } else if (a <= L && b >= 0.0) {
      out.push(interpAt(Math.max(0.0, Math.min(L, a))));
    }
    if (sHi > L) {
      var d1 = endDir(false);
      var last = pts[pts.length - 1];
      out.push([last[0] + d1[0] * (sHi - L), last[1] + d1[1] * (sHi - L)]);
    }
    if (out.length < 2) {
      var p0 = out[0] || pts[0];
      var de = endDir(false);
      out = [p0, [p0[0] + de[0] * 100.0, p0[1] + de[1] * 100.0]];
    }
    return out;
  }

  function buildRuptureFromClick(epiLon, epiLat, mag, faultsGeojson, maxSnapKm) {
    var snapKm = maxSnapKm == null ? 30.0 : maxSnapKm;
    var wcLenKm = wc94LengthKm(mag);
    var wcLenM = wcLenKm * 1000.0;
    var sc = localMetersScale(epiLat);
    var feats = (faultsGeojson && faultsGeojson.features) || [];

    var bestIdx = -1;
    var bestDistKm = Infinity;
    var projCache = [];

    for (var i = 0; i < feats.length; i++) {
      var cc = feats[i].geometry && feats[i].geometry.coordinates;
      if (!cc || cc.length < 2) {
        projCache.push(null);
        continue;
      }
      // Fast bbox filter (~1.5 deg)
      var near = false;
      for (var k = 0; k < cc.length; k++) {
        if (Math.abs(cc[k][0] - epiLon) < 2.0 && Math.abs(cc[k][1] - epiLat) < 2.0) {
          near = true; break;
        }
      }
      if (!near) {
        projCache.push(null);
        continue;
      }
      var pts = [];
      for (var k2 = 0; k2 < cc.length; k2++) {
        pts.push(lonLatToLocalM(cc[k2][0], cc[k2][1], epiLon, epiLat, sc));
      }
      var cum = _polylineCumLengths(pts);
      var pr = _projectOntoPolyline(pts, cum, 0.0, 0.0);
      projCache.push({ pts: pts, cum: cum });
      var dKm = pr.distM / 1000.0;
      if (dKm < bestDistKm) {
        bestDistKm = dKm;
        bestIdx = i;
      }
    }

    if (bestIdx < 0 || bestDistKm > snapKm) {
      return {
        isPointSource: true,
        faultName: null,
        faultIds: [],
        rakeDeg: 0.0,
        slipType: "Nokta kaynak",
        distToFaultKm: isFinite(bestDistKm) ? bestDistKm : null,
        wc94LengthKm: wcLenKm,
        ruptureLengthKm: 0.0,
        polylinesLonLat: [[[epiLon, epiLat], [epiLon + 0.0001, epiLat]]],
        polylinesLocalM: [[[0.0, 0.0], [10.0, 0.0]]],
        refLon: epiLon,
        refLat: epiLat,
        scale: sc,
        noteTr: "30 km içinde GAF-DB fay izi yok — nokta kaynak kullanılıyor."
      };
    }

    // Chain strike-consistent neighboring GAF-DB segments (gap <= 10 km, cos >= 0.25)
    var seedFeat = feats[bestIdx];
    var seedRake = Number(seedFeat.properties && seedFeat.properties.rake != null ? seedFeat.properties.rake : 0.0);
    var used = {};
    used[bestIdx] = true;
    var chainPts = projCache[bestIdx].pts.slice();
    var chainIds = [seedFeat.properties.id || ("GAF_" + bestIdx)];
    var chainNames = [seedFeat.properties.name || chainIds[0]];

    function uvec(p0, p1) {
      var vx = p1[0] - p0[0], vy = p1[1] - p0[1];
      var n = Math.hypot(vx, vy);
      return n > 1e-9 ? [vx / n, vy / n] : [1.0, 0.0];
    }

    function extendChain(fromBack) {
      var gapM = 10000.0;
      for (var iter = 0; iter < 15; iter++) {
        var tip = fromBack ? chainPts[chainPts.length - 1] : chainPts[0];
        var ref = fromBack
          ? chainPts[Math.max(0, chainPts.length - 4)]
          : chainPts[Math.min(chainPts.length - 1, 3)];
        var tDir = uvec(ref, tip);
        var bestJ = -1, bestSeq = null, bestScore = 1e9;
        for (var j = 0; j < feats.length; j++) {
          if (used[j] || !projCache[j]) continue;
          var jc = projCache[j].pts;
          var cands = [
            { start: jc[0], end: jc[jc.length - 1], seq: jc },
            { start: jc[jc.length - 1], end: jc[0], seq: jc.slice().reverse() }
          ];
          for (var ci = 0; ci < 2; ci++) {
            var dEp = Math.hypot(tip[0] - cands[ci].start[0], tip[1] - cands[ci].start[1]);
            if (dEp > gapM) continue;
            var sDir = uvec(cands[ci].start, cands[ci].end);
            var cosA = tDir[0] * sDir[0] + tDir[1] * sDir[1];
            if (cosA < 0.25) continue;
            var scVal = (dEp / 1000.0) - 1.5 * cosA;
            if (scVal < bestScore) {
              bestScore = scVal;
              bestJ = j;
              bestSeq = cands[ci].seq;
            }
          }
        }
        if (bestJ < 0) break;
        used[bestJ] = true;
        if (fromBack) {
          chainPts = chainPts.concat(bestSeq);
          chainIds.push(feats[bestJ].properties.id || ("GAF_" + bestJ));
        } else {
          chainPts = bestSeq.slice().reverse().concat(chainPts);
          chainIds.unshift(feats[bestJ].properties.id || ("GAF_" + bestJ));
        }
        var nm = feats[bestJ].properties.name;
        if (nm && chainNames.indexOf(nm) === -1) chainNames.push(nm);
        // Stop growing once chain comfortably exceeds WC94 length
        var cumNow = _polylineCumLengths(chainPts);
        if (cumNow[cumNow.length - 1] > wcLenM * 1.6) break;
      }
    }

    extendChain(true);
    extendChain(false);

    var cumChain = _polylineCumLengths(chainPts);
    var chainLenKm = cumChain[cumChain.length - 1] / 1000.0;
    var prEpi = _projectOntoPolyline(chainPts, cumChain, 0.0, 0.0);
    var sLo = prEpi.sM - 0.5 * wcLenM;
    var sHi = prEpi.sM + 0.5 * wcLenM;
    var rupPtsM = _sliceOrExtendPolyline(chainPts, cumChain, sLo, sHi);
    var rupCum = _polylineCumLengths(rupPtsM);
    var rupLenKm = rupCum[rupCum.length - 1] / 1000.0;
    var rupLonLat = rupPtsM.map(function (pt) {
      return localMToLonLat(pt[0], pt[1], epiLon, epiLat, sc);
    });

    return {
      isPointSource: false,
      faultName: chainNames.slice(0, 3).join(" / "),
      faultIds: chainIds,
      rakeDeg: seedRake,
      slipType: (seedFeat.properties && seedFeat.properties.slip) || "Strike-Slip",
      distToFaultKm: bestDistKm,
      chainLengthKm: chainLenKm,
      wc94LengthKm: wcLenKm,
      ruptureLengthKm: rupLenKm,
      polylinesLonLat: [rupLonLat],
      polylinesLocalM: [rupPtsM],
      refLon: epiLon,
      refLat: epiLat,
      scale: sc,
      noteTr: chainLenKm < wcLenKm
        ? "Seçilen fay zinciri WC94 uzunluğundan kısa olduğu için doğrultu boyunca uzatıldı."
        : "Kırılma GAF-DB fay izi boyunca WC94 uzunluğuyla çizildi."
    };
  }

  return {
    ASB14_RJB_COEFFS: ASB14_RJB_COEFFS,
    SIGMA_TOTAL_PGA: SIGMA_TOTAL_PGA,
    SIGMA_TOTAL_PGV: SIGMA_TOTAL_PGV,
    WGRW12_COEFFS: WGRW12_COEFFS,
    PAGER_TR: PAGER_TR,
    asb14Rjb: asb14Rjb,
    asb14RjbWithSigma: asb14RjbWithSigma,
    wc94LengthKm: wc94LengthKm,
    flattenSegments: flattenSegments,
    computeRjbKmPlanar: computeRjbKmPlanar,
    pointToSegsKm: pointToSegsKm,
    localMetersScale: localMetersScale,
    lonLatToLocalM: lonLatToLocalM,
    localMToLonLat: localMToLonLat,
    worden2012Mmi: worden2012Mmi,
    erfcPrecise: erfcPrecise,
    normCdf: normCdf,
    pagerFatalityRate: pagerFatalityRate,
    pagerTurkeyFatality: pagerTurkeyFatality,
    buildRuptureFromClick: buildRuptureFromClick
  };
});
