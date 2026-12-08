/* GL11 EK-1 Tarayıcı Deprem Simülatörü — İstemci Uygulaması (site/sim/app.js)
 * Sunucusuz çalışır (GitHub Pages + file:/// çift tıklama uyumlu).
 * Fizik motoru: site/sim/engine.js (ASB14 R_jb + WC94 + Worden 2012 + PAGER TR).
 * Harita: MapLibre GL JS (site/vendor/maplibre-gl.js) — internetten kütüphane çekilmez.
 */
(function () {
  "use strict";

  var ENG = window.SimEngine;
  var ORTAK = window.ORTAK;
  var DATA = window.SIM_DATA;
  var PRESETS = window.SIM_PRESETS || [];
  var BACKTEST = window.SIM_BACKTEST || { events: [], source_json: "outputs/stepSIM_backtest.json" };

  // USGS ShakeMap standart MMI renk skalası (IV–X)
  var MMI_COLORS = {
    4: { hex: "#acd8e9", rgba: [172, 216, 233, 125], label: "Hafif" },
    5: { hex: "#83d0da", rgba: [131, 208, 218, 155], label: "Orta" },
    6: { hex: "#7bc87f", rgba: [123, 200, 127, 178], label: "Güçlü" },
    7: { hex: "#f9f518", rgba: [249, 245, 24, 198], label: "Çok Güçlü" },
    8: { hex: "#fac611", rgba: [250, 198, 17, 212], label: "Şiddetli" },
    9: { hex: "#ff6e00", rgba: [255, 110, 0, 224], label: "Çok Şiddetli" },
    10: { hex: "#c80000", rgba: [200, 0, 0, 236], label: "Aşırı" }
  };

  // SİM3: Önceden hesaplanmış 6 Şubat v4 bina/blok katmanı bölgeleri (site/data/state_*_t120h.js)
  var PRECOMP_REGIONS = [
    { key: "antakya_aoi11", label: "Antakya (AOI11)", lon: 36.16, lat: 36.20, radiusDeg: 0.14 },
    { key: "islahiye_aoi10", label: "İslahiye (AOI10)", lon: 36.63, lat: 37.02, radiusDeg: 0.10 },
    { key: "adiyaman_aoi02", label: "Adıyaman (AOI02)", lon: 38.28, lat: 37.76, radiusDeg: 0.14 },
    { key: "kahramanmaras_aoi04", label: "Kahramanmaraş (AOI04)", lon: 36.93, lat: 37.58, radiusDeg: 0.14 },
    { key: "osmaniye_aoi06", label: "Osmaniye (AOI06)", lon: 36.25, lat: 37.07, radiusDeg: 0.14 }
  ];

  // Uygulama durumu
  var state = {
    map: null,
    mapReady: false,
    vs30Arr: null,     // Float32Array (width * height)
    popArr: null,      // Float32Array (width * height)
    grid: null,
    activePresetId: null,
    epiLon: 28.65,
    epiLat: 40.76,
    placeLabel: "İstanbul, Marmara (Kuzey Marmara Fayı)",
    mag: 7.4,
    sigma: 0,          // -1 (iyi), 0 (medyan), +1 (kötü)
    activeSources: [],
    lastResult: null,
    animFrame: null,
    animRunning: false,
    showFaults: true,
    showCells: false,
    show3D: true,
    showBldg: false,
    loadedPrecomp: {},
    mmiCanvas: null
  };

  function trNorm(s) {
    return String(s || "")
      .replace(/İ/g, "i").replace(/I/g, "i").replace(/ı/g, "i")
      .replace(/Ş/g, "s").replace(/ş/g, "s")
      .replace(/Ğ/g, "g").replace(/ğ/g, "g")
      .replace(/Ü/g, "u").replace(/ü/g, "u")
      .replace(/Ö/g, "o").replace(/ö/g, "o")
      .replace(/Ç/g, "c").replace(/ç/g, "c")
      .toLowerCase();
  }

  // ---- 1. PNG Rasterlarını (vs30_tr.png, pop_tr.png) Sıfır-CORS Data URI'den Çöz ----
  function decodeGrayPngFromDataUri(dataUri, expectedW, expectedH) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = expectedW;
        c.height = expectedH;
        var ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, expectedW, expectedH);
        var rgba = ctx.getImageData(0, 0, expectedW, expectedH).data;
        var out = new Uint8Array(expectedW * expectedH);
        for (var i = 0, p = 0; i < out.length; i++, p += 4) {
          out[i] = rgba[p];
        }
        resolve(out);
      };
      img.onerror = function (err) {
        reject(err || new Error("PNG decode error"));
      };
      img.src = dataUri;
    });
  }

  function loadGrids() {
    var g = DATA.meta.grid;
    state.grid = g;
    var w = g.width, h = g.height;
    return Promise.all([
      decodeGrayPngFromDataUri(DATA.vs30DataUri, w, h),
      decodeGrayPngFromDataUri(DATA.popDataUri, w, h)
    ]).then(function (pair) {
      var vsU8 = pair[0];
      var popU8 = pair[1];
      var n = w * h;
      var vs = new Float32Array(n);
      var pop = new Float32Array(n);
      var vMin = g.vs30_min, vSpan = (g.vs30_max - g.vs30_min) / 254.0, vFb = g.vs30_nodata_fallback;
      var logSpan = g.pop_max_log1p / 254.0;
      for (var i = 0; i < n; i++) {
        var vu = vsU8[i];
        vs[i] = vu > 0 ? (vMin + (vu - 1) * vSpan) : vFb;
        var pu = popU8[i];
        pop[i] = pu > 0 ? Math.expm1((pu - 1) * logSpan) : 0.0;
      }
      state.vs30Arr = vs;
      state.popArr = pop;
    });
  }

  function sampleVs30(lon, lat) {
    var g = state.grid;
    var col = Math.floor((lon - g.lon_min) / g.step_deg);
    var row = Math.floor((g.lat_max - lat) / g.step_deg);
    if (col < 0 || col >= g.width || row < 0 || row >= g.height) return g.vs30_nodata_fallback;
    return state.vs30Arr[row * g.width + col];
  }

  // ---- 2. Kaynak Hazırlama ve Hızlı 1 km Hesaplama ----
  function prepareSourcesForCurrentSelection() {
    if (state.activePresetId) {
      var preset = PRESETS.find(function (p) { return p.id === state.activePresetId; });
      if (preset) {
        var srcs = preset.sources.map(function (s, idx) {
          var mVal = idx === 0 ? state.mag : s.mag;
          if (preset.id === "kahramanmaras_2023" && idx === 1) {
            // İkinci şok Elbistan oransal olarak tutulur
            mVal = Math.max(5.5, Math.min(8.0, Number((state.mag - 0.3).toFixed(1))));
          }
          return {
            name: s.name,
            event_id: s.event_id,
            mag: mVal,
            rake: s.rake,
            slip: s.slip,
            epi_lon: s.epi_lon,
            epi_lat: s.epi_lat,
            polylines_lonlat: s.polylines_lonlat,
            isPointSource: false,
            noteTr: preset.note_tr
          };
        });
        state.activeSources = srcs;
        return srcs;
      }
    }

    // Harita tıklaması veya şehir araması -> GAF-DB <= 30 km fay yakalama + WC94 kırılma
    var rup = ENG.buildRuptureFromClick(state.epiLon, state.epiLat, state.mag, DATA.faults, 30.0);
    var src = {
      name: rup.isPointSource
        ? ("Nokta kaynak (" + ORTAK.fmtDec(state.epiLat, 2) + "°K, " + ORTAK.fmtDec(state.epiLon, 2) + "°D)")
        : ("GAF-DB: " + rup.faultName),
      event_id: rup.isPointSource ? "POINT_SOURCE" : ("GAF-DB:" + rup.faultIds.slice(0, 2).join("+")),
      mag: state.mag,
      rake: rup.rakeDeg,
      slip: rup.slipType,
      epi_lon: state.epiLon,
      epi_lat: state.epiLat,
      polylines_lonlat: rup.polylinesLonLat,
      isPointSource: rup.isPointSource,
      distToFaultKm: rup.distToFaultKm,
      wc94LengthKm: rup.wc94LengthKm,
      ruptureLengthKm: rup.ruptureLengthKm,
      noteTr: rup.noteTr
    };
    state.activeSources = [src];
    return [src];
  }

  function computeFullField(sources, nSigma) {
    var t0 = performance.now();
    var g = state.grid;
    var W = g.width, H = g.height;

    // Her kaynak için yerel metrik segment listesi ve kapsama kutusu
    var prepared = [];
    var minLon = 999, maxLon = -999, minLat = 999, maxLat = -999;
    var totalRupLenKm = 0.0;

    for (var si = 0; si < sources.length; si++) {
      var s = sources[si];
      var sc = ENG.localMetersScale(s.epi_lat);
      var linesM = [];
      for (var pi = 0; pi < s.polylines_lonlat.length; pi++) {
        var pl = s.polylines_lonlat[pi];
        var ptsM = [];
        for (var k = 0; k < pl.length; k++) {
          var lon = pl[k][0], lat = pl[k][1];
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          ptsM.push(ENG.lonLatToLocalM(lon, lat, s.epi_lon, s.epi_lat, sc));
        }
        if (ptsM.length >= 2) {
          linesM.push(ptsM);
          for (var m = 1; m < ptsM.length; m++) {
            totalRupLenKm += Math.hypot(ptsM[m][0] - ptsM[m - 1][0], ptsM[m][1] - ptsM[m - 1][1]) / 1000.0;
          }
        }
      }
      prepared.push({
        src: s,
        sc: sc,
        segs: ENG.flattenSegments(linesM)
      });
    }

    // Aktif hesap penceresi (MMI >= IV etki alanı: ~4.5 derece tampon)
    var padDeg = Math.min(5.5, Math.max(2.2, (state.mag - 4.5) * 1.45));
    var c0 = Math.max(0, Math.floor((minLon - padDeg - g.lon_min) / g.step_deg));
    var c1 = Math.min(W - 1, Math.ceil((maxLon + padDeg - g.lon_min) / g.step_deg));
    var r0 = Math.max(0, Math.floor((g.lat_max - (maxLat + padDeg)) / g.step_deg));
    var r1 = Math.min(H - 1, Math.ceil((g.lat_max - (minLat - padDeg)) / g.step_deg));

    var subW = c1 - c0 + 1;
    var subH = r1 - r0 + 1;
    var mmiGrid = new Float32Array(subW * subH);
    var distEpiKmGrid = new Float32Array(subW * subH);

    var popByMmi = { 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 };
    var maxPga = 0.0, maxPgv = 0.0, maxMmi = 1.0;

    var mainEpiLon = sources[0].epi_lon;
    var mainEpiLat = sources[0].epi_lat;
    var mainSc = ENG.localMetersScale(mainEpiLat);

    for (var r = r0; r <= r1; r++) {
      var lat = g.lat_max - (r + 0.5) * g.step_deg;
      var dyMain = (lat - mainEpiLat) * mainSc.mPerDegLat;
      var rowBaseFull = r * W;
      var rowBaseSub = (r - r0) * subW;

      for (var c = c0; c <= c1; c++) {
        var lon = g.lon_min + (c + 0.5) * g.step_deg;
        var fullIdx = rowBaseFull + c;
        var subIdx = rowBaseSub + (c - c0);
        var vs30 = state.vs30Arr[fullIdx];

        var dxMain = (lon - mainEpiLon) * mainSc.mPerDegLon;
        distEpiKmGrid[subIdx] = Math.hypot(dxMain, dyMain) / 1000.0;

        var bestPga = 0.0, bestPgv = 0.0, bestMmi = 1.0;
        for (var j = 0; j < prepared.length; j++) {
          var pj = prepared[j];
          var sx = (lon - pj.src.epi_lon) * pj.sc.mPerDegLon;
          var sy = (lat - pj.src.epi_lat) * pj.sc.mPerDegLat;
          var rjb = ENG.pointToSegsKm(sx, sy, pj.segs);
          if (rjb > 450.0) continue;
          var gm = ENG.asb14RjbWithSigma(pj.src.mag, pj.src.rake, rjb, vs30, nSigma);
          if (gm.pga > bestPga) bestPga = gm.pga;
          if (gm.pgv > bestPgv) bestPgv = gm.pgv;
          var mm = ENG.worden2012Mmi(gm.pga, gm.pgv, rjb, pj.src.mag).mmi;
          if (mm > bestMmi) bestMmi = mm;
        }

        mmiGrid[subIdx] = bestMmi;
        if (bestPga > maxPga) maxPga = bestPga;
        if (bestPgv > maxPgv) maxPgv = bestPgv;
        if (bestMmi > maxMmi) maxMmi = bestMmi;

        var pop = state.popArr[fullIdx];
        if (pop > 0.0 && bestMmi >= 3.5) {
          var lvl = Math.max(4, Math.min(10, Math.round(bestMmi)));
          popByMmi[lvl] += pop;
        }
      }
    }

    // Etkilenen il ve ilçeler (places_tr.json)
    var places = (DATA.places && DATA.places.places) || [];
    var affectedPlaces = [];
    for (var pi2 = 0; pi2 < places.length; pi2++) {
      var plRec = places[pi2]; // [name, province, lon, lat, pop, is_province]
      var plon = plRec[2], plat = plRec[3];
      if (plon < minLon - padDeg || plon > maxLon + padDeg || plat < minLat - padDeg || plat > maxLat + padDeg) continue;
      var pVs = sampleVs30(plon, plat);
      var pPga = 0.0, pPgv = 0.0, pMmi = 1.0, pRjb = Infinity;
      for (var j2 = 0; j2 < prepared.length; j2++) {
        var pj2 = prepared[j2];
        var rjbP = ENG.pointToSegsKm(
          (plon - pj2.src.epi_lon) * pj2.sc.mPerDegLon,
          (plat - pj2.src.epi_lat) * pj2.sc.mPerDegLat,
          pj2.segs
        );
        if (rjbP < pRjb) pRjb = rjbP;
        var gmP = ENG.asb14RjbWithSigma(pj2.src.mag, pj2.src.rake, rjbP, pVs, nSigma);
        if (gmP.pga > pPga) pPga = gmP.pga;
        if (gmP.pgv > pPgv) pPgv = gmP.pgv;
        var mmP = ENG.worden2012Mmi(gmP.pga, gmP.pgv, rjbP, pj2.src.mag).mmi;
        if (mmP > pMmi) pMmi = mmP;
      }
      if (pMmi >= 4.5) {
        affectedPlaces.push({
          name: plRec[0],
          province: plRec[1],
          lon: plon,
          lat: plat,
          pop: plRec[4],
          isProv: plRec[5] === 1,
          mmi: pMmi,
          pga: pPga,
          pgv: pPgv,
          rjb: pRjb
        });
      }
    }
    affectedPlaces.sort(function (a, b) {
      if (Math.abs(b.mmi - a.mmi) > 0.12) return b.mmi - a.mmi;
      return b.pga - a.pga;
    });

    // Baz istasyonu vekili (OpenCelliD: MMI >= VIII ve MMI >= VII içinde kalan açık-veri sahaları)
    var cellSites = (DATA.cells && DATA.cells.sites) || [];
    var cellsMmi8 = 0, cellsMmi7 = 0;
    var impactedCellFeatures = [];
    for (var ci = 0; ci < cellSites.length; ci++) {
      var cs = cellSites[ci]; // [lon, lat, n_cells, op_a_cells]
      var cc = Math.floor((cs[0] - g.lon_min) / g.step_deg);
      var cr = Math.floor((g.lat_max - cs[1]) / g.step_deg);
      if (cc < c0 || cc > c1 || cr < r0 || cr > r1) continue;
      var cmmi = mmiGrid[(cr - r0) * subW + (cc - c0)];
      if (cmmi >= 6.5) {
        cellsMmi7++;
        var is8 = cmmi >= 7.5;
        if (is8) {
          cellsMmi8++;
        }
        if (impactedCellFeatures.length < 4000) {
          impactedCellFeatures.push({
            type: "Feature",
            properties: { mmi8: is8 ? 1 : 0, n: cs[2] },
            geometry: { type: "Point", coordinates: [cs[0], cs[1]] }
          });
        }
      }
    }

    // Kaba COW göstergesi (vekil — G33/G38 kapasite bandı: 1.700–3.500 kişi/COW [VARSAYIM]):
    // MMI >= VIII maruz nüfusunun %15-%45'lik hizmet boşluğu aralığı varsayımıyla (kaba gösterge, aralık).
    var popMmi8Plus = popByMmi[8] + popByMmi[9] + popByMmi[10];
    var popMmi7Plus = popByMmi[7] + popMmi8Plus;
    var cowLo = popMmi8Plus > 5000 ? Math.max(1, Math.round((popMmi8Plus * 0.15) / 3500)) : (popMmi7Plus > 25000 ? 1 : 0);
    var cowHi = popMmi8Plus > 5000 ? Math.max(cowLo + 1, Math.round((popMmi8Plus * 0.45) / 1700)) : (popMmi7Plus > 25000 ? Math.max(2, Math.round((popMmi7Plus * 0.08) / 1700)) : 0);

    // İsteğe bağlı PAGER Türkiye can kaybı aralığı (varsayılanda kapalı katman)
    var pager = ENG.pagerTurkeyFatality(popByMmi);

    // İstanbul 4 pilot ilçe merkezinde ASB14 PGA (g) örneklemesi (G3 55-senaryo eşleştirici)
    var istanbulDistrictPga = null;
    var istMat = typeof window !== "undefined" ? window.__IST_SCENARIO_MATRIX : null;
    if (istMat && istMat.ilceler) {
      istanbulDistrictPga = {};
      var dKeys = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"];
      for (var dk = 0; dk < dKeys.length; dk++) {
        var dSlug = dKeys[dk];
        var dMeta = istMat.ilceler[dSlug];
        if (!dMeta) continue;
        var dVs = sampleVs30(dMeta.center_lon, dMeta.center_lat);
        var dBestPga = 0.0;
        for (var ds = 0; ds < prepared.length; ds++) {
          var pjD = prepared[ds];
          var rjbD = ENG.pointToSegsKm(
            (dMeta.center_lon - pjD.src.epi_lon) * pjD.sc.mPerDegLon,
            (dMeta.center_lat - pjD.src.epi_lat) * pjD.sc.mPerDegLat,
            pjD.segs
          );
          var gmD = ENG.asb14RjbWithSigma(pjD.src.mag, pjD.src.rake, rjbD, dVs, nSigma);
          if (gmD.pga > dBestPga) dBestPga = gmD.pga;
        }
        istanbulDistrictPga[dSlug] = dBestPga;
      }
    }

    var boundsLonLat = [
      [g.lon_min + c0 * g.step_deg, g.lat_max - r0 * g.step_deg],         // top-left
      [g.lon_min + (c1 + 1) * g.step_deg, g.lat_max - r0 * g.step_deg],   // top-right
      [g.lon_min + (c1 + 1) * g.step_deg, g.lat_max - (r1 + 1) * g.step_deg], // bottom-right
      [g.lon_min + c0 * g.step_deg, g.lat_max - (r1 + 1) * g.step_deg]    // bottom-left
    ];

    return {
      subW: subW,
      subH: subH,
      boundsLonLat: boundsLonLat,
      mmiGrid: mmiGrid,
      distEpiKmGrid: distEpiKmGrid,
      popByMmi: popByMmi,
      popMmi7Plus: popMmi7Plus,
      popMmi8Plus: popMmi8Plus,
      maxPga: maxPga,
      maxPgv: maxPgv,
      maxMmi: maxMmi,
      totalRupLenKm: totalRupLenKm,
      affectedPlaces: affectedPlaces,
      cellsMmi8: cellsMmi8,
      cellsMmi7: cellsMmi7,
      impactedCellFeatures: impactedCellFeatures,
      cowRange: [cowLo, cowHi],
      pager: pager,
      istanbulDistrictPga: istanbulDistrictPga,
      computeMs: Math.round(performance.now() - t0),
      sources: sources
    };
  }

  // ---- 3. MMI Canvas Çizimi ve P/S Dalga Halkası Üretimi ----
  function renderMmiCanvas(res, maxRadiusKm) {
    if (!state.mmiCanvas) {
      state.mmiCanvas = document.createElement("canvas");
    }
    var canvas = state.mmiCanvas;
    canvas.width = res.subW;
    canvas.height = res.subH;
    var ctx = canvas.getContext("2d");
    var imgData = ctx.createImageData(res.subW, res.subH);
    var d = imgData.data;
    var mmi = res.mmiGrid;
    var dist = res.distEpiKmGrid;
    var lim = maxRadiusKm == null ? Infinity : maxRadiusKm;

    for (var i = 0, p = 0; i < mmi.length; i++, p += 4) {
      var v = mmi[i];
      if (v < 3.5 || dist[i] > lim) {
        d[p + 3] = 0;
        continue;
      }
      var lvl = Math.max(4, Math.min(10, Math.round(v)));
      var c = MMI_COLORS[lvl].rgba;
      d[p] = c[0];
      d[p + 1] = c[1];
      d[p + 2] = c[2];
      // S-dalga cephesinde yumuşak geçiş
      var alpha = c[3];
      if (lim < Infinity && dist[i] > lim - 18.0) {
        alpha = Math.round(alpha * Math.max(0.0, (lim - dist[i]) / 18.0));
      }
      d[p + 3] = alpha;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function makeCircleGeojson(lon, lat, radiusKm, propKind) {
    if (radiusKm <= 0.5) return { type: "FeatureCollection", features: [] };
    var sc = ENG.localMetersScale(lat);
    var rM = radiusKm * 1000.0;
    var coords = [];
    var steps = 96;
    for (var i = 0; i <= steps; i++) {
      var ang = (i / steps) * Math.PI * 2.0;
      var pt = ENG.localMToLonLat(Math.cos(ang) * rM, Math.sin(ang) * rM, lon, lat, sc);
      coords.push([pt[0], pt[1]]);
    }
    return {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: { kind: propKind, r_km: Math.round(radiusKm) },
        geometry: { type: "LineString", coordinates: coords }
      }]
    };
  }

  function updateMmiOverlayOnMap(res, maxRadiusKm) {
    if (!state.mapReady) return;
    var url = renderMmiCanvas(res, maxRadiusKm);
    var src = state.map.getSource("mmi-overlay");
    if (src) {
      src.updateImage({ url: url, coordinates: res.boundsLonLat });
    } else {
      state.map.addSource("mmi-overlay", {
        type: "image",
        url: url,
        coordinates: res.boundsLonLat
      });
      state.map.addLayer({
        id: "mmi-overlay-layer",
        type: "raster",
        source: "mmi-overlay",
        paint: { "raster-opacity": 0.78, "raster-fade-duration": 0 }
      }, "gaf-faults-layer");
    }
  }

  function updateRuptureAndMarkersOnMap(sources) {
    if (!state.mapReady) return;
    var rupFeats = [];
    var epiFeats = [];
    for (var i = 0; i < sources.length; i++) {
      var s = sources[i];
      epiFeats.push({
        type: "Feature",
        properties: { label: "Mw " + ORTAK.fmtDec(s.mag, 1) },
        geometry: { type: "Point", coordinates: [s.epi_lon, s.epi_lat] }
      });
      if (!s.isPointSource) {
        for (var j = 0; j < s.polylines_lonlat.length; j++) {
          rupFeats.push({
            type: "Feature",
            properties: { name: s.name },
            geometry: { type: "LineString", coordinates: s.polylines_lonlat[j] }
          });
        }
      }
    }
    state.map.getSource("active-rupture").setData({ type: "FeatureCollection", features: rupFeats });
    state.map.getSource("active-epicenter").setData({ type: "FeatureCollection", features: epiFeats });
  }

  function updateWaveRings(tSec) {
    if (!state.mapReady || !state.activeSources.length) return;
    var s0 = state.activeSources[0];
    var rP = tSec * 6.0;  // P dalgası ≈ 6,0 km/sn
    var rS = tSec * 3.5;  // S dalgası ≈ 3,5 km/sn
    state.map.getSource("wave-p").setData(makeCircleGeojson(s0.epi_lon, s0.epi_lat, rP, "P"));
    state.map.getSource("wave-s").setData(makeCircleGeojson(s0.epi_lon, s0.epi_lat, rS, "S"));

    var mins = Math.floor(tSec / 60);
    var secs = Math.floor(tSec % 60);
    document.getElementById("timerText").textContent =
      "Deprem anından sonra: " + mins + ":" + (secs < 10 ? "0" : "") + secs;
    document.getElementById("pWaveKm").textContent = "P: " + Math.round(rP) + " km";
    document.getElementById("sWaveKm").textContent = "S: " + Math.round(rS) + " km";
  }

  function clearWaveRings() {
    if (!state.mapReady) return;
    var empty = { type: "FeatureCollection", features: [] };
    state.map.getSource("wave-p").setData(empty);
    state.map.getSource("wave-s").setData(empty);
  }

  // ---- 4. Animasyon Döngüsü (P = 6 km/sn, S = 3,5 km/sn) ----
  function stopAnimation() {
    if (state.animFrame) {
      cancelAnimationFrame(state.animFrame);
      state.animFrame = null;
    }
    state.animRunning = false;
  }

  function runSimulation(options) {
    options = options || {};
    stopAnimation();

    var sources = prepareSourcesForCurrentSelection();
    var res = computeFullField(sources, state.sigma);
    state.lastResult = res;

    updateRuptureAndMarkersOnMap(sources);
    if (state.mapReady) {
      state.map.getSource("impacted-cells").setData({
        type: "FeatureCollection",
        features: res.impactedCellFeatures
      });
    }
    renderStatsPanel(res);
    updateIstanbulBanner();
    updateIstanbulMatcherFromSim(res);

    if (options.fitBounds !== false && state.mapReady) {
      var s0 = sources[0];
      var z = state.activePresetId === "kahramanmaras_2023" ? 6.8 : (state.mag >= 7.3 ? 7.5 : 8.1);
      state.map.easeTo({
        center: [s0.epi_lon, s0.epi_lat],
        zoom: z,
        pitch: state.show3D ? 34 : 0,
        duration: (options.instant || options.phase === "mid" || options.phase === "end") ? 0 : 750
      });
    }

    // Ekran görüntüsü ve anlık seviye geçişleri için deterministik faz modu
    if (options.phase === "mid") {
      var tMid = options.simSeconds || 22;
      updateWaveRings(tMid);
      updateMmiOverlayOnMap(res, tMid * 3.5);
      return;
    }
    if (options.instant || options.phase === "end") {
      clearWaveRings();
      document.getElementById("timerText").textContent = "Deprem anından sonra: 1:10 (sarsıntı tamamlandı)";
      document.getElementById("pWaveKm").textContent = "P: 420 km";
      document.getElementById("sWaveKm").textContent = "S: 245 km";
      updateMmiOverlayOnMap(res, Infinity);
      return;
    }

    // Canlı dalga animasyonu: 0 -> 70 sn (gerçek zamanda ~4,2 sn sürer, P=6 km/sn, S=3,5 km/sn)
    var simDurationSec = 70.0;
    var realDurationMs = 4200.0;
    var tStart = performance.now();
    var lastOverlayStep = -1;
    state.animRunning = true;

    function tick(now) {
      if (!state.animRunning) return;
      var frac = Math.min(1.0, (now - tStart) / realDurationMs);
      var simT = frac * simDurationSec;
      updateWaveRings(simT);

      // Canvas'ı saniyede ~12 karede pürüzsüz güncelle
      var step = Math.floor(frac * 36);
      if (step !== lastOverlayStep) {
        lastOverlayStep = step;
        updateMmiOverlayOnMap(res, simT * 3.5);
      }

      if (frac < 1.0) {
        state.animFrame = requestAnimationFrame(tick);
      } else {
        state.animRunning = false;
        state.animFrame = null;
        clearWaveRings();
        document.getElementById("timerText").textContent = "Deprem anından sonra: 1:10 (tamamlandı)";
        updateMmiOverlayOnMap(res, Infinity);
      }
    }
    state.animFrame = requestAnimationFrame(tick);
  }

  // ---- 5. İstatistik Paneli (SİM3) ve Geri Test Paneli (SİM4) ----
  var IST_DISTRICT_NAMES = {
    bakirkoy: "Bakırköy",
    fatih: "Fatih",
    zeytinburnu: "Zeytinburnu",
    avcilar: "Avcılar"
  };

  function syncIstanbulBannerDistrict(distSlug, deepHref) {
    var distSelEl = document.getElementById("istPlanDistrictSel");
    var slug = distSlug || (distSelEl ? distSelEl.value : "bakirkoy");
    var mat = window.__IST_SCENARIO_MATRIX;
    var dName = (mat && mat.ilceler && mat.ilceler[slug] && mat.ilceler[slug].ad) || IST_DISTRICT_NAMES[slug] || slug;
    var titleEl = document.getElementById("istCrossTitle");
    if (titleEl) {
      titleEl.textContent = "İstanbul / " + dName + " hazır planı:";
    }
    var demoLink = document.getElementById("istCrossDemoLink");
    if (demoLink) {
      demoLink.href = "onplan.html?demo=1&ilce=" + encodeURIComponent(slug);
    }
    var crossLink = document.getElementById("istCrossLink");
    if (crossLink) {
      crossLink.href = deepHref || ("onplan.html?ilce=" + encodeURIComponent(slug));
    }
  }

  function updateIstanbulBanner() {
    var box = document.getElementById("istanbulCrossBanner");
    var nearIst = state.activePresetId === "istanbul_marmara" ||
      (state.epiLon >= 28.0 && state.epiLon <= 29.6 && state.epiLat >= 40.55 && state.epiLat <= 41.35);
    box.classList.toggle("visible", nearIst);
    syncIstanbulBannerDistrict();
  }

  var _lastIstMatchObs = null;
  var _lastIstMatchMode = "Simülatör";
  var _lastIstMatchOpts = { useMag: true };

  function renderIstanbulMatchResult(obs, modeLabel, opts) {
    _lastIstMatchObs = obs;
    _lastIstMatchMode = modeLabel || "Simülatör";
    _lastIstMatchOpts = opts || { useMag: true };

    var outEl = document.getElementById("istMatchOutput");
    var mat = window.__IST_SCENARIO_MATRIX;
    var matcher = window.IST_MATCHER;
    if (!outEl || !mat || !matcher || !obs || !obs.pga_g) return;

    var res;
    try {
      res = matcher.matchScenarios(mat, obs, _lastIstMatchOpts);
    } catch (err) {
      outEl.innerHTML = "<div class='sim-note-muted' style='color:#fca5a5;'>" + ORTAK.escapeHtml(err.message) + "</div>";
      return;
    }

    var b = res.best;
    var distSelEl = document.getElementById("istPlanDistrictSel");
    var distSlug = distSelEl ? distSelEl.value : "bakirkoy";
    var dMeta = mat.ilceler[distSlug] || mat.ilceler.bakirkoy;

    if (res.out_of_library) {
      var basePlanHref = "onplan.html?ilce=" + encodeURIComponent(distSlug);
      syncIstanbulBannerDistrict(distSlug, basePlanHref);

      var obsOnlyRows = matcher.DISTRICTS.map(function (slug) {
        var dm = mat.ilceler[slug];
        var obsV = obs.pga_g[slug];
        return "<tr>" +
          "<td>" + ORTAK.escapeHtml(dm ? dm.ad : slug) + "</td>" +
          "<td class='tabular-nums'>" + (obsV != null ? ORTAK.fmtDec(obsV, 3) + " g" : "—") + "</td>" +
          "</tr>";
      }).join("");

      var reasonTxt = res.max_obs_pga_g < matcher.MIN_SIGNIFICANT_PGA_G
        ? "İstanbul 4 pilot ilçesinde hesaplanan en yüksek sarsıntı çok zayıf (" + ORTAK.fmtDec(res.max_obs_pga_g, 3) + " g < 0,020 g); bu nedenle 55 Marmara senaryosu eşleştirmesi ve İstanbul COW sıralaması gösterilmiyor."
        : "Sarsıntı örüntüsü 55 Marmara senaryosu kütüphanesinden uzak (en yakın RMSE_log10 = " + ORTAK.fmtDec(b.rmse_log10_pga, 3) + " > 0,300); yanıltıcı olmamak için İstanbul senaryo/COW eşleşmesi gizlendi.";

      outEl.innerHTML =
        "<div style='display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;'>" +
          "<span><b>" + ORTAK.escapeHtml(_lastIstMatchMode) + "</b></span>" +
          "<span class='ist-badge kutuphane_disi'>" + ORTAK.escapeHtml(res.uncertainty_label_tr) + "</span>" +
        "</div>" +
        "<div class='sim-note-muted' style='color:#fecaca;'><strong>Bu deprem İstanbul pilot kütüphanesi dışında.</strong> " + ORTAK.escapeHtml(reasonTxt) + "</div>" +
        "<table class='sim-table'><thead><tr><th>İstanbul Pilot İlçesi</th><th>Gözlem/Sim PGA</th></tr></thead><tbody>" +
        obsOnlyRows + "</tbody></table>" +
        "<div style='display:flex;justify-content:flex-end;margin-top:4px;'>" +
          "<a class='sim-cross-btn' href='" + ORTAK.escapeHtml(basePlanHref) + "'>İstanbul Ön Planını İncele →</a>" +
        "</div>";
      return;
    }

    var deepHref =
      "onplan.html?ilce=" + encodeURIComponent(distSlug) +
      "&senaryo=" + encodeURIComponent(b.id) +
      "&p1=" + encodeURIComponent(res.p_top1.toFixed(4)) +
      "&neff=" + encodeURIComponent(res.n_eff.toFixed(2));
    syncIstanbulBannerDistrict(distSlug, deepHref);

    var distRows = matcher.DISTRICTS.map(function (slug) {
      var dm = mat.ilceler[slug];
      var obsV = obs.pga_g[slug];
      var scV = b.ilceler[slug] ? b.ilceler[slug].pga_g : null;
      var yik = b.ilceler[slug] ? b.ilceler[slug].yikilan_bina : null;
      return "<tr>" +
        "<td>" + ORTAK.escapeHtml(dm ? dm.ad : slug) + "</td>" +
        "<td class='tabular-nums'>" + (obsV != null ? ORTAK.fmtDec(obsV, 3) + " g" : "—") + "</td>" +
        "<td class='tabular-nums'>" + (scV != null ? ORTAK.fmtDec(scV, 3) + " g" : "—") + "</td>" +
        "<td class='tabular-nums'>" + (yik != null ? ORTAK.fmtInt(yik) : "—") + "</td>" +
        "</tr>";
    }).join("");

    var top5Rows = res.top5.map(function (sc) {
      return "<tr>" +
        "<td class='tabular-nums'>#" + sc.id + "</td>" +
        "<td class='tabular-nums'>M" + ORTAK.fmtDec(sc.M, 1) + " (" + ORTAK.fmtInt(sc.merkez_km) + " km)</td>" +
        "<td class='tabular-nums'>" + ORTAK.fmtDec(sc.rmse_log10_pga, 3) + "</td>" +
        "<td class='tabular-nums'>" + ORTAK.fmtPct(sc.weight, 1) + "</td>" +
        "</tr>";
    }).join("");

    var allPlanPts = (dMeta && dMeta.plan_sebeke_ozet) || [];
    var hideCem = window.__SIM_HIDE_CEMETERY !== false;
    var cemCountInAll = allPlanPts.filter(function (pt) {
      return ORTAK.isCemetery(pt.ad, pt.tur);
    }).length;
    var visiblePts = (hideCem
      ? allPlanPts.filter(function (pt) { return !ORTAK.isCemetery(pt.ad, pt.tur); })
      : allPlanPts
    ).slice(0, 5);
    var hasVisibleCem = visiblePts.some(function (pt) { return ORTAK.isCemetery(pt.ad, pt.tur); });

    var planRows = visiblePts.map(function (pt) {
      var lbl = ORTAK.placeLabel(pt.ad, pt.tur);
      var isCem = ORTAK.isCemetery(pt.ad, pt.tur);
      var warnBadge = isCem
        ? "<br/><span style='color:#fbbf24;font-size:9.5px;font-weight:700;'>&#9888;&#65039; Mezarlık · saha izni gerekir</span>"
        : "";
      return "<tr>" +
        "<td class='tabular-nums'>#" + pt.sira + "</td>" +
        "<td>" + ORTAK.escapeHtml(lbl) + warnBadge + "</td>" +
        "<td class='tabular-nums'>" + ORTAK.fmtPct(pt.dayaniklilik, 1) + "</td>" +
        "<td class='tabular-nums'>" + ORTAK.fmtInt(pt.ortalama_karsilanan_kisi) + "</td>" +
        "</tr>";
    }).join("");

    var cemToolbar = cemCountInAll > 0
      ? "<div style='display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px;'>" +
          "<label style='display:inline-flex;align-items:center;gap:5px;font-size:10px;color:#cbd5e1;cursor:pointer;'>" +
            "<input type='checkbox' id='chkSimHideCemetery'" + (hideCem ? " checked" : "") + "/>" +
            "<span>OSM mezarlık alanlarını listeden çıkar (" + cemCountInAll + " alan)</span>" +
          "</label>" +
        "</div>"
      : "";

    var cemNote = "";
    if (cemCountInAll > 0 && hideCem) {
      cemNote = "<div class='sim-note-muted' style='color:#fde68a;margin-top:3px;'>" +
        "&#9888;&#65039; OSM açık alan filtresinden gelen " + cemCountInAll + " mezarlık alanı (araç girişi/saha izni gerektirir) varsayılan olarak gizlendi; görmek için yukarıdaki kutuyu kaldırabilirsiniz." +
      "</div>";
    } else if (hasVisibleCem) {
      cemNote = "<div class='sim-note-muted' style='color:#fde68a;margin-top:3px;'>" +
        "&#9888;&#65039; Mezarlık olarak işaretli noktalar OSM açık alan filtresinden gelmiştir; araç girişi ve konuşlanma izni saha denetimi gerektirir (Ön Plan'daki Canlı Motorda hariç tutulabilir)." +
      "</div>";
    }

    var wy = res.weighted_yikilan.toplam;
    outEl.innerHTML =
      "<div style='display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;'>" +
        "<span><b>" + ORTAK.escapeHtml(_lastIstMatchMode) + "</b> → En yakın: <b>#" + b.id +
        "</b> (M" + ORTAK.fmtDec(b.M, 1) + ", " + ORTAK.fmtInt(b.merkez_km) + " km)</span>" +
        "<span class='ist-badge " + ORTAK.escapeHtml(res.uncertainty_level) + "'>" + ORTAK.escapeHtml(res.uncertainty_label_tr) + "</span>" +
      "</div>" +
      "<div class='sim-note-muted'>" +
        "RMSE_log10: <b>" + ORTAK.fmtDec(b.rmse_log10_pga, 3) + "</b> · " +
        "P(#1): <b>" + ORTAK.fmtPct(res.p_top1, 1) + "</b> · " +
        "N_eff: <b>" + ORTAK.fmtDec(res.n_eff, 1) + "/55</b> · " +
        "Yıkılan bina (p10–p90): <b>" + ORTAK.fmtInt(wy.p10) + "–" + ORTAK.fmtInt(wy.p90) + "</b>" +
      "</div>" +
      "<table class='sim-table'><thead><tr><th>İlçe</th><th>Gözlem/Sim PGA</th><th>Senaryo PGA</th><th>Yıkılan</th></tr></thead><tbody>" +
      distRows + "</tbody></table>" +
      "<div class='sim-note-muted' style='margin-top:2px;'><b>İlk 5 olası senaryo:</b></div>" +
      "<table class='sim-table'><thead><tr><th>#</th><th>Senaryo</th><th>RMSE</th><th>Olasılık</th></tr></thead><tbody>" +
      top5Rows + "</tbody></table>" +
      "<div class='sim-note-muted' style='margin-top:2px;'><b>" + ORTAK.escapeHtml(dMeta.ad) + " ilk 5 COW noktası (55 senaryo dayanıklı plan · r = 1 km, elektrik kaybı = %27,5 [VARSAYIM], 8.000 tavan):</b></div>" +
      cemToolbar +
      "<table class='sim-table'><thead><tr><th>#</th><th>Alan</th><th>Day.</th><th>Ort. kişi</th></tr></thead><tbody>" +
      planRows + "</tbody></table>" +
      cemNote +
      "<div style='display:flex;justify-content:flex-end;margin-top:4px;'>" +
        "<a class='sim-cross-btn' href='" + ORTAK.escapeHtml(deepHref) + "'>Seçili Senaryoyu Ön Plan'da Aç →</a>" +
      "</div>";

    var chkCemEl = document.getElementById("chkSimHideCemetery");
    if (chkCemEl) {
      chkCemEl.addEventListener("change", function () {
        window.__SIM_HIDE_CEMETERY = Boolean(chkCemEl.checked);
        renderIstanbulMatchResult(_lastIstMatchObs, _lastIstMatchMode, _lastIstMatchOpts);
      });
    }
  }

  function updateIstanbulMatcherFromSim(res) {
    if (!res || !res.istanbulDistrictPga) return;
    var s0 = (res.sources && res.sources[0]) || {};
    var magVal = s0.mag != null ? Number(s0.mag) : state.mag;
    renderIstanbulMatchResult(
      { M: magVal, pga_g: res.istanbulDistrictPga },
      "Simülatör (" + ORTAK.fmtDec(magVal, 1) + ")",
      { useMag: true }
    );
  }

  function runManualIstanbulMatch() {
    var obs = {
      M: Number(document.getElementById("manMag").value),
      pga_g: {
        bakirkoy: Number(document.getElementById("manPgaBakirkoy").value),
        fatih: Number(document.getElementById("manPgaFatih").value),
        zeytinburnu: Number(document.getElementById("manPgaZeytinburnu").value),
        avcilar: Number(document.getElementById("manPgaAvcilar").value)
      }
    };
    var useMag = document.getElementById("manUseMag").checked;
    renderIstanbulMatchResult(obs, "Manuel / ShakeMap", { useMag: useMag });
  }

  function renderStatsPanel(res) {
    var s0 = res.sources[0];
    var levelTxt = state.sigma === 1 ? "Kötü (+1σ, 84. yüzdelik)" : (state.sigma === -1 ? "İyi (−1σ, 16. yüzdelik)" : "Medyan (ASB14)");
    var srcHtml =
      "<strong>" + ORTAK.escapeHtml(state.placeLabel) + "</strong><br/>" +
      "<span>Kaynak: " + ORTAK.escapeHtml(s0.name) +
      (res.sources.length > 1 ? " + " + ORTAK.escapeHtml(res.sources[1].name) : "") + "</span><br/>" +
      "<span style='color:var(--muted);'>" +
      (s0.isPointSource
        ? "<strong>Nokta kaynak</strong> (30 km içinde GAF-DB fay izi yok)"
        : ("Kırılma uzunluğu: <strong>" + ORTAK.fmtDec(res.totalRupLenKm, 1) + " km</strong> · " +
           "WC94: " + ORTAK.fmtDec(ENG.wc94LengthKm(s0.mag), 1) + " km · " + ORTAK.escapeHtml(ORTAK.slipLabel(s0.slip)))) +
      " · Seviye: <strong>" + levelTxt + "</strong></span>";
    if (s0.noteTr) {
      srcHtml += "<div class='sim-note-muted' style='margin-top:3px;'>" + ORTAK.escapeHtml(s0.noteTr) + "</div>";
    }
    document.getElementById("sourceSummary").innerHTML = srcHtml;

    // KPI satırı
    document.getElementById("kpiMaxMmi").textContent = ORTAK.mmiToRoman(res.maxMmi) + " (" + ORTAK.fmtDec(res.maxMmi, 1) + ")";
    document.getElementById("kpiMaxPga").textContent = ORTAK.fmtDec(res.maxPga, 2) + " g";
    document.getElementById("kpiMaxPgv").textContent = "PGV: " + ORTAK.fmtDec(res.maxPgv, 0) + " cm/sn";
    document.getElementById("kpiPop7").textContent = ORTAK.fmtPop(res.popMmi7Plus);
    document.getElementById("kpiPop8Sub").textContent = "MMI ≥ VIII: " + ORTAK.fmtPop(res.popMmi8Plus);

    // MMI maruz kalan nüfus çubukları
    var maxPopBar = 1;
    for (var m = 4; m <= 10; m++) {
      if (res.popByMmi[m] > maxPopBar) maxPopBar = res.popByMmi[m];
    }
    var mmiHtml = "";
    for (var lvl = 10; lvl >= 4; lvl--) {
      var pop = res.popByMmi[lvl] || 0;
      var pctW = pop > 0 ? Math.max(2, Math.round((pop / maxPopBar) * 100)) : 0;
      var c = MMI_COLORS[lvl];
      mmiHtml +=
        '<div class="mmi-row">' +
          '<span class="mmi-badge" style="background:' + c.hex + ';">' + ORTAK.mmiToRoman(lvl) + " · " + lvl + "</span>" +
          '<div class="mmi-bar-track"><div class="mmi-bar-fill" style="width:' + pctW + '%;background:' + c.hex + ';"></div></div>' +
          '<span class="mmi-pop-val">' + ORTAK.fmtPop(pop) + "</span>" +
        "</div>";
    }
    document.getElementById("mmiBars").innerHTML = mmiHtml;

    // Etkilenen il ve ilçeler
    var topPlaces = res.affectedPlaces.slice(0, 12);
    var ptBody = document.getElementById("affectedPlacesBody");
    if (!topPlaces.length) {
      ptBody.innerHTML = '<tr><td colspan="4" class="sim-note-muted">MMI ≥ V etki alanında kayıtlı merkez yok.</td></tr>';
    } else {
      ptBody.innerHTML = topPlaces.map(function (p) {
        var mmiRound = Number(p.mmi.toFixed(1));
        var mLvl = Math.max(4, Math.min(10, Math.round(mmiRound)));
        var c = MMI_COLORS[mLvl];
        var nm = p.isProv ? ("<strong>" + ORTAK.escapeHtml(p.name) + " (İl)</strong>") : (ORTAK.escapeHtml(p.name) + " <span style='color:var(--muted);'>(" + ORTAK.escapeHtml(p.province) + ")</span>");
        return (
          '<tr class="clickable" data-lon="' + p.lon + '" data-lat="' + p.lat + '">' +
            "<td>" + nm + "</td>" +
            '<td><span class="mmi-badge" style="background:' + c.hex + ';padding:1px 5px;font-size:10px;">' + ORTAK.mmiToRoman(mmiRound) + " (" + ORTAK.fmtDec(mmiRound, 1) + ")</span></td>" +
            "<td>" + ORTAK.fmtDec(p.pga, 2) + " g</td>" +
            "<td>" + ORTAK.fmtDec(p.rjb, 0) + " km</td>" +
          "</tr>"
        );
      }).join("");
      ptBody.querySelectorAll("tr.clickable").forEach(function (tr) {
        tr.addEventListener("click", function () {
          state.map.flyTo({ center: [Number(tr.dataset.lon), Number(tr.dataset.lat)], zoom: 10.5, duration: 600 });
        });
      });
    }

    // Baz istasyonu vekili & kaba COW göstergesi
    document.getElementById("kpiCells8").textContent = ORTAK.fmtInt(res.cellsMmi8);
    document.getElementById("kpiCells7Sub").textContent = "MMI ≥ VII: " + ORTAK.fmtInt(res.cellsMmi7) + " saha";
    var cowTxt = res.cowRange[1] === 0
      ? "0–1 (düşük etki)"
      : (ORTAK.fmtInt(res.cowRange[0]) + "–" + ORTAK.fmtInt(res.cowRange[1]) + " COW");
    document.getElementById("kpiCowRange").textContent = cowTxt;

    // İsteğe bağlı PAGER can kaybı aralığı (tek sayı asla gösterilmez!)
    var pg = res.pager;
    var pBox = document.getElementById("pagerRangeBox");
    pBox.className = "pager-range-box pager-" + pg.alert_level;
    pBox.innerHTML =
      '<span>PAGER Aralığı (' + ORTAK.escapeHtml(pg.alert_label_tr) + ")</span>" +
      '<span style="font-size:15px;">' + ORTAK.escapeHtml(pg.range_label) + "</span>";

    var colColors = {
      green: "#22c55e",
      yellow: "#eab308",
      orange: "#f97316",
      red: "#ef4444"
    };
    var histHtml = pg.bin_probs.map(function (b) {
      var hPct = Math.max(4, Math.round(b.prob * 100));
      return (
        '<div class="pager-col" title="' + b.label + ": " + ORTAK.fmtPct(b.prob, 0) + '">' +
          '<div style="font-size:8.5px;color:#cbd5e1;">' + (b.prob >= 0.04 ? "%" + Math.round(b.prob * 100) : "") + "</div>" +
          '<div class="pager-col-bar" style="height:' + hPct + '%;background:' + colColors[b.alert] + ';"></div>' +
          '<div class="pager-col-lbl">' + b.label.replace("10.000–100.000", "10b–100b").replace("1.000–10.000", "1b–10b").replace("100–1.000", "100–1b").replace("100.000+", "100b+") + "</div>" +
        "</div>"
      );
    }).join("");
    document.getElementById("pagerHist").innerHTML = histHtml;
  }

  function renderBacktestPanel() {
    var tbody = document.getElementById("backtestBody");
    var evs = BACKTEST.events || [];
    tbody.innerHTML = evs.map(function (e) {
      return (
        '<tr class="clickable" data-preset="' + ORTAK.escapeHtml(e.id) + '" title="Bu tarihi depremi haritada çalıştır">' +
          "<td><strong>" + ORTAK.escapeHtml(e.label) + "</strong><br/><span style='color:var(--muted);font-size:9.5px;'>" + ORTAK.escapeHtml(e.display_mag) + "</span></td>" +
          "<td><strong>" + ORTAK.fmtDec(e.median_abs_ln_pga, 3) + "</strong><br/><span style='color:var(--muted);font-size:9.5px;'>×" + ORTAK.fmtDec(e.median_ratio_factor, 2) + "</span></td>" +
          "<td>" + ORTAK.fmtDec(e.median_abs_delta_mmi, 2) + "</td>" +
          "<td>" + ORTAK.escapeHtml(e.pager_sim_range) + "<br/><span style='color:var(--muted);font-size:9.5px;'>Gerçek: " + ORTAK.fmtInt(e.official_fatalities_tr) + "</span></td>" +
        "</tr>"
      );
    }).join("");
    tbody.querySelectorAll("tr.clickable").forEach(function (tr) {
      tr.addEventListener("click", function () {
        selectPreset(tr.dataset.preset, false);
      });
    });
    if (BACKTEST.summary) {
      document.getElementById("backtestSummary").innerHTML =
        "4 olay ortalaması: medyan |ln PGA| = <strong>" + ORTAK.fmtDec(BACKTEST.summary.mean_of_median_abs_ln_pga, 3) +
        "</strong> · medyan |ΔMMI| = <strong>" + ORTAK.fmtDec(BACKTEST.summary.mean_of_median_abs_delta_mmi, 2) +
        "</strong>";
    }
  }

  // ---- 6. SİM3 Yakınlaşınca Önceden Hesaplanmış 6 Şubat Bina/Blok Katmanı ----
  function checkAndLoadPrecomputedBuildings() {
    var statusEl = document.getElementById("bldgLayerNote");
    var emptyFc = { type: "FeatureCollection", features: [] };
    if (!state.mapReady || !state.showBldg) {
      if (state.mapReady && state.map.getSource("precomp-bldg")) {
        state.map.getSource("precomp-bldg").setData(emptyFc);
      }
      if (statusEl && !state.showBldg) {
        statusEl.textContent = "Sağ üstteki \"6 Şubat Binaları (v4)\" düğmesini açıp Antakya, İslahiye, Adıyaman, K.Maraş veya Osmaniye'ye yaklaşınca (zoom ≥ 11,5) önceden hesaplanmış dondurulmuş v4 en riskli %15 yapı birimi olasılıkları yüklenir.";
      }
      return;
    }
    var zoom = state.map.getZoom();
    var c = state.map.getCenter();
    var hit = PRECOMP_REGIONS.find(function (r) {
      return Math.abs(c.lng - r.lon) <= r.radiusDeg && Math.abs(c.lat - r.lat) <= r.radiusDeg;
    });
    if (!hit || zoom < 11.5) {
      if (state.map.getSource("precomp-bldg")) {
        state.map.getSource("precomp-bldg").setData(emptyFc);
      }
      statusEl.textContent = "6 Şubat bölgelerinden birine (Antakya, İslahiye, Adıyaman, K.Maraş, Osmaniye) yaklaşınca (zoom ≥ 11,5) önceden hesaplanmış v4 hasar olasılıkları açılır.";
      return;
    }
    statusEl.textContent = hit.label + " için önceden hesaplanmış 5. gün v4 hasar olasılığı yükleniyor...";
    var rk = hit.key;
    function renderLoaded(stObj) {
      if (!state.showBldg || !state.mapReady) return;
      var fc = stObj && (stObj.damage_blocks || stObj.top15_units);
      if (!fc || !Array.isArray(fc.features) || !fc.features.length) {
        state.map.getSource("precomp-bldg").setData(emptyFc);
        statusEl.textContent = hit.label + " için önceden hesaplanmış bina/birim verisi bulunamadı.";
        return;
      }
      state.map.getSource("precomp-bldg").setData(fc);
      var unitTxt = stObj.damage_blocks ? "blok" : "en riskli %15 yapı birimi";
      statusEl.textContent = hit.label + ": " + ORTAK.fmtInt(fc.features.length) + " " + unitTxt + " (5. gün v4 hasar olasılığı) haritada aktif (data/state_" + rk + "_t120h.js).";
    }
    if (window.KRIZ_STATIC && window.KRIZ_STATIC.states && window.KRIZ_STATIC.states[rk + "|t120h"]) {
      renderLoaded(window.KRIZ_STATIC.states[rk + "|t120h"]);
      return;
    }
    if (state.loadedPrecomp[rk]) return;
    state.loadedPrecomp[rk] = true;
    window.KRIZ_STATIC = window.KRIZ_STATIC || { states: {} };
    var scr = document.createElement("script");
    scr.src = "data/state_" + rk + "_t120h.js";
    scr.onload = function () {
      if (!state.showBldg) return;
      renderLoaded(window.KRIZ_STATIC && window.KRIZ_STATIC.states && window.KRIZ_STATIC.states[rk + "|t120h"]);
    };
    scr.onerror = function () {
      delete state.loadedPrecomp[rk];
      if (state.showBldg) {
        statusEl.textContent = hit.label + " bina katmanı dosyası bu pakette bulunamadı.";
      }
    };
    document.head.appendChild(scr);
  }

  // ---- 7. Etkileşim Bağlantıları ----
  function syncControlsUI() {
    var sl = document.getElementById("magSlider");
    sl.value = state.mag.toFixed(1);
    document.getElementById("magVal").textContent = "Mw " + ORTAK.fmtDec(state.mag, 1);

    document.querySelectorAll(".sim-preset-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.preset === state.activePresetId);
    });
    document.querySelectorAll(".sim-level-btn").forEach(function (btn) {
      btn.classList.toggle("active", Number(btn.dataset.sigma) === state.sigma);
    });
    var istPills = document.getElementById("istMagPills");
    istPills.style.display = state.activePresetId === "istanbul_marmara" ? "flex" : "none";
  }

  function selectPreset(presetId, instant, phase, extraOpts) {
    var p = PRESETS.find(function (x) { return x.id === presetId; });
    if (!p) return;
    extraOpts = extraOpts || {};
    state.activePresetId = p.id;
    state.epiLon = p.sources[0].epi_lon;
    state.epiLat = p.sources[0].epi_lat;
    state.mag = extraOpts.magOverride != null ? extraOpts.magOverride : p.default_mag;
    state.placeLabel = p.label + " (" + p.subtitle + ")";
    syncControlsUI();
    runSimulation({
      instant: Boolean(instant),
      phase: phase,
      simSeconds: extraOpts.simSeconds
    });
  }

  function selectCustomLocation(lon, lat, label, opts) {
    state.activePresetId = null;
    state.epiLon = lon;
    state.epiLat = lat;
    state.placeLabel = label || ("Seçilen nokta (" + ORTAK.fmtDec(lat, 2) + "°K, " + ORTAK.fmtDec(lon, 2) + "°D)");
    syncControlsUI();
    runSimulation(opts || {});
  }

  function setupSearch() {
    var input = document.getElementById("placeSearch");
    var box = document.getElementById("searchResults");
    var places = (DATA.places && DATA.places.places) || [];

    function renderList(q) {
      var nq = trNorm(q.trim());
      if (!nq) {
        box.classList.remove("open");
        return;
      }
      var matches = [];
      for (var i = 0; i < places.length; i++) {
        var p = places[i];
        var n1 = trNorm(p[0]);
        var n2 = trNorm(p[1]);
        var score = -1;
        if (n1.indexOf(nq) === 0) score = 0;
        else if (n1.indexOf(nq) >= 0) score = 1;
        else if (n2.indexOf(nq) === 0) score = 2;
        else if (n2.indexOf(nq) >= 0) score = 3;
        if (score >= 0) {
          matches.push({ rec: p, score: score });
        }
      }
      matches.sort(function (a, b) {
        if (a.score !== b.score) return a.score - b.score;
        if (b.rec[5] !== a.rec[5]) return b.rec[5] - a.rec[5];
        return b.rec[4] - a.rec[4];
      });
      var top = matches.slice(0, 12);
      if (!top.length) {
        box.innerHTML = '<div class="sim-search-item" style="color:var(--muted);cursor:default;">Sonuç bulunamadı</div>';
      } else {
        box.innerHTML = top.map(function (m) {
          var r = m.rec;
          var badge = r[5] === 1 ? "İl Merkezi" : r[1];
          return (
            '<div class="sim-search-item" data-lon="' + r[2] + '" data-lat="' + r[3] + '" data-name="' + ORTAK.escapeHtml(r[0]) + '" data-prov="' + ORTAK.escapeHtml(r[1]) + '">' +
              "<span>" + ORTAK.escapeHtml(r[0]) + "</span>" +
              "<small>" + ORTAK.escapeHtml(badge) + "</small>" +
            "</div>"
          );
        }).join("");
        box.querySelectorAll(".sim-search-item[data-lon]").forEach(function (el) {
          el.addEventListener("click", function () {
            var nm = el.dataset.name === el.dataset.prov ? el.dataset.name : (el.dataset.name + ", " + el.dataset.prov);
            input.value = nm;
            box.classList.remove("open");
            selectCustomLocation(Number(el.dataset.lon), Number(el.dataset.lat), nm, { instant: false });
          });
        });
      }
      box.classList.add("open");
    }

    input.addEventListener("input", function () { renderList(input.value); });
    input.addEventListener("focus", function () { if (input.value.trim()) renderList(input.value); });
    document.addEventListener("click", function (ev) {
      if (!box.contains(ev.target) && ev.target !== input) box.classList.remove("open");
    });
  }

  function buildPresetButtons() {
    var wrap = document.getElementById("presetGrid");
    wrap.innerHTML = PRESETS.map(function (p) {
      var cls = "sim-preset-btn" + (p.is_istanbul ? " wide" : "");
      return (
        '<button class="' + cls + '" data-preset="' + ORTAK.escapeHtml(p.id) + '">' +
          ORTAK.escapeHtml(p.label) +
          "<small>" + ORTAK.escapeHtml(p.subtitle) + "</small>" +
        "</button>"
      );
    }).join("");
    wrap.querySelectorAll(".sim-preset-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectPreset(btn.dataset.preset, false);
      });
    });
  }

  function buildLegend() {
    var scale = document.getElementById("mmiLegendScale");
    var html = "";
    for (var lvl = 4; lvl <= 10; lvl++) {
      html += '<div class="sim-legend-chip" style="background:' + MMI_COLORS[lvl].hex + ';" title="MMI ' + ORTAK.mmiToRoman(lvl) + ": " + MMI_COLORS[lvl].label + '">' + ORTAK.mmiToRoman(lvl) + "</div>";
    }
    scale.innerHTML = html;
  }

  // ---- 8. MapLibre GL JS Başlatma (3B Eğik Görünüm + Çevrimdışı Türkiye Vektör Altlığı) ----
  function initMap() {
    var sourcesObj = {
      "tr-outline": {
        type: "geojson",
        data: DATA.outline || { type: "FeatureCollection", features: [] }
      },
      "gaf-faults": {
        type: "geojson",
        data: DATA.faults || { type: "FeatureCollection", features: [] }
      },
      "active-rupture": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "active-epicenter": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "wave-p": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "wave-s": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "impacted-cells": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      "precomp-bldg": { type: "geojson", data: { type: "FeatureCollection", features: [] } }
    };
    var layersArr = [
      { id: "bg-sea", type: "background", paint: { "background-color": "#081224" } },
      // Varsayılan çevrimdışı / file:/// güvenlik altlığı (harici karo isteği atmaz; internet yokken bile Türkiye sınırları net görünür)
      {
        id: "tr-outline-fill",
        type: "fill",
        source: "tr-outline",
        paint: {
          "fill-color": ["case", ["==", ["get", "is_tr"], true], "#14223a", "#0d1729"],
          "fill-opacity": 1.0
        }
      },
      {
        id: "tr-outline-line",
        type: "line",
        source: "tr-outline",
        paint: { "line-color": "#334c73", "line-width": 1.1 }
      }
    ];
    // Not: file:// açılışında OSM Referer göndermediği için 403 görseli dönmektedir;
    // başlangıçta harici karo isteği atılmaz, yalnızca http(s) üzerinde kullanıcı dilerse eklenebilir.
    var styleObj = {
      version: 8,
      sources: sourcesObj,
      layers: layersArr.concat([
        {
          id: "gaf-faults-layer",
          type: "line",
          source: "gaf-faults",
          paint: {
            "line-color": "#f59e0b",
            "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1.0, 9, 2.0],
            "line-opacity": 0.62
          }
        },
        {
          id: "precomp-bldg-layer",
          type: "fill",
          source: "precomp-bldg",
          filter: ["==", ["geometry-type"], "Polygon"],
          paint: {
            "fill-color": [
              "interpolate", ["linear"], ["coalesce", ["get", "p_any"], ["get", "p_dmg"], ["get", "damage_prob"], 0],
              0.0, "#22c55e",
              0.25, "#eab308",
              0.55, "#f97316",
              0.80, "#dc2626"
            ],
            "fill-opacity": 0.72
          }
        },
        {
          id: "precomp-bldg-points",
          type: "circle",
          source: "precomp-bldg",
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.8, 14, 5.2, 16, 7.5],
            "circle-color": [
              "interpolate", ["linear"], ["coalesce", ["get", "p_any"], ["get", "p_dmg"], ["get", "damage_prob"], 0],
              0.0, "#22c55e",
              0.25, "#eab308",
              0.55, "#f97316",
              0.80, "#dc2626"
            ],
            "circle-opacity": 0.86,
            "circle-stroke-width": 0.6,
            "circle-stroke-color": "#070d19"
          }
        },
        {
          id: "impacted-cells-layer",
          type: "circle",
          source: "impacted-cells",
          layout: { visibility: "none" },
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2.0, 10, 4.5],
            "circle-color": ["case", ["==", ["get", "mmi8"], 1], "#ef4444", "#38bdf8"],
            "circle-opacity": 0.78,
            "circle-stroke-width": 0.6,
            "circle-stroke-color": "#070d19"
          }
        },
        {
          id: "active-rupture-glow",
          type: "line",
          source: "active-rupture",
          paint: { "line-color": "#fef08a", "line-width": 8.0, "line-opacity": 0.45, "line-blur": 3 }
        },
        {
          id: "active-rupture-core",
          type: "line",
          source: "active-rupture",
          paint: { "line-color": "#ffffff", "line-width": 3.2, "line-opacity": 0.98 }
        },
        {
          id: "wave-p-halo",
          type: "line",
          source: "wave-p",
          paint: {
            "line-color": "#02131f",
            "line-width": 6.0,
            "line-opacity": 0.55
          }
        },
        {
          id: "wave-p-layer",
          type: "line",
          source: "wave-p",
          paint: {
            "line-color": "#22d3ee",
            "line-width": 3.0,
            "line-dasharray": [4, 2.5],
            "line-opacity": 0.98
          }
        },
        {
          id: "wave-s-halo",
          type: "line",
          source: "wave-s",
          paint: {
            "line-color": "#260900",
            "line-width": 7.5,
            "line-opacity": 0.62
          }
        },
        {
          id: "wave-s-layer",
          type: "line",
          source: "wave-s",
          paint: {
            "line-color": "#ff7a1a",
            "line-width": 4.0,
            "line-opacity": 0.98
          }
        },
        {
          id: "active-epicenter-ring",
          type: "circle",
          source: "active-epicenter",
          paint: {
            "circle-radius": 11,
            "circle-color": "rgba(239,68,68,0.32)",
            "circle-stroke-width": 2.2,
            "circle-stroke-color": "#fde047"
          }
        },
        {
          id: "active-epicenter-dot",
          type: "circle",
          source: "active-epicenter",
          paint: {
            "circle-radius": 4.5,
            "circle-color": "#ffffff"
          }
        }
      ])
    };

    state.map = new maplibregl.Map({
      container: "simMap",
      style: styleObj,
      center: [34.6, 39.0],
      zoom: 5.5,
      pitch: 34,
      bearing: 0,
      maxPitch: 60,
      preserveDrawingBuffer: true,
      attributionControl: false
    });
    state.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");

    state.map.on("error", function (ev) {
      // Çevrimdışı / file:/// durumunda OSM karo hataları sessizce atlanır;
      // Türkiye vektör altlığı + MMI katmanı kesintisiz çalışmaya devam eder.
      var msg = ev && ev.error && ev.error.message ? ev.error.message : "";
      if (msg && msg.indexOf("openstreetmap") < 0 && msg.indexOf("Failed to fetch") < 0) {
        if (window.console && console.warn) console.warn("MapLibre:", msg);
      }
    });

    function onMapReady() {
      if (state.mapReady) return;
      state.mapReady = true;

      state.map.on("click", function (ev) {
        var lon = Number(ev.lngLat.lng.toFixed(4));
        var lat = Number(ev.lngLat.lat.toFixed(4));
        document.getElementById("placeSearch").value = "";
        selectCustomLocation(lon, lat, "Harita tıklaması (" + ORTAK.fmtDec(lat, 2) + "°K, " + ORTAK.fmtDec(lon, 2) + "°D)", {
          fitBounds: false,
          instant: false
        });
      });

      state.map.on("moveend", function () {
        if (state.showBldg) checkAndLoadPrecomputedBuildings();
      });

      // URL parametreleri (deterministik ekran görüntüsü veya doğrudan paylaşım için)
      var qs = new URLSearchParams(window.location.search);
      var qPreset = qs.get("preset");
      var qPhase = qs.get("phase"); // "mid" | "end"
      var qSigma = qs.get("sigma");
      var qPager = qs.get("pager");
      if (qSigma === "1" || qSigma === "-1" || qSigma === "0") state.sigma = Number(qSigma);
      if (qPager === "1") {
        document.getElementById("pagerToggle").checked = true;
        document.getElementById("pagerBody").classList.add("open");
      }

      var qSimT = qs.has("t") ? Number(qs.get("t")) : 22;
      var qMag = qs.has("mag") ? Math.max(5.5, Math.min(8.0, Number(qs.get("mag")))) : null;

      if (qs.has("lat") && qs.has("lon")) {
        var qlat = Number(qs.get("lat"));
        var qlon = Number(qs.get("lon"));
        if (qMag != null) state.mag = qMag;
        var qLbl = qs.get("label") || ("Harita tıklaması (" + ORTAK.fmtDec(qlat, 2) + "°K, " + ORTAK.fmtDec(qlon, 2) + "°D)");
        selectCustomLocation(qlon, qlat, qLbl, {
          instant: !qPhase || qPhase === "end",
          phase: qPhase || "end",
          simSeconds: qSimT
        });
      } else {
        selectPreset(qPreset || "istanbul_marmara", !qPhase || qPhase === "end", qPhase || "end", {
          simSeconds: qSimT,
          magOverride: qMag
        });
      }
      var qScroll = qs.get("scroll");
      if (qScroll) {
        var sb = document.querySelector(".sim-sidebar");
        var target = document.getElementById(qScroll);
        if (sb && target) {
          setTimeout(function () { target.scrollIntoView({ block: "start" }); }, 150);
        }
      }
      window.__SIM_READY__ = true;
      window.__SIM_IDLE__ = false;
      state.map.once("idle", function () {
        window.__SIM_IDLE__ = true;
      });
    }

    // style.load çevrimdışı / file:/// durumunda bile harici OSM karolarını beklemeden anında tetiklenir
    state.map.on("style.load", onMapReady);
    state.map.on("load", onMapReady);
    if (state.map.isStyleLoaded && state.map.isStyleLoaded()) onMapReady();
  }

  // ---- 9. Başlangıç ----
  function boot() {
    ORTAK.renderTopBar(
      document.getElementById("ortakTopBar"),
      "simulator",
      "Mod 4 · Tarayıcıda Sunucusuz Deprem Simülatörü (ASB14 + WC94 + Worden 2012)"
    );
    ORTAK.renderWarnBox(document.getElementById("simWarnStrip"), ORTAK.SIM_DISCLAIMER_TR, true);

    buildPresetButtons();
    buildLegend();
    setupSearch();
    renderBacktestPanel();

    // Büyüklük kaydırıcısı
    document.getElementById("magSlider").addEventListener("input", function (ev) {
      state.mag = Number(ev.target.value);
      document.getElementById("magVal").textContent = "Mw " + ORTAK.fmtDec(state.mag, 1);
    });
    document.getElementById("magSlider").addEventListener("change", function () {
      runSimulation({ instant: true, fitBounds: false });
    });

    // İstanbul hızlı Mw 7,2 / 7,4 / 7,5 düğmeleri
    document.querySelectorAll(".ist-mag-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mag = Number(btn.dataset.mag);
        syncControlsUI();
        runSimulation({ instant: true, fitBounds: false });
      });
    });

    // Medyan / Kötü (+1σ) / İyi (−1σ)
    document.querySelectorAll(".sim-level-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.sigma = Number(btn.dataset.sigma);
        syncControlsUI();
        runSimulation({ instant: true, fitBounds: false });
      });
    });

    // Başlat & Anında Göster düğmeleri
    document.getElementById("btnStartSim").addEventListener("click", function () {
      runSimulation({ instant: false, fitBounds: true });
    });
    document.getElementById("btnInstantSim").addEventListener("click", function () {
      runSimulation({ instant: true, fitBounds: true });
    });

    // İsteğe bağlı PAGER can kaybı katmanı (varsayılanda kapalı!)
    document.getElementById("pagerToggle").addEventListener("change", function (ev) {
      document.getElementById("pagerBody").classList.toggle("open", ev.target.checked);
    });

    // Harita araç düğmeleri (3B Eğik, Faylar, Baz İstasyonları, 6 Şubat Binaları)
    document.getElementById("btnToggle3D").addEventListener("click", function (ev) {
      state.show3D = !state.show3D;
      ev.currentTarget.classList.toggle("active", state.show3D);
      if (state.mapReady) state.map.easeTo({ pitch: state.show3D ? 34 : 0, duration: 400 });
    });
    document.getElementById("btnToggleFaults").addEventListener("click", function (ev) {
      state.showFaults = !state.showFaults;
      ev.currentTarget.classList.toggle("active", state.showFaults);
      if (state.mapReady) {
        state.map.setLayoutProperty("gaf-faults-layer", "visibility", state.showFaults ? "visible" : "none");
      }
    });
    document.getElementById("btnToggleCells").addEventListener("click", function (ev) {
      state.showCells = !state.showCells;
      ev.currentTarget.classList.toggle("active", state.showCells);
      if (state.mapReady) {
        state.map.setLayoutProperty("impacted-cells-layer", "visibility", state.showCells ? "visible" : "none");
      }
    });
    document.getElementById("btnToggleBldg").addEventListener("click", function (ev) {
      state.showBldg = !state.showBldg;
      ev.currentTarget.classList.toggle("active", state.showBldg);
      checkAndLoadPrecomputedBuildings();
    });

    // İstanbul 55-senaryo eşleştirici denetimleri (G3)
    var istDistSel = document.getElementById("istPlanDistrictSel");
    if (istDistSel) {
      istDistSel.addEventListener("change", function () {
        syncIstanbulBannerDistrict(istDistSel.value);
        if (_lastIstMatchObs) {
          renderIstanbulMatchResult(_lastIstMatchObs, _lastIstMatchMode, _lastIstMatchOpts);
        }
      });
    }
    var btnUseSim = document.getElementById("btnUseSimMatch");
    if (btnUseSim) {
      btnUseSim.addEventListener("click", function () {
        if (state.lastResult) updateIstanbulMatcherFromSim(state.lastResult);
      });
    }
    var btnManual = document.getElementById("btnRunManualMatch");
    if (btnManual) btnManual.addEventListener("click", runManualIstanbulMatch);
    var btnSampleSm = document.getElementById("btnLoadSampleShakemap");
    if (btnSampleSm) {
      btnSampleSm.addEventListener("click", function () {
        document.getElementById("manPgaBakirkoy").value = "0.288";
        document.getElementById("manPgaFatih").value = "0.220";
        document.getElementById("manPgaZeytinburnu").value = "0.236";
        document.getElementById("manPgaAvcilar").value = "0.214";
        document.getElementById("manMag").value = "7.4";
        document.getElementById("manUseMag").checked = true;
        runManualIstanbulMatch();
      });
    }
    var btnParseJson = document.getElementById("btnParseShakemapJson");
    if (btnParseJson) {
      btnParseJson.addEventListener("click", function () {
        var txt = document.getElementById("manShakemapJson").value.trim();
        var matcher = window.IST_MATCHER;
        var mat = window.__IST_SCENARIO_MATRIX;
        if (!txt || !matcher) return;
        try {
          var parsed = matcher.parseShakeMapJson(txt, mat);
          if (parsed.pga_g.bakirkoy != null) document.getElementById("manPgaBakirkoy").value = parsed.pga_g.bakirkoy.toFixed(4);
          if (parsed.pga_g.fatih != null) document.getElementById("manPgaFatih").value = parsed.pga_g.fatih.toFixed(4);
          if (parsed.pga_g.zeytinburnu != null) document.getElementById("manPgaZeytinburnu").value = parsed.pga_g.zeytinburnu.toFixed(4);
          if (parsed.pga_g.avcilar != null) document.getElementById("manPgaAvcilar").value = parsed.pga_g.avcilar.toFixed(4);
          if (parsed.M != null) document.getElementById("manMag").value = String(parsed.M);
          renderIstanbulMatchResult(parsed, "ShakeMap JSON (" + ORTAK.sourceFormatLabel(parsed.source_format) + ")", { useMag: parsed.M != null });
        } catch (err) {
          document.getElementById("istMatchOutput").innerHTML =
            "<div class='sim-note-muted' style='color:#fca5a5;'>" + ORTAK.escapeHtml(err.message) + "</div>";
        }
      });
    }

    loadGrids().then(function () {
      initMap();
    }).catch(function (err) {
      document.getElementById("sourceSummary").textContent = "Veri yükleme hatası: " + err.message;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
