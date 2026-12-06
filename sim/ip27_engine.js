(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./motor_codec.js"));
  } else {
    root.IP27Engine = factory(root.MotorCodec);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Codec) {
  "use strict";

  var ELEC_MODES = {
    "elektrik_pga_essm_ankrajsiz_tm": "Hazus 6.1 ESSM ankrajsız TM · TM gruplu (korelasyon üst sınırı) [VARSAYIM]",
    "elektrik_pga_essm_ankrajsiz_bagimsiz": "Hazus 6.1 ESSM ankrajsız TM · bağımsız saha (korelasyon alt sınırı) [VARSAYIM]",
    "elektrik_pga_essm_ankrajli_tm": "Hazus 6.1 ESSM ankrajlı TM · TM gruplu (korelasyon üst sınırı) [VARSAYIM]",
    "elektrik_pga_essm_ankrajli_bagimsiz": "Hazus 6.1 ESSM ankrajlı TM · bağımsız saha (korelasyon alt sınırı) [VARSAYIM]",
  };

  function buildSampleOperatorCsv(motor) {
    var lines = [
      "# SENTETIK saha ornegi (gercek operator sahasi degildir; G25 Operator Modu deneme sablonu)",
      "saha_id,enlem,boylam,jenerator,aku_saat",
    ];
    var lons = motor.saha.lon;
    var lats = motor.saha.lat;
    for (var i = 0; i < lons.length; i++) {
      var sid = "SENTETIK_" + String(i + 1).padStart(3, "0");
      lines.push([sid, Number(lats[i]).toFixed(6), Number(lons[i]).toFixed(6), "yok", "4"].join(","));
    }
    return lines.join("\n") + "\n";
  }

  function parseBoolJen(val) {
    var s = String(val == null ? "" : val).trim().toLowerCase();
    if (!s) return false;
    if (s === "var" || s === "1" || s === "evet" || s === "true" || s === "yes" || s === "e" || s === "v") {
      return true;
    }
    if (s === "yok" || s === "0" || s === "hayir" || s === "hayır" || s === "false" || s === "no" || s === "h") {
      return false;
    }
    return null;
  }

  function splitCsvLine(line, sep) {
    var cols = [];
    var cur = "";
    var inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < line.length && line.charAt(i + 1) === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === sep) {
          cols.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
    }
    cols.push(cur.trim());
    return cols;
  }

  function parseLocaleNumber(raw, isIntegerLike) {
    var s = String(raw == null ? "" : raw).replace(/\u00A0/g, "").replace(/\s+/g, "").trim();
    if (!s) return NaN;
    var hasComma = s.indexOf(",") >= 0;
    var hasDot = s.indexOf(".") >= 0;
    if (hasComma && hasDot) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
        // Türkçe biçim: 1.234,56
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        // İngilizce biçim: 1,234.56
        s = s.replace(/,/g, "");
      }
    } else if (hasComma) {
      if (/^-?\d{1,3}(,\d{3})+$/.test(s) && isIntegerLike) {
        s = s.replace(/,/g, "");
      } else {
        s = s.replace(/,/g, ".");
      }
    } else if (hasDot) {
      if (/^-?\d{1,3}(\.\d{3})+$/.test(s) && isIntegerLike) {
        // Türkçe binlik ayırıcı: 1.234 veya 12.345.678
        s = s.replace(/\./g, "");
      }
    }
    return Number(s);
  }

  function decodeCsvBytes(bufferOrUint8) {
    var u8 = bufferOrUint8 instanceof Uint8Array ? bufferOrUint8 : new Uint8Array(bufferOrUint8);
    if (typeof TextDecoder === "function") {
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(u8);
      } catch (_utfErr) {
        try {
          return new TextDecoder("windows-1254").decode(u8);
        } catch (_trErr) {
          return new TextDecoder("utf-8").decode(u8);
        }
      }
    }
    var out = "";
    for (var i = 0; i < u8.length; i++) out += String.fromCharCode(u8[i]);
    return out;
  }

  function parseOperatorCsv(csvText) {
    var clean = String(csvText || "").replace(/^\uFEFF/, "");
    var rawLines = clean.split(/\r?\n/);
    var lines = [];
    for (var i = 0; i < rawLines.length; i++) {
      var trimmed = rawLines[i].trim();
      if (!trimmed || trimmed.charAt(0) === "#") continue;
      lines.push(trimmed);
    }
    if (lines.length < 2) {
      return { sites: [], warnings: [], errors: ["CSV en az bir başlık ve bir saha satırı içermelidir."] };
    }

    var headerLine = lines[0];
    var sep = headerLine.indexOf(";") >= 0 && headerLine.indexOf(",") < 0 ? ";" : ",";
    var headers = splitCsvLine(headerLine, sep).map(function (h) {
      return h.trim().toLowerCase().replace(/^["']|["']$/g, "");
    });

    function findCol(names) {
      for (var n = 0; n < names.length; n++) {
        var idx = headers.indexOf(names[n]);
        if (idx >= 0) return idx;
      }
      return -1;
    }

    var cId = findCol(["saha_id", "id", "ad", "name", "kod"]);
    var cLat = findCol(["enlem", "lat", "latitude", "y_deg"]);
    var cLon = findCol(["boylam", "lon", "lng", "longitude", "x_deg"]);
    var cJen = findCol(["jenerator", "jeneratör", "generator", "jen"]);
    var cAku = findCol(["aku_saat", "akü_saat", "aku", "akü", "battery_hours", "battery"]);
    var cPop = findCol(["nufus", "nüfus", "pop", "population"]);

    var errors = [];
    if (cLat < 0 || cLon < 0) {
      errors.push("Zorunlu sütun eksik: 'enlem' (lat) ve 'boylam' (lon) bulunamadı.");
      return { sites: [], warnings: [], errors: errors };
    }

    var sites = [];
    var warnings = [];
    for (var r = 1; r < lines.length; r++) {
      var cols = splitCsvLine(lines[r], sep);
      if (cols.length === 1 && !cols[0]) continue;
      var lat = parseLocaleNumber(cols[cLat], false);
      var lon = parseLocaleNumber(cols[cLon], false);
      if (!isFinite(lat) || !isFinite(lon) || lat < 40.4 || lat > 41.7 || lon < 27.8 || lon > 30.0) {
        errors.push("Satır " + (r + 1) + ": geçersiz İstanbul koordinatı (enlem=" + cols[cLat] + ", boylam=" + cols[cLon] + ").");
        continue;
      }
      var jen = false;
      if (cJen >= 0 && cols[cJen] !== undefined) {
        var parsedJen = parseBoolJen(cols[cJen]);
        if (parsedJen === null) {
          warnings.push("Satır " + (r + 1) + ": jeneratör değeri '" + cols[cJen] + "' anlaşılamadı; 'yok' varsayıldı.");
          jen = false;
        } else {
          jen = parsedJen;
        }
      }
      var aku = 4.0;
      if (cAku >= 0 && cols[cAku] !== undefined && cols[cAku] !== "") {
        var parsedAku = parseLocaleNumber(cols[cAku], false);
        if (!isFinite(parsedAku) || parsedAku < 0) {
          warnings.push("Satır " + (r + 1) + ": akü süresi '" + cols[cAku] + "' geçersiz; 4 saat varsayıldı.");
        } else {
          aku = Math.min(72.0, parsedAku);
        }
      }
      var sPop = null;
      if (cPop >= 0 && cols[cPop] !== undefined && cols[cPop] !== "") {
        var pp = parseLocaleNumber(cols[cPop], true);
        if (isFinite(pp) && pp >= 0) {
          sPop = pp;
        } else {
          warnings.push("Satır " + (r + 1) + ": nüfus değeri '" + cols[cPop] + "' geçersiz; Voronoi nüfusu kullanılacak.");
        }
      }
      sites.push({
        saha_id: cId >= 0 && cols[cId] ? cols[cId] : ("SAHA_" + String(sites.length + 1).padStart(3, "0")),
        lat: lat,
        lon: lon,
        jenerator: jen,
        aku_saat: aku,
        nufus: sPop,
      });
    }

    if (!sites.length && !errors.length) {
      errors.push("Geçerli saha satırı okunamadı.");
    }
    return { sites: sites, warnings: warnings, errors: errors };
  }

  function decodePackageMatrices(motor, electricMode) {
    var fizMat = Codec.decodeBitMatrix(motor.saha_fiziksel_saglam);
    var ulasMat = Codec.decodeBitMatrix(motor.saha_yol_erisimi);
    var elObj = motor.elektrik_donus_saat && motor.elektrik_donus_saat[electricMode];
    if (!elObj) {
      throw new Error("Bilinmeyen elektrik kipi: " + electricMode);
    }
    var elMat = Codec.decodeProbMatrix(elObj);
    var elHours = new Float64Array(elMat.data.length);
    for (var i = 0; i < elMat.data.length; i++) {
      elHours[i] = elMat.data[i] * 100.0;
    }
    return {
      fizMat: fizMat,
      ulasMat: ulasMat,
      elHours: elHours,
    };
  }

  function evaluatePackageParity(motor, opts) {
    var o = opts || {};
    var electricMode = o.electricMode || "elektrik_pga_essm_ankrajsiz_tm";
    var nGen = Math.max(0, Math.round(Number(o.nGen != null ? o.nGen : 10)));
    var dec = decodePackageMatrices(motor, electricMode);
    var nS = motor.saha.nufus.length;
    var nR = motor.senaryo_of_gerceklesme.length;
    var sahaNuf = Float64Array.from(motor.saha.nufus);
    var totalPop = 0.0;
    for (var p = 0; p < motor.hucre.nufus.length; p++) totalPop += motor.hucre.nufus[p];
    var T_AKU = motor.sabitler.aku_saat;
    var T_SON = motor.sabitler.ufuk_saat;
    var dilimler = motor.dilimler;
    var westCols = [];
    var eastCols = [];
    for (var r = 0; r < nR; r++) {
      if (motor.bati[r]) westCols.push(r);
      else eastCols.push(r);
    }

    function genSec(cols, N) {
      if (N <= 0) return [];
      var score = new Float64Array(nS);
      for (var d = 0; d < dilimler.length; d++) {
        var bas = dilimler[d][0];
        var son = dilimler[d][1];
        var kg = dilimler[d][2];
        if (son <= T_AKU) continue;
        var mid = 0.5 * (bas + son);
        var dt = son - bas;
        for (var s = 0; s < nS; s++) {
          var hits = 0;
          var base = s * nR;
          for (var k = 0; k < cols.length; k++) {
            var col = cols[k];
            if (Codec.getBit(dec.fizMat, s, col) && dec.elHours[base + col] > mid && (kg < 0 || Codec.getBit(dec.ulasMat, s, col))) {
              hits++;
            }
          }
          score[s] += sahaNuf[s] * (hits / cols.length) * dt;
        }
      }
      var idxs = new Array(nS);
      for (var i = 0; i < nS; i++) idxs[i] = i;
      idxs.sort(function (a, b) {
        return score[b] !== score[a] ? score[b] - score[a] : a - b;
      });
      return idxs.slice(0, Math.min(N, nS));
    }

    function evalKisiSaat(gen, cols, pencere) {
      var hasGen = new Uint8Array(nS);
      for (var g = 0; g < gen.length; g++) hasGen[gen[g]] = 1;
      var totals = new Float64Array(cols.length);

      for (var d = 0; d < dilimler.length; d++) {
        var bas = dilimler[d][0];
        var son = dilimler[d][1];
        var kg = dilimler[d][2];
        var basK = pencere ? Math.max(bas, pencere[0]) : bas;
        var sonK = pencere ? Math.min(son, pencere[1]) : son;
        if (sonK <= basK) continue;
        var mid = 0.5 * (bas + son);
        var dt = sonK - basK;

        for (var s = 0; s < nS; s++) {
          var pop = sahaNuf[s] * dt;
          var base = s * nR;
          var isG = hasGen[s] === 1;
          for (var k = 0; k < cols.length; k++) {
            var col = cols[k];
            if (!Codec.getBit(dec.fizMat, s, col)) continue;
            if (son <= T_AKU) {
              totals[k] += pop;
              continue;
            }
            var elecDown = dec.elHours[base + col] > mid;
            if (!elecDown) {
              totals[k] += pop;
            } else if (isG && (kg < 0 || Codec.getBit(dec.ulasMat, s, col))) {
              totals[k] += pop;
            }
          }
        }
      }
      var sum = 0.0;
      for (var r2 = 0; r2 < cols.length; r2++) sum += totals[r2];
      return sum / cols.length;
    }

    var windows = [
      ["0-6s", [0.0, 6.0]],
      ["6-24s", [6.0, 24.0]],
      ["24-72s", [24.0, 72.0]],
    ];
    var bVals = [];
    var gVals = [];
    var gKazs = [];
    var winAcc = { "0-6s": 0.0, "6-24s": 0.0, "24-72s": 0.0 };

    [[westCols, eastCols], [eastCols, westCols]].forEach(function (pair) {
      var ra = pair[0];
      var rb = pair[1];
      var gen = genSec(ra, nGen);
      var k0 = evalKisiSaat([], rb, null);
      var ks = evalKisiSaat(gen, rb, null);
      bVals.push(k0 / (totalPop * T_SON));
      gVals.push(ks / (totalPop * T_SON));
      gKazs.push(ks - k0);
      windows.forEach(function (w) {
        var wk0 = evalKisiSaat([], rb, w[1]);
        var wks = evalKisiSaat(gen, rb, w[1]);
        winAcc[w[0]] += (wks - wk0) / (w[1][1] - w[1][0]);
      });
    });

    var dilimOut = {};
    windows.forEach(function (w) {
      dilimOut[w[0]] = Math.round(winAcc[w[0]] / 2.0);
    });

    var kazMean = (gKazs[0] + gKazs[1]) / 2.0;
    return {
      ilce: motor.ilce,
      electricMode: electricMode,
      0: {
        hizmet_kisi_saat_payi: Number(((bVals[0] + bVals[1]) / 2.0).toFixed(4)),
        kazanc_kisi_saat: 0,
        kazanc_esdeger_kisi_72s: 0,
      },
      n_jenerator: {
        nGen: nGen,
        hizmet_kisi_saat_payi: Number(((gVals[0] + gVals[1]) / 2.0).toFixed(4)),
        kazanc_kisi_saat: Math.round(kazMean),
        kazanc_esdeger_kisi_72s: Math.round(kazMean / T_SON),
        dilim_kazanc_esdeger_kisi: dilimOut,
      },
    };
  }

  function buildDynamicSlices(sites, tankSaat, ufukSaat, jenDevir, refDilimler) {
    var points = { 0: true };
    points[ufukSaat] = true;
    if (Array.isArray(refDilimler) && refDilimler.length) {
      for (var rd = 0; rd < refDilimler.length; rd++) {
        var b0 = Number(refDilimler[rd][0]);
        var b1 = Number(refDilimler[rd][1]);
        if (isFinite(b0) && b0 >= 0 && b0 <= ufukSaat) points[Number(b0.toFixed(6))] = true;
        if (isFinite(b1) && b1 >= 0 && b1 <= ufukSaat) points[Number(b1.toFixed(6))] = true;
      }
    } else {
      points[6] = true;
      points[24] = true;
      points[48] = true;
    }
    if (tankSaat > 0 && tankSaat < ufukSaat) points[tankSaat] = true;
    for (var t = tankSaat; t < ufukSaat; t += jenDevir) {
      if (t > 0 && t < ufukSaat) points[Number(t.toFixed(6))] = true;
    }
    for (var i = 0; i < sites.length; i++) {
      var a = Math.max(0.0, Math.min(ufukSaat, Number(sites[i].aku_saat)));
      points[Number(a.toFixed(6))] = true;
    }
    var sorted = Object.keys(points).map(Number).sort(function (a, b) { return a - b; });
    var slices = [];
    for (var k = 0; k < sorted.length - 1; k++) {
      var bas = sorted[k];
      var son = sorted[k + 1];
      if (son <= bas) continue;
      var kg = bas >= tankSaat ? Math.floor((bas - tankSaat + 1e-9) / jenDevir) : -1;
      slices.push([bas, son, kg]);
    }
    return slices;
  }

  function matchPackagePermutation(motor, sx, sy) {
    var pkgX = motor.saha.x;
    var pkgY = motor.saha.y;
    var nP = pkgX.length;
    if (!sx || sx.length !== nP) return null;
    var perm = new Int32Array(nP);
    var used = new Uint8Array(nP);
    var tol2 = 2.5 * 2.5;
    for (var i = 0; i < nP; i++) {
      var bestJ = -1;
      var bestD2 = tol2;
      for (var j = 0; j < nP; j++) {
        if (used[j]) continue;
        var dx = sx[i] - pkgX[j];
        var dy = sy[i] - pkgY[j];
        var d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          bestJ = j;
        }
      }
      if (bestJ < 0) return null;
      perm[i] = bestJ;
      used[bestJ] = 1;
    }
    return perm;
  }

  function hashMix32(h, v) {
    h ^= (v | 0);
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x85ebca6b);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function detUniform(seed, tag, a, b, c) {
    var h = (seed | 0) ^ 0x811c9dc5;
    h = hashMix32(h, tag);
    h = hashMix32(h, a);
    h = hashMix32(h, b);
    h = hashMix32(h, c);
    return ((h >>> 0) + 0.5) / 4294967296.0;
  }

  function detRandn(seed, tag, a, b, c) {
    var u1 = Math.max(1e-12, detUniform(seed, tag, a, b, c));
    var u2 = detUniform(seed, tag + 17, a, b, c);
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  function siteCanonicalKey(site) {
    var qLat = Math.round(Number(site.lat) * 1e6);
    var qLon = Math.round(Number(site.lon) * 1e6);
    return String(qLat) + ":" + String(qLon) + ":" + String(site.saha_id || "");
  }

  function evaluateOperatorSites(motor, sites, opts) {
    var t0 = Date.now();
    var o = opts || {};
    var electricMode = o.electricMode || "elektrik_pga_essm_ankrajsiz_tm";
    var nGen = Math.max(1, Math.min(sites.length, Math.round(Number(o.nGen != null ? o.nGen : 10))));
    var tankSaat = Number(o.tankSaat != null ? o.tankSaat : (motor.sabitler.jenerator_ilk_tank_saat || 24.0));
    var jenDevir = Number(motor.sabitler.jenerator_ikmal_devri_saat || 24.0);
    var T_SON = Number(motor.sabitler.ufuk_saat || 72.0);
    var erisimM = Number(motor.sabitler.erisim_m || 150.0);
    var erisimM2 = erisimM * erisimM;
    var forceFreshDraws = !!o.forceFreshDraws;

    var nS = sites.length;
    var nR = motor.senaryo_of_gerceklesme.length;
    var soc = motor.senaryo_of_gerceklesme;
    var totalWorldPop = 0.0;
    for (var hp = 0; hp < motor.hucre.nufus.length; hp++) totalWorldPop += motor.hucre.nufus[hp];

    var sx = new Float64Array(nS);
    var sy = new Float64Array(nS);
    var qLatArr = new Int32Array(nS);
    var qLonArr = new Int32Array(nS);
    var canonKeys = new Array(nS);
    for (var i = 0; i < nS; i++) {
      var xy = Codec.lonLatToUtm35n(sites[i].lon, sites[i].lat);
      sx[i] = xy[0];
      sy[i] = xy[1];
      qLatArr[i] = Math.round(Number(sites[i].lat) * 1e6);
      qLonArr[i] = Math.round(Number(sites[i].lon) * 1e6);
      canonKeys[i] = siteCanonicalKey(sites[i]);
    }

    // Satır sırasından bağımsız birebir koordinat eşleştirmesi
    var pkgPerm = matchPackagePermutation(motor, sx, sy);
    var exactMatched = pkgPerm !== null;

    var sahaNuf = new Float64Array(nS);
    var hasAllPop = sites.every(function (s) { return s.nufus != null && isFinite(s.nufus); });
    if (hasAllPop) {
      for (var ip = 0; ip < nS; ip++) sahaNuf[ip] = Number(sites[ip].nufus);
    } else if (exactMatched) {
      for (var ie = 0; ie < nS; ie++) sahaNuf[ie] = motor.saha.nufus[pkgPerm[ie]];
    } else {
      // WorldPop hücrelerini en yakın yüklenen sahaya ata (sıra-bağımsız eşitlik bozmalı Voronoi)
      var px = motor.hucre.x;
      var py = motor.hucre.y;
      var pp = motor.hucre.nufus;
      for (var h = 0; h < px.length; h++) {
        var bestIdx = 0;
        var bestD2 = Infinity;
        for (var s = 0; s < nS; s++) {
          var d2 = (px[h] - sx[s]) * (px[h] - sx[s]) + (py[h] - sy[s]) * (py[h] - sy[s]);
          if (d2 < bestD2 - 1e-9 || (Math.abs(d2 - bestD2) <= 1e-9 && canonKeys[s] < canonKeys[bestIdx])) {
            bestD2 = d2;
            bestIdx = s;
          }
        }
        sahaNuf[bestIdx] += pp[h];
      }
    }

    var totalAssignedPop = 0.0;
    for (var sp = 0; sp < nS; sp++) totalAssignedPop += sahaNuf[sp];
    // Kullanıcı özel nüfus sütunu verdiyse payda daima toplam atanmış nüfustur (hizmet payı <= %100 korunur)
    var popDenom = hasAllPop
      ? Math.max(1e-9, totalAssignedPop)
      : (exactMatched ? totalWorldPop : Math.max(1e-9, totalAssignedPop));

    var fizFlags = new Uint8Array(nS * nR);
    var ulasFlags = new Uint8Array(nS * nR);
    var elHours = new Float64Array(nS * nR);
    var outOfDistrictCount = 0;
    var runtimeWarnings = [];

    if (exactMatched && !forceFreshDraws) {
      var dec = decodePackageMatrices(motor, electricMode);
      for (var s0 = 0; s0 < nS; s0++) {
        var pj = pkgPerm[s0];
        var dstBase = s0 * nR;
        var srcBase = pj * nR;
        for (var r0 = 0; r0 < nR; r0++) {
          fizFlags[dstBase + r0] = Codec.getBit(dec.fizMat, pj, r0);
          ulasFlags[dstBase + r0] = Codec.getBit(dec.ulasMat, pj, r0);
          elHours[dstBase + r0] = dec.elHours[srcBase + r0];
        }
      }
    } else {
      // Özel saha konumu veya taze Hazus çekilişi (koordinat tabanlı deterministik tohum: satır sırasından tamamen bağımsız)
      var dugumX = motor.dugum.x;
      var dugumY = motor.dugum.y;
      var dugumBagli = Codec.decodeBitMatrix(motor.dugum_girise_bagli);
      var pkgSx = motor.saha.x;
      var pkgSy = motor.saha.y;
      var pCatiMat = Codec.decodeProbMatrix(motor.p_saha_yikilma);
      var pgaMat = Codec.decodeProbMatrix(motor.saha_pga_g_yari);

      // En yakın TM trafo merkezi grubu
      var tmLons = motor.tm.lon;
      var tmLats = motor.tm.lat;
      var tmX = new Float64Array(tmLons.length);
      var tmY = new Float64Array(tmLats.length);
      for (var t = 0; t < tmLons.length; t++) {
        var txy = Codec.lonLatToUtm35n(tmLons[t], tmLats[t]);
        tmX[t] = txy[0];
        tmY[t] = txy[1];
      }

      var isAnkrajli = electricMode.indexOf("ankrajli") >= 0;
      var isTmKor = electricMode.indexOf("_tm") >= 0;
      var egri = motor.sabitler.hazus_tm[isAnkrajli ? "essm_ankrajli" : "essm_ankrajsiz"];
      var onarim = motor.sabitler.hazus_onarim_gun;

      var baseSeed = o.seed != null ? Number(o.seed) : Number(motor.tohum || 20260211);
      var tmGrp = new Int32Array(nS);
      var nearestPkg = new Int32Array(nS);
      var outDist2 = 3000.0 * 3000.0;

      for (var s1 = 0; s1 < nS; s1++) {
        // 1. Yol erişimi (en yakın düğüm <= 150 m)
        var bestNode = -1;
        var bestNd2 = erisimM2;
        for (var dn = 0; dn < dugumX.length; dn++) {
          var nd2 = (sx[s1] - dugumX[dn]) * (sx[s1] - dugumX[dn]) + (sy[s1] - dugumY[dn]) * (sy[s1] - dugumY[dn]);
          if (nd2 <= bestNd2) {
            bestNd2 = nd2;
            bestNode = dn;
          }
        }
        if (bestNode >= 0) {
          for (var rn = 0; rn < nR; rn++) {
            ulasFlags[s1 * nR + rn] = Codec.getBit(dugumBagli, bestNode, rn);
          }
        }

        // 2. En yakın paket sahası (p_cati & pga vekili) + ilçe dışı uyarısı
        var bestP = 0;
        var bestPd2 = Infinity;
        for (var ps = 0; ps < pkgSx.length; ps++) {
          var pd2 = (sx[s1] - pkgSx[ps]) * (sx[s1] - pkgSx[ps]) + (sy[s1] - pkgSy[ps]) * (sy[s1] - pkgSy[ps]);
          if (pd2 < bestPd2) {
            bestPd2 = pd2;
            bestP = ps;
          }
        }
        nearestPkg[s1] = bestP;
        if (bestPd2 > outDist2) outOfDistrictCount++;

        // 3. Fiziksel sağlamlık çekilişi (koordinat tabanlı deterministik: CSV sırasından bağımsız)
        var rowBase = s1 * nR;
        var pRowBase = bestP * pCatiMat.cols;
        var qlat = qLatArr[s1];
        var qlon = qLonArr[s1];
        for (var r1 = 0; r1 < nR; r1++) {
          var sen = soc[r1];
          var pc = pCatiMat.data[pRowBase + sen];
          var uFiz = detUniform(baseSeed, 101, qlat, qlon, r1);
          fizFlags[rowBase + r1] = uFiz >= pc ? 1 : 0;
        }

        // 4. TM korelasyon grubu
        if (isTmKor && tmX.length) {
          var bestTm = 0;
          var bestTd2 = Infinity;
          for (var ti = 0; ti < tmX.length; ti++) {
            var td2 = (sx[s1] - tmX[ti]) * (sx[s1] - tmX[ti]) + (sy[s1] - tmY[ti]) * (sy[s1] - tmY[ti]);
            if (td2 < bestTd2) {
              bestTd2 = td2;
              bestTm = ti;
            }
          }
          tmGrp[s1] = bestTm;
        } else {
          tmGrp[s1] = -1;
        }
      }

      if (outOfDistrictCount > 0) {
        runtimeWarnings.push(
          outOfDistrictCount + " saha seçili ilçe sınırının >3 km dışında (en yakın ilçe saha vekili kullanıldı; yol erişimi 0 olabilir)."
        );
      }

      for (var s2 = 0; s2 < nS; s2++) {
        var grp = tmGrp[s2];
        var pkg = nearestPkg[s2];
        var pgaBase = pkg * pgaMat.cols;
        var gA = grp >= 0 ? grp : qLatArr[s2];
        var gB = grp >= 0 ? 7919 : qLonArr[s2];
        for (var r2 = 0; r2 < nR; r2++) {
          var sen2 = soc[r2];
          var pgaG = Math.max(1e-6, pgaMat.data[pgaBase + sen2] * 2.0);
          var ug = detUniform(baseSeed, 203, gA, gB, r2);
          var zg = detRandn(baseSeed, 307, gA, gB, r2);
          var ds = 0;
          for (var ek = 0; ek < egri.length; ek++) {
            var cdf = Codec.normCdf(Math.log(pgaG / egri[ek][0]) / egri[ek][1]);
            if (ug < cdf) ds++;
          }
          if (ds === 0) {
            elHours[s2 * nR + r2] = 0.0;
          } else {
            var ortG = onarim[ds - 1][0];
            var sdG = onarim[ds - 1][1];
            elHours[s2 * nR + r2] = Math.max(ortG + sdG * zg, 0.0) * 24.0;
          }
        }
      }
    }

    var slices = buildDynamicSlices(sites, tankSaat, T_SON, jenDevir, motor.dilimler);
    var westCols = [];
    var eastCols = [];
    var allCols = [];
    for (var rc = 0; rc < nR; rc++) {
      allCols.push(rc);
      if (motor.bati[rc]) westCols.push(rc);
      else eastCols.push(rc);
    }

    // Mevcut jeneratör maskesi
    var baseJenMask = new Uint8Array(nS);
    var existingGenCount = 0;
    for (var sb = 0; sb < nS; sb++) {
      if (sites[sb].jenerator) {
        baseJenMask[sb] = 1;
        existingGenCount++;
      }
    }

    function siteGainScore(cols, sIdx) {
      var aku = Number(sites[sIdx].aku_saat);
      var pop = sahaNuf[sIdx];
      var base = sIdx * nR;
      var sc = 0.0;
      for (var d = 0; d < slices.length; d++) {
        var bas = slices[d][0];
        var son = slices[d][1];
        var kg = slices[d][2];
        if (son <= aku + 1e-9) continue;
        var mid = 0.5 * (bas + son);
        var dt = son - bas;
        var hits = 0;
        for (var k = 0; k < cols.length; k++) {
          var col = cols[k];
          if (fizFlags[base + col] && elHours[base + col] > mid && (kg < 0 || ulasFlags[base + col])) {
            hits++;
          }
        }
        sc += pop * (hits / cols.length) * dt;
      }
      return sc;
    }

    function compareTieBreak(idxA, idxB) {
      if (exactMatched) return pkgPerm[idxA] - pkgPerm[idxB];
      return canonKeys[idxA] < canonKeys[idxB] ? -1 : (canonKeys[idxA] > canonKeys[idxB] ? 1 : 0);
    }

    function selectNewGenerators(cols, N) {
      var candidates = [];
      for (var s = 0; s < nS; s++) {
        if (baseJenMask[s]) continue;
        candidates.push({ idx: s, score: siteGainScore(cols, s) });
      }
      candidates.sort(function (a, b) {
        if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
        return compareTieBreak(a.idx, b.idx);
      });
      return candidates.slice(0, N).map(function (c) { return c.idx; });
    }

    function evalKisiSaatMask(mask, cols, pencere) {
      var totals = new Float64Array(cols.length);
      for (var d = 0; d < slices.length; d++) {
        var bas = slices[d][0];
        var son = slices[d][1];
        var kg = slices[d][2];
        var basK = pencere ? Math.max(bas, pencere[0]) : bas;
        var sonK = pencere ? Math.min(son, pencere[1]) : son;
        if (sonK <= basK) continue;
        var mid = 0.5 * (bas + son);
        var dt = sonK - basK;

        for (var s = 0; s < nS; s++) {
          var pop = sahaNuf[s] * dt;
          var base = s * nR;
          var isG = mask[s] === 1;
          var withinAku = son <= sites[s].aku_saat + 1e-9;
          for (var k = 0; k < cols.length; k++) {
            var col = cols[k];
            if (!fizFlags[base + col]) continue;
            if (withinAku || elHours[base + col] <= mid) {
              totals[k] += pop;
            } else if (isG && (kg < 0 || ulasFlags[base + col])) {
              totals[k] += pop;
            }
          }
        }
      }
      var sum = 0.0;
      for (var c = 0; c < cols.length; c++) sum += totals[c];
      return sum / cols.length;
    }

    var windows = [
      ["0-6s", [0.0, 6.0]],
      ["6-24s", [6.0, 24.0]],
      ["24-72s", [24.0, 72.0]],
    ];
    var bVals = [];
    var gVals = [];
    var gKazs = [];
    var winAcc = { "0-6s": 0.0, "6-24s": 0.0, "24-72s": 0.0 };

    [[westCols, eastCols], [eastCols, westCols]].forEach(function (pair) {
      var ra = pair[0];
      var rb = pair[1];
      var picked = selectNewGenerators(ra, nGen);
      var newMask = new Uint8Array(baseJenMask);
      for (var p = 0; p < picked.length; p++) newMask[picked[p]] = 1;
      var k0 = evalKisiSaatMask(baseJenMask, rb, null);
      var ks = evalKisiSaatMask(newMask, rb, null);
      bVals.push(k0 / (popDenom * T_SON));
      gVals.push(ks / (popDenom * T_SON));
      gKazs.push(ks - k0);
      windows.forEach(function (w) {
        var wk0 = evalKisiSaatMask(baseJenMask, rb, w[1]);
        var wks = evalKisiSaatMask(newMask, rb, w[1]);
        winAcc[w[0]] += (wks - wk0) / (w[1][1] - w[1][0]);
      });
    });

    // Tüm 220 gerçekleşme üzerinde saha sıralaması (harita + indirilecek CSV için)
    var rankedAll = [];
    for (var sr = 0; sr < nS; sr++) {
      var baseR = sr * nR;
      var fizCount = 0;
      var ulasCount = 0;
      for (var rr = 0; rr < nR; rr++) {
        if (fizFlags[baseR + rr]) fizCount++;
        if (ulasFlags[baseR + rr]) ulasCount++;
      }
      var gainKs = sites[sr].jenerator ? 0.0 : siteGainScore(allCols, sr);
      rankedAll.push({
        idx: sr,
        saha_id: sites[sr].saha_id,
        lon: Number(sites[sr].lon),
        lat: Number(sites[sr].lat),
        nufus: Math.round(sahaNuf[sr]),
        mevcut_jenerator: !!sites[sr].jenerator,
        aku_saat: Number(sites[sr].aku_saat),
        fiziksel_saglam_pay: Number((fizCount / nR).toFixed(4)),
        yakit_erisim_pay: Number((ulasCount / nR).toFixed(4)),
        kazanc_kisi_saat: Math.round(gainKs),
        kazanc_esdeger_kisi_72s: Math.round(gainKs / T_SON),
      });
    }
    rankedAll.sort(function (a, b) {
      if (a.mevcut_jenerator !== b.mevcut_jenerator) return a.mevcut_jenerator ? 1 : -1;
      if (b.kazanc_kisi_saat !== a.kazanc_kisi_saat) return b.kazanc_kisi_saat - a.kazanc_kisi_saat;
      return compareTieBreak(a.idx, b.idx);
    });
    var rankCounter = 0;
    for (var rk = 0; rk < rankedAll.length; rk++) {
      if (!rankedAll[rk].mevcut_jenerator) {
        rankCounter++;
        rankedAll[rk].sira = rankCounter;
      } else {
        rankedAll[rk].sira = null;
      }
    }

    var dilimOut = {};
    windows.forEach(function (w) {
      dilimOut[w[0]] = Math.round(winAcc[w[0]] / 2.0);
    });
    var kazMean = (gKazs[0] + gKazs[1]) / 2.0;

    return {
      ilce: motor.ilce,
      electricMode: electricMode,
      conditionText: ELEC_MODES[electricMode] || electricMode,
      nSahalar: nS,
      mevcutJeneratorSayisi: existingGenCount,
      nGen: nGen,
      toplamNufus: Math.round(popDenom),
      mevcut_hizmet_payi: Number(((bVals[0] + bVals[1]) / 2.0).toFixed(4)),
      yeni_hizmet_payi: Number(((gVals[0] + gVals[1]) / 2.0).toFixed(4)),
      kazanc_kisi_saat: Math.round(kazMean),
      kazanc_esdeger_kisi_72s: Math.round(kazMean / T_SON),
      dilim_kazanc_esdeger_kisi: dilimOut,
      topGenSites: rankedAll.filter(function (x) { return !x.mevcut_jenerator; }).slice(0, nGen),
      allSitesRanked: rankedAll,
      warnings: runtimeWarnings,
      outOfDistrictCount: outOfDistrictCount,
      modeInfo: {
        exactPackageMatched: exactMatched,
        freshHazusDraws: !exactMatched || forceFreshDraws,
        isSyntheticSample: exactMatched,
        rowOrderInvariant: true,
      },
      elapsed_ms: Date.now() - t0,
    };
  }

  return {
    ELEC_MODES: ELEC_MODES,
    decodeCsvBytes: decodeCsvBytes,
    buildSampleOperatorCsv: buildSampleOperatorCsv,
    parseOperatorCsv: parseOperatorCsv,
    evaluatePackageParity: evaluatePackageParity,
    evaluateOperatorSites: evaluateOperatorSites,
  };
});
