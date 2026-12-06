(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./motor_codec.js"));
  } else {
    root.IP14Engine = factory(root.MotorCodec);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Codec) {
  "use strict";

  var ENERGY_LABELS = {
    "0": "Sabit elektrik kaybı p_enerji = %0 [VARSAYIM]",
    "0.1": "Sabit elektrik kaybı p_enerji = %10 [VARSAYIM]",
    "0.275": "Sabit elektrik kaybı p_enerji = %27,5 (ana varsayım, 6 Şubat referansı) [VARSAYIM]",
    "0.5": "Sabit elektrik kaybı p_enerji = %50 [VARSAYIM]",
    "0.75": "Sabit elektrik kaybı p_enerji = %75 [VARSAYIM]",
    "hazus_essm_ankrajli": "Hazus 6.1 ESSM ankrajlı TM sarsıntı kesintisi (model tahmini) [VARSAYIM]",
    "hazus": "Hazus 6.1 ESSM ankrajsız TM sarsıntı kesintisi (model tahmini) [VARSAYIM]",
  };

  function prepareMotor(raw) {
    if (raw && raw.__prepared) return raw;
    var hucreX = Float64Array.from(raw.hucre.x);
    var hucreY = Float64Array.from(raw.hucre.y);
    var hucrePop = Float64Array.from(raw.hucre.nufus);
    var adayX = Float64Array.from(raw.aday.x);
    var adayY = Float64Array.from(raw.aday.y);
    var adayOk = raw.aday.erisimli;
    var adayOsm = raw.aday.osm_id;
    var nA = adayX.length;

    var adayLon = raw.aday.lon ? Float64Array.from(raw.aday.lon) : new Float64Array(nA);
    var adayLat = raw.aday.lat ? Float64Array.from(raw.aday.lat) : new Float64Array(nA);
    if (!raw.aday.lon || !raw.aday.lat) {
      for (var i = 0; i < nA; i++) {
        var ll = Codec.utm35nToLonLat(adayX[i], adayY[i]);
        adayLon[i] = ll[0];
        adayLat[i] = ll[1];
      }
    }

    var ulasMat = Codec.decodeBitMatrix(raw.ulas);
    var pCatiMat = Codec.decodeProbMatrix(raw.p_cati);
    var pEnerjiMats = {};
    if (raw.p_enerji) {
      Object.keys(raw.p_enerji).forEach(function (k) {
        pEnerjiMats[k] = Codec.decodeProbMatrix(raw.p_enerji[k]);
      });
    }

    var nR = raw.senaryo_of_gerceklesme.length;
    var soc = Int32Array.from(raw.senaryo_of_gerceklesme);
    var westCols = [];
    var eastCols = [];
    var allCols = [];
    var ulasMean = new Float64Array(nA);
    for (var r = 0; r < nR; r++) {
      allCols.push(r);
      if (raw.bati[r]) westCols.push(r);
      else eastCols.push(r);
    }
    for (var a = 0; a < nA; a++) {
      var hits = 0;
      for (var c = 0; c < nR; c++) {
        hits += Codec.getBit(ulasMat, a, c);
      }
      ulasMean[a] = hits / Math.max(1, nR);
    }

    return {
      __prepared: true,
      ilce: raw.ilce,
      sabitler: raw.sabitler || {},
      nH: hucreX.length,
      nA: nA,
      nR: nR,
      nS: pCatiMat.cols,
      hucreX: hucreX,
      hucreY: hucreY,
      hucrePop: hucrePop,
      adayX: adayX,
      adayY: adayY,
      adayOk: adayOk,
      adayOsm: adayOsm,
      adayLon: adayLon,
      adayLat: adayLat,
      ulasMat: ulasMat,
      ulasMean: ulasMean,
      pCatiMat: pCatiMat,
      pEnerjiMats: pEnerjiMats,
      soc: soc,
      westCols: Int32Array.from(westCols),
      eastCols: Int32Array.from(eastCols),
      allCols: Int32Array.from(allCols),
      nbrCache: {},
    };
  }

  function getNeighbors(prep, radiusM) {
    var key = String(Math.round(Number(radiusM)));
    if (prep.nbrCache[key]) return prep.nbrCache[key];

    var R2 = Number(radiusM) * Number(radiusM);
    var nA = prep.nA;
    var nH = prep.nH;
    var ax = prep.adayX;
    var ay = prep.adayY;
    var px = prep.hucreX;
    var py = prep.hucreY;
    var ok = prep.adayOk;
    var out = new Array(nA);

    for (var i = 0; i < nA; i++) {
      if (!ok[i]) {
        out[i] = new Int32Array(0);
        continue;
      }
      var x0 = ax[i];
      var y0 = ay[i];
      var list = [];
      for (var h = 0; h < nH; h++) {
        var dx = x0 - px[h];
        var dy = y0 - py[h];
        var d2 = dx * dx + dy * dy;
        if (d2 <= R2) {
          list.push(h, Math.sqrt(d2));
        }
      }
      // Yiğit ip14/ip37 ile birebir: np.argsort(d[i, h], kind="stable") (önce mesafe, eşitlikte küçük hücre indisi)
      var pairs = new Array(list.length >> 1);
      for (var p = 0; p < pairs.length; p++) {
        pairs[p] = { h: list[p * 2], d: list[p * 2 + 1] };
      }
      pairs.sort(function (u, v) {
        return u.d !== v.d ? u.d - v.d : u.h - v.h;
      });
      var arr = new Int32Array(pairs.length);
      for (var p2 = 0; p2 < pairs.length; p2++) {
        arr[p2] = pairs[p2].h;
      }
      out[i] = arr;
    }

    prep.nbrCache[key] = out;
    return out;
  }

  function buildFoldReach(prep, cols, excludedSet) {
    var nA = prep.nA;
    var m = cols.length;
    var reach = new Array(nA);
    var ulasMat = prep.ulasMat;
    for (var i = 0; i < nA; i++) {
      if (!prep.adayOk[i] || (excludedSet && excludedSet[String(prep.adayOsm[i])])) {
        reach[i] = null;
        continue;
      }
      var rList = [];
      for (var k = 0; k < m; k++) {
        if (Codec.getBit(ulasMat, i, cols[k])) {
          rList.push(k);
        }
      }
      reach[i] = rList.length ? Int32Array.from(rList) : null;
    }
    return reach;
  }

  function ustlen(kalan, nH, rList, nbrs, cap) {
    if (!rList || !rList.length || !nbrs.length) return;
    for (var k = 0; k < rList.length; k++) {
      var base = rList[k] * nH;
      var rem = cap;
      for (var j = 0; j < nbrs.length; j++) {
        var idx = base + nbrs[j];
        var v = kalan[idx];
        if (v <= 0) continue;
        if (v >= rem) {
          kalan[idx] = v - rem;
          rem = 0;
          break;
        }
        kalan[idx] = 0;
        rem -= v;
      }
    }
  }

  function computeMarginalGain(kalan, nH, rList, nbrs, cap) {
    var total = 0.0;
    for (var k = 0; k < rList.length; k++) {
      var base = rList[k] * nH;
      var s = 0.0;
      for (var j = 0; j < nbrs.length; j++) {
        s += kalan[base + nbrs[j]];
      }
      total += s < cap ? s : cap;
    }
    return total;
  }

  function acgozlu(prep, cols, talepFold, nbrsTable, reach, cap, nMax) {
    var nH = prep.nH;
    var nA = prep.nA;
    var kalan = new Float64Array(talepFold);

    // Minoux tembel açgözlü (ip14/ip37 ile birebir sonuç: azalan üst sınır + küçük indisle eşitlik bozma)
    var active = [];
    for (var i = 0; i < nA; i++) {
      if (!reach[i] || !nbrsTable[i].length) continue;
      var initG = computeMarginalGain(kalan, nH, reach[i], nbrsTable[i], cap);
      active.push({ idx: i, ub: initG });
    }

    var sec = [];
    for (var step = 0; step < nMax; step++) {
      if (!active.length) break;
      active.sort(function (a, b) {
        return b.ub !== a.ub ? b.ub - a.ub : a.idx - b.idx;
      });
      var bestPos = -1;
      var bestIdx = -1;
      var bestGain = -1.0;

      for (var k = 0; k < active.length; k++) {
        var cand = active[k];
        // Sıkı '<': eşit üst sınırda küçük indisi asla atlama
        if (cand.ub < bestGain) break;
        var g = computeMarginalGain(kalan, nH, reach[cand.idx], nbrsTable[cand.idx], cap);
        cand.ub = g;
        if (g > bestGain || (g === bestGain && cand.idx < bestIdx)) {
          bestGain = g;
          bestIdx = cand.idx;
          bestPos = k;
        }
      }
      if (bestPos < 0 || bestGain < 0) break;
      sec.push(bestIdx);
      active.splice(bestPos, 1);
      ustlen(kalan, nH, reach[bestIdx], nbrsTable[bestIdx], cap);
    }
    return sec;
  }

  function evaluateSelected(prep, selected, cols, talepEval, nbrsTable, reachEval, cap) {
    var nH = prep.nH;
    var m = cols.length;
    var kalan = new Float64Array(talepEval);
    var denom = new Float64Array(m);
    for (var r = 0; r < m; r++) {
      var base = r * nH;
      var s = 0.0;
      for (var h = 0; h < nH; h++) {
        s += talepEval[base + h];
      }
      denom[r] = s > 1e-9 ? s : 1e-9;
    }

    var curve = [];
    for (var step = 0; step < selected.length; step++) {
      var candIdx = selected[step];
      if (reachEval[candIdx]) {
        ustlen(kalan, nH, reachEval[candIdx], nbrsTable[candIdx], cap);
      }
      var covs = new Array(m);
      var sumCov = 0.0;
      for (var r2 = 0; r2 < m; r2++) {
        var b2 = r2 * nH;
        var rem = 0.0;
        for (var h2 = 0; h2 < nH; h2++) {
          rem += kalan[b2 + h2];
        }
        var c = 1.0 - rem / denom[r2];
        covs[r2] = c;
        sumCov += c;
      }
      curve.push({
        n: step + 1,
        ortalama: sumCov / Math.max(1, m),
        kotu_p10: Codec.percentileLinear(covs, 10),
      });
    }
    var last = curve.length ? curve[curve.length - 1] : { ortalama: 0.0, kotu_p10: 0.0 };
    return {
      ortalama: last.ortalama,
      kotu_p10: last.kotu_p10,
      curve: curve,
    };
  }

  function buildDemandFold(prep, cols, scenarioDemand) {
    var nH = prep.nH;
    var nS = prep.nS;
    var m = cols.length;
    var out = new Float64Array(m * nH);
    var soc = prep.soc;
    for (var r = 0; r < m; r++) {
      var s = soc[cols[r]];
      var base = r * nH;
      for (var h = 0; h < nH; h++) {
        out[base + h] = scenarioDemand[h * nS + s];
      }
    }
    return out;
  }

  function buildPopFold(prep, cols) {
    var nH = prep.nH;
    var m = cols.length;
    var pp = prep.hucrePop;
    var out = new Float64Array(m * nH);
    for (var r = 0; r < m; r++) {
      out.set(pp, r * nH);
    }
    return out;
  }

  function computeAnaPlanPoints(prep, scenarioDemand, nbrsTable, reachAll, cap, nCow) {
    var talepAll = buildDemandFold(prep, prep.allCols, scenarioDemand);
    var selected = acgozlu(prep, prep.allCols, talepAll, nbrsTable, reachAll, cap, nCow);
    var nH = prep.nH;
    var m = prep.nR;
    var kalan = new Float64Array(talepAll);
    var rowSums = new Float64Array(m);
    for (var r = 0; r < m; r++) {
      var b = r * nH;
      var s = 0.0;
      for (var h = 0; h < nH; h++) s += kalan[b + h];
      rowSums[r] = s;
    }

    var points = [];
    for (var step = 0; step < selected.length; step++) {
      var idx = selected[step];
      ustlen(kalan, nH, reachAll[idx], nbrsTable[idx], cap);
      var servedTotal = 0.0;
      for (var r2 = 0; r2 < m; r2++) {
        var b2 = r2 * nH;
        var after = 0.0;
        for (var h2 = 0; h2 < nH; h2++) after += kalan[b2 + h2];
        servedTotal += rowSums[r2] - after;
        rowSums[r2] = after;
      }
      points.push({
        sira: step + 1,
        idx: idx,
        osm_id: prep.adayOsm[idx],
        lon: prep.adayLon[idx],
        lat: prep.adayLat[idx],
        dayaniklilik: Number(prep.ulasMean[idx].toFixed(4)),
        ortalama_karsilanan_kisi: Math.round(servedTotal / Math.max(1, m)),
      });
    }
    return points;
  }

  function solveLivePlan(rawOrPrep, opts) {
    var t0 = Date.now();
    var prep = prepareMotor(rawOrPrep);
    var o = opts || {};
    var nCow = Math.max(1, Math.min(20, Math.round(Number(o.nCow != null ? o.nCow : 10))));
    var cap = Number(o.capacity != null ? o.capacity : 8000);
    var radiusM = Number(o.radiusM != null ? o.radiusM : 1000);
    var energyMode = String(o.energyMode != null ? o.energyMode : "0.275");
    var computeAnaPlan = o.computeAnaPlan !== false;

    var nH = prep.nH;
    var nS = prep.nS;
    var pCati = prep.pCatiMat.data;
    var pp = prep.hucrePop;
    var peMat = prep.pEnerjiMats[energyMode] ? prep.pEnerjiMats[energyMode].data : null;
    var peScalar = peMat ? 0.0 : Number(energyMode);
    if (!peMat && isNaN(peScalar)) {
      throw new Error("Bilinmeyen enerji kipi: " + energyMode);
    }

    var scenarioDemand = new Float64Array(nH * nS);
    for (var idx = 0; idx < nH * nS; idx++) {
      var pc = pCati[idx];
      var pe = peMat ? peMat[idx] : peScalar;
      var h = (idx / nS) | 0;
      scenarioDemand[idx] = pp[h] * (1.0 - (1.0 - pc) * (1.0 - pe));
    }

    // Medyan ve p90 kayıp nüfus (220 gerçekleşme üzerinde)
    var lossPerR = [];
    for (var r = 0; r < prep.nR; r++) {
      var s = prep.soc[r];
      var ls = 0.0;
      for (var h2 = 0; h2 < nH; h2++) {
        ls += scenarioDemand[h2 * nS + s];
      }
      lossPerR.push(ls);
    }

    var excludedSet = null;
    var excludedCount = 0;
    if (Array.isArray(o.excludedOsmIds) && o.excludedOsmIds.length) {
      excludedSet = Object.create(null);
      for (var ex = 0; ex < o.excludedOsmIds.length; ex++) {
        excludedSet[String(o.excludedOsmIds[ex])] = true;
      }
      for (var ai = 0; ai < prep.nA; ai++) {
        if (excludedSet[String(prep.adayOsm[ai])]) excludedCount++;
      }
    }

    var nbrsTable = getNeighbors(prep, radiusM);
    var reachWest = buildFoldReach(prep, prep.westCols, excludedSet);
    var reachEast = buildFoldReach(prep, prep.eastCols, excludedSet);

    var talepWest = buildDemandFold(prep, prep.westCols, scenarioDemand);
    var talepEast = buildDemandFold(prep, prep.eastCols, scenarioDemand);
    var popWest = buildPopFold(prep, prep.westCols);
    var popEast = buildPopFold(prep, prep.eastCols);

    var sWest = acgozlu(prep, prep.westCols, talepWest, nbrsTable, reachWest, cap, nCow);
    var nWest = acgozlu(prep, prep.westCols, popWest, nbrsTable, reachWest, cap, nCow);
    var sEast = acgozlu(prep, prep.eastCols, talepEast, nbrsTable, reachEast, cap, nCow);
    var nEast = acgozlu(prep, prep.eastCols, popEast, nbrsTable, reachEast, cap, nCow);

    var evalS1 = evaluateSelected(prep, sWest, prep.eastCols, talepEast, nbrsTable, reachEast, cap);
    var evalS2 = evaluateSelected(prep, sEast, prep.westCols, talepWest, nbrsTable, reachWest, cap);
    var evalN1 = evaluateSelected(prep, nWest, prep.eastCols, talepEast, nbrsTable, reachEast, cap);
    var evalN2 = evaluateSelected(prep, nEast, prep.westCols, talepWest, nbrsTable, reachWest, cap);

    var curve = [];
    for (var k = 0; k < Math.min(evalS1.curve.length, evalS2.curve.length); k++) {
      curve.push({
        n: k + 1,
        sebeke_ort: 0.5 * (evalS1.curve[k].ortalama + evalS2.curve[k].ortalama),
        sebeke_p10: 0.5 * (evalS1.curve[k].kotu_p10 + evalS2.curve[k].kotu_p10),
        nufus_ort: 0.5 * (evalN1.curve[k].ortalama + evalN2.curve[k].ortalama),
        nufus_p10: 0.5 * (evalN1.curve[k].kotu_p10 + evalN2.curve[k].kotu_p10),
      });
    }

    var anaPlan = [];
    if (computeAnaPlan) {
      var reachAll = buildFoldReach(prep, prep.allCols, excludedSet);
      anaPlan = computeAnaPlanPoints(prep, scenarioDemand, nbrsTable, reachAll, cap, nCow);
    }

    var netOrt = 0.5 * (evalS1.ortalama + evalS2.ortalama);
    var netP10 = 0.5 * (evalS1.kotu_p10 + evalS2.kotu_p10);
    var popOrt = 0.5 * (evalN1.ortalama + evalN2.ortalama);
    var popP10 = 0.5 * (evalN1.kotu_p10 + evalN2.kotu_p10);

    return {
      ilce: prep.ilce,
      nRealizations: prep.nR,
      excludedCount: excludedCount,
      opts: {
        nCow: nCow,
        capacity: cap,
        radiusM: radiusM,
        energyMode: energyMode,
      },
      conditionText: ENERGY_LABELS[energyMode] || ("Elektrik kaybı: " + energyMode + " [VARSAYIM]"),
      kayip_nufus_medyan: Math.round(Codec.percentileLinear(lossPerR, 50)),
      kayip_nufus_p90: Math.round(Codec.percentileLinear(lossPerR, 90)),
      sebeke_kaybi_bilen: {
        ortalama: Number(netOrt.toFixed(4)),
        kotu_p10: Number(netP10.toFixed(4)),
      },
      nufus_odakli: {
        ortalama: Number(popOrt.toFixed(4)),
        kotu_p10: Number(popP10.toFixed(4)),
      },
      fark_puan: Number(((netOrt - popOrt) * 100.0).toFixed(2)),
      curve: curve,
      anaPlan: anaPlan,
      elapsed_ms: Date.now() - t0,
      isSynthetic: true,
    };
  }

  return {
    ENERGY_LABELS: ENERGY_LABELS,
    prepareMotor: prepareMotor,
    solveLivePlan: solveLivePlan,
  };
});
