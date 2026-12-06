/* İstanbul 55-Senaryo Eşleştiricisi ve Belirsizlik Ölçütü (G3)
 * Tarayıcı (window.IST_MATCHER) ve Node.js (module.exports) uyumlu UMD modülü.
 * Kaynak: yigit/istanbul_pilot/web*_gba_k075/senaryolar.json + plan_sebeke.geojson + ip14_ozet.json
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.IST_MATCHER = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var DISTRICTS = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"];
  var DEFAULT_SIGMA_LOG10_PGA = 0.15; // VARSAYIM: ShakeMap ilçe medyan PGA belirsizliği
  var DEFAULT_SIGMA_M = 0.25;         // VARSAYIM: ilk dakika büyüklük tahmin belirsizliği
  var OUT_OF_LIBRARY_RMSE = 0.30;     // log10(g) >= 0,30 (~2x PGA farkı)
  var MIN_SIGNIFICANT_PGA_G = 0.02;   // 0,02 g altı İstanbul için kütüphane dışı zayıf sarsıntı

  function log10Safe(v) {
    return Math.log(Math.max(Number(v) || 0, 1e-4)) / Math.LN10;
  }

  function weightedQuantile(pairs, q) {
    // pairs: Array<[val, weight]>
    if (!pairs.length) return 0;
    var sorted = pairs.slice().sort(function (a, b) { return a[0] - b[0]; });
    var cum = 0;
    for (var i = 0; i < sorted.length; i++) {
      cum += sorted[i][1];
      if (cum >= q) return sorted[i][0];
    }
    return sorted[sorted.length - 1][0];
  }

  function haversineKm(lon1, lat1, lon2, lat2) {
    var rLat = ((lat1 + lat2) * 0.5) * Math.PI / 180.0;
    var dx = (lon2 - lon1) * 111.32 * Math.cos(rLat);
    var dy = (lat2 - lat1) * 111.056;
    return Math.hypot(dx, dy);
  }

  function matchScenarios(matrix, obs, opts) {
    if (!matrix || !Array.isArray(matrix.senaryolar) || !matrix.senaryolar.length) {
      throw new Error("Geçersiz senaryo matrisi.");
    }
    obs = obs || {};
    opts = opts || {};
    var pgaObs = obs.pga_g || {};
    var sigmaLog10 = (opts.sigmaLog10 != null && opts.sigmaLog10 > 0) ? Number(opts.sigmaLog10) : DEFAULT_SIGMA_LOG10_PGA;
    var sigmaM = (opts.sigmaM != null && opts.sigmaM > 0) ? Number(opts.sigmaM) : DEFAULT_SIGMA_M;
    var useMag = opts.useMag !== false;

    var usedDistricts = [];
    for (var di = 0; di < DISTRICTS.length; di++) {
      var slug = DISTRICTS[di];
      var val = Number(pgaObs[slug]);
      if (isFinite(val) && val > 0) {
        usedDistricts.push(slug);
      }
    }
    if (!usedDistricts.length) {
      throw new Error("En az bir ilçe için pozitif PGA (g) değeri gereklidir.");
    }

    var hasMag = useMag && obs.M != null && isFinite(Number(obs.M));
    var obsMag = hasMag ? Number(obs.M) : null;
    var dof = usedDistricts.length + (hasMag ? 1 : 0);

    var maxObsPga = 0;
    for (var u = 0; u < usedDistricts.length; u++) {
      var pv = Number(pgaObs[usedDistricts[u]]);
      if (pv > maxObsPga) maxObsPga = pv;
    }

    var scored = [];
    var minChi2 = Infinity;
    for (var i = 0; i < matrix.senaryolar.length; i++) {
      var s = matrix.senaryolar[i];
      var sqLogSum = 0;
      var chi2Pga = 0;
      for (var j = 0; j < usedDistricts.length; j++) {
        var dSlug = usedDistricts[j];
        var sPga = (s.ilceler && s.ilceler[dSlug]) ? s.ilceler[dSlug].pga_g : 1e-4;
        var diffLog = log10Safe(pgaObs[dSlug]) - log10Safe(sPga);
        sqLogSum += diffLog * diffLog;
        var z = diffLog / sigmaLog10;
        chi2Pga += z * z;
      }
      var rmseLog10 = Math.sqrt(sqLogSum / usedDistricts.length);
      var chi2 = chi2Pga;
      if (hasMag) {
        var zm = (obsMag - Number(s.M)) / sigmaM;
        chi2 += zm * zm;
      }
      var distCombined = Math.sqrt(chi2 / dof);
      if (chi2 < minChi2) minChi2 = chi2;

      scored.push({
        id: s.id,
        M: s.M,
        merkez_km: s.merkez_km,
        kirilma_km: s.kirilma_km,
        ilceler: s.ilceler,
        toplam_yikilan_bina: s.toplam_yikilan_bina,
        rmse_log10_pga: rmseLog10,
        chi2: chi2,
        dist_combined: distCombined,
        weight: 0
      });
    }

    var weightSum = 0;
    for (var k = 0; k < scored.length; k++) {
      var w = Math.exp(-0.5 * (scored[k].chi2 - minChi2));
      scored[k].weight = w;
      weightSum += w;
    }
    for (var k2 = 0; k2 < scored.length; k2++) {
      scored[k2].weight = weightSum > 0 ? scored[k2].weight / weightSum : (1.0 / scored.length);
    }

    scored.sort(function (a, b) {
      if (Math.abs(a.chi2 - b.chi2) > 1e-12) return a.chi2 - b.chi2;
      if (Math.abs(a.rmse_log10_pga - b.rmse_log10_pga) > 1e-12) return a.rmse_log10_pga - b.rmse_log10_pga;
      return a.id - b.id;
    });

    var best = scored[0];
    var runnerUp = scored.length > 1 ? scored[1] : scored[0];
    var top5 = scored.slice(0, 5);
    var pTop5 = 0;
    for (var t = 0; t < top5.length; t++) pTop5 += top5[t].weight;

    var w2Sum = 0;
    var m76Share = 0;
    for (var m = 0; m < scored.length; m++) {
      w2Sum += scored[m].weight * scored[m].weight;
      if (Number(scored[m].M) === 7.6) m76Share += scored[m].weight;
    }
    var nEff = w2Sum > 0 ? 1.0 / w2Sum : scored.length;
    var pTop1 = best.weight;
    var gapD2MinusD1 = runnerUp.rmse_log10_pga - best.rmse_log10_pga;

    var outOfLibrary = (maxObsPga < MIN_SIGNIFICANT_PGA_G) || (best.rmse_log10_pga > OUT_OF_LIBRARY_RMSE);
    var uncertaintyLevel = "yuksek";
    var uncertaintyLabel = "Yüksek belirsizlik";
    if (outOfLibrary) {
      uncertaintyLevel = "kutuphane_disi";
      uncertaintyLabel = maxObsPga < MIN_SIGNIFICANT_PGA_G ? "Kütüphane dışı (zayıf sarsıntı)" : "Kütüphane dışı (yüksek uzaklık)";
    } else if (nEff <= 2.5 && pTop1 >= 0.45) {
      uncertaintyLevel = "dusuk";
      uncertaintyLabel = "Düşük belirsizlik";
    } else if (nEff <= 8.0 && pTop1 >= 0.15) {
      uncertaintyLevel = "orta";
      uncertaintyLabel = "Orta belirsizlik";
    }

    function summarizeField(extractor) {
      var mean = 0;
      var pairs = [];
      for (var idx = 0; idx < scored.length; idx++) {
        var val = extractor(scored[idx]);
        var wt = scored[idx].weight;
        mean += val * wt;
        pairs.push([val, wt]);
      }
      return {
        mean: Math.round(mean * 10) / 10,
        p10: Math.round(weightedQuantile(pairs, 0.10) * 10) / 10,
        p50: Math.round(weightedQuantile(pairs, 0.50) * 10) / 10,
        p90: Math.round(weightedQuantile(pairs, 0.90) * 10) / 10
      };
    }

    var weightedYikilan = {
      toplam: summarizeField(function (s) { return s.toplam_yikilan_bina; })
    };
    for (var dIdx = 0; dIdx < DISTRICTS.length; dIdx++) {
      (function (slugName) {
        weightedYikilan[slugName] = summarizeField(function (s) {
          return (s.ilceler && s.ilceler[slugName]) ? s.ilceler[slugName].yikilan_bina : 0;
        });
      })(DISTRICTS[dIdx]);
    }

    return {
      best: best,
      runner_up: runnerUp,
      top5: top5,
      gap_d2_minus_d1: gapD2MinusD1,
      p_top1: pTop1,
      p_top5: pTop5,
      n_eff: nEff,
      weighted_yikilan: weightedYikilan,
      max_obs_pga_g: maxObsPga,
      out_of_library: outOfLibrary,
      uncertainty_level: uncertaintyLevel,
      uncertainty_label_tr: uncertaintyLabel,
      recommended_plan_tier: m76Share >= 0.5 ? "m76" : "all",
      m76_posterior_share: m76Share,
      used_districts: usedDistricts,
      used_mag: hasMag,
      obs_mag: obsMag,
      sigma_log10_pga: sigmaLog10,
      sigma_m: sigmaM
    };
  }

  function parseShakeMapJson(rawText, matrix) {
    var obj;
    try {
      obj = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
    } catch (_e) {
      throw new Error("JSON çözümlenemedi.");
    }
    if (!obj || typeof obj !== "object") {
      throw new Error("Geçersiz ShakeMap JSON nesnesi.");
    }

    // 1. Basit biçim: { M?, pga_g: { bakirkoy, fatih, zeytinburnu, avcilar } }
    if (obj.pga_g && typeof obj.pga_g === "object") {
      return {
        M: obj.M != null && isFinite(Number(obj.M)) ? Number(obj.M) : null,
        pga_g: obj.pga_g,
        source_format: "district_pga_json"
      };
    }

    // 2. GeoJSON istasyon noktaları: FeatureCollection (properties.pga veya properties.pga_g)
    if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
      if (!matrix || !matrix.ilceler) {
        throw new Error("GeoJSON ShakeMap eşlemesi için ilçe merkezleri gerekli.");
      }
      var rawPgas = [];
      var pts = [];
      for (var i = 0; i < obj.features.length; i++) {
        var f = obj.features[i];
        var g = f && f.geometry;
        var p = (f && f.properties) || {};
        if (!g || g.type !== "Point" || !Array.isArray(g.coordinates) || g.coordinates.length < 2) continue;
        var rawVal = p.pga_g != null ? Number(p.pga_g) : Number(p.pga);
        if (!isFinite(rawVal) || rawVal <= 0) continue;
        rawPgas.push(rawVal);
        pts.push({ lon: Number(g.coordinates[0]), lat: Number(g.coordinates[1]), val: rawVal });
      }
      if (!pts.length) {
        throw new Error("GeoJSON içinde geçerli Point ve pga/pga_g alanı bulunamadı.");
      }
      // Medyan > 5 ise %g kabul et (USGS ShakeMap istasyonları sıkça %g verir)
      var sortedVals = rawPgas.slice().sort(function (a, b) { return a - b; });
      var medVal = sortedVals[Math.floor(sortedVals.length / 2)];
      var scale = medVal > 5.0 ? 0.01 : 1.0;

      var buckets = { bakirkoy: [], fatih: [], zeytinburnu: [], avcilar: [] };
      for (var k = 0; k < pts.length; k++) {
        var bestSlug = null;
        var bestDist = Infinity;
        for (var d = 0; d < DISTRICTS.length; d++) {
          var s = DISTRICTS[d];
          var meta = matrix.ilceler[s];
          if (!meta) continue;
          var km = haversineKm(pts[k].lon, pts[k].lat, meta.center_lon, meta.center_lat);
          if (km < bestDist) {
            bestDist = km;
            bestSlug = s;
          }
        }
        if (bestSlug && bestDist <= 30.0) {
          buckets[bestSlug].push(pts[k].val * scale);
        }
      }

      var pgaByDist = {};
      for (var d2 = 0; d2 < DISTRICTS.length; d2++) {
        var sn = DISTRICTS[d2];
        var arr = buckets[sn].slice().sort(function (a, b) { return a - b; });
        if (arr.length) {
          pgaByDist[sn] = arr[Math.floor(arr.length / 2)];
        }
      }
      if (!Object.keys(pgaByDist).length) {
        throw new Error("İstasyonların 30 km içinde İstanbul pilot ilçesi bulunamadı.");
      }
      var magVal = obj.M != null ? Number(obj.M) : (obj.properties && obj.properties.mag != null ? Number(obj.properties.mag) : null);
      return {
        M: magVal != null && isFinite(magVal) ? magVal : null,
        pga_g: pgaByDist,
        source_format: scale === 0.01 ? "geojson_station_pct_g" : "geojson_station_g"
      };
    }

    throw new Error("Desteklenen ShakeMap biçimi: {M, pga_g:{...}} veya Point GeoJSON.");
  }

  return {
    DISTRICTS: DISTRICTS,
    DEFAULT_SIGMA_LOG10_PGA: DEFAULT_SIGMA_LOG10_PGA,
    DEFAULT_SIGMA_M: DEFAULT_SIGMA_M,
    OUT_OF_LIBRARY_RMSE: OUT_OF_LIBRARY_RMSE,
    MIN_SIGNIFICANT_PGA_G: MIN_SIGNIFICANT_PGA_G,
    matchScenarios: matchScenarios,
    parseShakeMapJson: parseShakeMapJson
  };
});
