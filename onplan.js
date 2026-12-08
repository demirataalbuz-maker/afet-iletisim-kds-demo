/* İstanbul Ön Plan (gba_k075) — Sunucusuz Leaflet uygulaması
 * Yalnız origin/yigit içindeki web*_gba_k075 ve outputs*_gba_k075 verilerini kullanır.
 */
(function () {
  "use strict";

  var DISTRICTS = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"];
  var state = {
    district: "bakirkoy",
    scen: "all",       // "all" | "m76"
    cowN: 10,
    sokakKm: 2.0,
    depoN: 3,
    ip14Mode: "enerji0.275_r1000",
    ip14Energy: "enerji0.275_r1000",
    ip27Cap: "kap1000",
    selected: null,    // { kind: "plan_sebeke" | "plan", osm_id, sira }
    matchedScenarioId: null,
    matchedMeta: null, // { p1, neff }
    pendingScrollDogrulama: false,
    loadedScripts: {},
    sahaEnerjiCache: {},
    loadingDistrict: false
  };

  var map = L.map("map", {
    center: [40.98, 28.85],
    zoom: 13,
    preferCanvas: true
  });
  var canvasRenderer = L.canvas({ padding: 0.4 });

  var isFileProtocol = typeof window !== "undefined" && window.location && window.location.protocol === "file:";
  var OSM_ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> katkıcıları';

  var offlineGridLayer = null;
  if (L.GridLayer && typeof L.GridLayer.extend === "function") {
    var OfflineGrid = L.GridLayer.extend({
      createTile: function () {
        var t = document.createElement("canvas");
        var sz = this.getTileSize();
        t.width = sz.x;
        t.height = sz.y;
        var g = t.getContext("2d");
        if (g) {
          g.fillStyle = "#08101f";
          g.fillRect(0, 0, sz.x, sz.y);
          g.strokeStyle = "#142238";
          g.lineWidth = 1;
          g.strokeRect(0, 0, sz.x, sz.y);
        }
        return t;
      }
    });
    offlineGridLayer = new OfflineGrid({ attribution: OSM_ATTRIB });
  }
  if (map.attributionControl && typeof map.attributionControl.addAttribution === "function") {
    map.attributionControl.addAttribution(OSM_ATTRIB);
  }

  var baseLayers = {
    grid: offlineGridLayer,
    osm: null
  };
  var activeBase = baseLayers.grid;
  if (activeBase) activeBase.addTo(map);

  var optBaseOsm = document.getElementById("optBaseOsm");
  if (optBaseOsm && isFileProtocol) {
    optBaseOsm.disabled = true;
    optBaseOsm.textContent = "OSM Sokak Haritası (yerel sunucu gerekir)";
  }

  // Harita katman grupları
  var groups = {
    ilce: L.layerGroup().addTo(map),
    mahalle: L.layerGroup().addTo(map),
    yol: L.layerGroup().addTo(map),
    bina: L.layerGroup(),
    ilkSokaklar: L.layerGroup(),
    aday: L.layerGroup(),
    sahaEnerji: L.layerGroup(),
    g46Depo: L.layerGroup(),
    rotaHighlight: L.layerGroup().addTo(map),
    planKapsama: L.layerGroup(),
    planSebeke: L.layerGroup().addTo(map)
  };

  // ---- Yardımcılar ----
  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var OSM_TUR_TR = {
    aerodrome: "havalimanı",
    cemetery: "mezarlık",
    garden: "bahçe",
    grass: "çimenlik",
    grave_yard: "mezarlık",
    park: "park",
    parking: "otopark",
    pitch: "spor sahası",
    playground: "oyun parkı",
    recreation_ground: "mesire alanı",
    school: "okul bahçesi",
    university: "üniversite yerleşkesi"
  };

  function turLabel(tur) {
    if (window.ORTAK && typeof window.ORTAK.turLabel === "function") return window.ORTAK.turLabel(tur);
    if (!tur) return "alan";
    var k = String(tur).trim().toLowerCase();
    return OSM_TUR_TR[k] || String(tur);
  }

  var OSM_YOL_TR = {
    residential: "mahalle içi",
    secondary: "ikincil cadde",
    primary: "ana cadde",
    tertiary: "ara cadde",
    trunk: "ana arter",
    motorway: "otoyol",
    service: "servis yolu",
    unclassified: "ara sokak",
    living_street: "yaya öncelikli sokak",
    pedestrian: "yaya yolu",
    track: "toprak yol",
    road: "yol",
    secondary_link: "ikincil bağlantı",
    primary_link: "ana cadde bağlantısı",
    tertiary_link: "ara cadde bağlantısı",
    trunk_link: "ana arter bağlantısı",
    motorway_link: "otoyol bağlantısı"
  };

  function highwayLabel(hw) {
    if (window.ORTAK && typeof window.ORTAK.highwayLabel === "function") return window.ORTAK.highwayLabel(hw);
    if (!hw) return "yol";
    var k = String(hw).trim().toLowerCase();
    return OSM_YOL_TR[k] || String(hw);
  }

  var KAT_KAYNAK_TR = {
    gba: "GBA yüksekliği",
    osm: "OSM kat bilgisi",
    varsayilan: "varsayılan",
    default: "varsayılan",
    ibb: "İBB tahmini"
  };

  function katKaynakLabel(src) {
    if (!src) return "—";
    var k = String(src).trim().toLowerCase();
    return KAT_KAYNAK_TR[k] || String(src);
  }

  function placeLabel(ad, tur) {
    if (ad && String(ad).trim()) return String(ad);
    return "İsimsiz (" + turLabel(tur) + ")";
  }

  function fmtInt(v) {
    if (v == null || !isFinite(v)) return "—";
    return new Intl.NumberFormat("tr-TR").format(Math.round(Number(v)));
  }

  function fmtDec(v, d) {
    if (v == null || !isFinite(v)) return "—";
    return Number(v).toFixed(d == null ? 1 : d).replace(".", ",");
  }

  function fmtPct(frac, d) {
    if (frac == null || !isFinite(frac)) return "—";
    return "%" + fmtDec(Number(frac) * 100, d == null ? 1 : d);
  }

  function loadScriptOnce(src) {
    if (state.loadedScripts[src]) {
      return state.loadedScripts[src];
    }
    var p = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(src); };
      s.onerror = function () {
        delete state.loadedScripts[src];
        reject(new Error("Betik yüklenemedi: " + src));
      };
      document.head.appendChild(s);
    });
    state.loadedScripts[src] = p;
    return p;
  }

  function getCore() {
    return (window.__IST_CORE || {})[state.district] || null;
  }

  function getYol() {
    return (window.__IST_YOL || {})[state.district] || null;
  }

  function getBina() {
    return (window.__IST_BINA || {})[state.district] || null;
  }

  function getSokak() {
    return (window.__IST_SOKAK || {})[state.district] || null;
  }

  function roadColor(p) {
    if (p >= 0.35) return "#ef4444";
    if (p >= 0.15) return "#f97316";
    if (p >= 0.05) return "#eab308";
    return "#22c55e";
  }

  function buildingColor(p) {
    if (p >= 0.25) return "#ef4444";
    if (p >= 0.12) return "#f97316";
    if (p >= 0.05) return "#eab308";
    return "#38bdf8";
  }

  function mahalleColor(ratio) {
    if (ratio >= 0.20) return "#dc2626";
    if (ratio >= 0.12) return "#f97316";
    if (ratio >= 0.06) return "#eab308";
    return "#22c55e";
  }

  function sokakPriorityColor(rankRatio) {
    if (rankRatio <= 0.20) return "#f43f5e";
    if (rankRatio <= 0.50) return "#d946ef";
    if (rankRatio <= 0.80) return "#a855f7";
    return "#38bdf8";
  }

  function renderIlkSokaklar() {
    groups.ilkSokaklar.clearLayers();
    var sokak = getSokak();
    var countEl = document.getElementById("sokakActiveCount");
    var statusEl = document.getElementById("sokakStatus");
    if (!sokak || !Array.isArray(sokak.features)) {
      if (countEl) countEl.textContent = "0,25–20 km";
      return;
    }

    var allFeats = sokak.features;
    var filtered = allFeats.filter(function (f) {
      return Number((f.properties || {}).km_kumulatif) <= state.sokakKm + 1e-9;
    }).sort(function (a, b) {
      return Number((a.properties || {}).sira || 0) - Number((b.properties || {}).sira || 0);
    });

    var denom = Math.max(1, filtered.length);
    var gj = { type: "FeatureCollection", features: filtered };
    L.geoJSON(gj, {
      renderer: canvasRenderer,
      style: function (feat) {
        var p = feat.properties || {};
        var rankIdx = Math.max(1, Number(p.sira) || 1);
        var ratio = Math.min(1, rankIdx / denom);
        return {
          color: sokakPriorityColor(ratio),
          weight: ratio <= 0.20 ? 4.2 : (ratio <= 0.50 ? 3.2 : 2.3),
          opacity: 0.92
        };
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        layer.bindPopup(
          "<b>G8 Öncelik #" + esc(p.sira) + "</b> (" + esc(highwayLabel(p.tur || "yol")) + ")<br/>" +
          "Uzunluk: <b>" + fmtDec(p.uzunluk_m, 1) + " m</b><br/>" +
          "Kümülatif temizlik: <b>" + fmtDec(p.km_kumulatif, 3) + " km</b><br/>" +
          "Eğitim senaryolarında seçilme: <b>" + fmtPct(p.secilme_payi, 1) + "</b>"
        );
      }
    }).addTo(groups.ilkSokaklar);

    if (countEl) countEl.textContent = fmtInt(filtered.length) + " / " + fmtInt(allFeats.length) + " parça";
    if (statusEl) statusEl.textContent = "(" + fmtInt(filtered.length) + " / " + fmtInt(allFeats.length) + " parça aktif)";
  }

  // ---- Katman çizimleri ----
  function renderIlceAndMahalle(core) {
    groups.ilce.clearLayers();
    groups.mahalle.clearLayers();
    if (!core) return;

    L.geoJSON(core.ilce, {
      style: {
        color: "#38bdf8",
        weight: 2.2,
        fillOpacity: 0,
        dashArray: "5 4"
      },
      interactive: false
    }).addTo(groups.ilce);

    L.geoJSON(core.mahalle, {
      renderer: canvasRenderer,
      style: function (feat) {
        var p = feat.properties || {};
        var total = Number(p.bina_ibb) || 0;
        var heavy = (Number(p.cok_agir) || 0) + (Number(p.agir) || 0);
        var ratio = total > 0 ? heavy / total : 0;
        return {
          color: "#475569",
          weight: 1,
          fillColor: mahalleColor(ratio),
          fillOpacity: 0.22
        };
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        var total = Number(p.bina_ibb) || 0;
        var heavy = (Number(p.cok_agir) || 0) + (Number(p.agir) || 0);
        var ratio = total > 0 ? heavy / total : 0;
        layer.bindPopup(
          "<b>" + esc(p.ad || "Mahalle") + "</b><br/>" +
          "İBB 2019 Mw 7,5 senaryo tahmini<br/>" +
          "Çok ağır + Ağır: <b>" + fmtInt(heavy) + "</b> / " + fmtInt(total) + " (" + fmtPct(ratio, 1) + ")<br/>" +
          "Çok ağır: " + fmtInt(p.cok_agir) + " · Ağır: " + fmtInt(p.agir) + "<br/>" +
          "Orta: " + fmtInt(p.orta) + " · Hafif: " + fmtInt(p.hafif) + "<br/>" +
          "Can kaybı tahmini: " + fmtInt(p.can_kaybi) + " · Geçici barınma: " + fmtInt(p.gecici_barinma)
        );
      }
    }).addTo(groups.mahalle);
  }

  function renderYol() {
    groups.yol.clearLayers();
    var yol = getYol();
    var statusEl = document.getElementById("yolStatus");
    if (!yol) {
      statusEl.textContent = "(yükleniyor...)";
      return;
    }
    var field = state.scen === "m76" ? "p_kapali_m76" : "p_kapali";
    L.geoJSON(yol, {
      renderer: canvasRenderer,
      style: function (feat) {
        var p = Number((feat.properties || {})[field]) || 0;
        return {
          color: roadColor(p),
          weight: p >= 0.15 ? 3.2 : (p >= 0.05 ? 2.4 : 1.7),
          opacity: p >= 0.05 ? 0.9 : 0.65
        };
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        layer.bindPopup(
          "<b>Yol parçası</b> (" + esc(highwayLabel(p.tur)) + ")<br/>" +
          "Kapanma olasılığı (55 senaryo): <b>" + fmtPct(p.p_kapali, 1) + "</b><br/>" +
          "Kapanma olasılığı (yalnız M7,6): <b>" + fmtPct(p.p_kapali_m76, 1) + "</b>"
        );
      }
    }).addTo(groups.yol);
    statusEl.textContent = "(" + fmtInt((yol.features || []).length) + " parça)";
  }

  function renderAday(core) {
    groups.aday.clearLayers();
    if (!core || !core.aday) return;
    L.geoJSON(core.aday, {
      renderer: canvasRenderer,
      pointToLayer: function (_feat, latlng) {
        return L.circleMarker(latlng, {
          renderer: canvasRenderer,
          radius: 3.5,
          color: "#94a3b8",
          weight: 1,
          fillColor: "#64748b",
          fillOpacity: 0.72
        });
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        layer.bindPopup(
          "<b>" + esc(placeLabel(p.ad, p.tur || "aday")) + "</b><br/>" +
          "Tür: " + esc(turLabel(p.tur)) + " · Alan: " + fmtInt(p.alan_m2) + " m² (güvenli: " + fmtInt(p.guvenli_m2) + " m²)<br/>" +
          "Eğim: " + fmtDec(p.egim_derece, 1) + "° · Deniz erişimi: " + (p.deniz_erisim ? "Evet" : "Hayır") + "<br/>" +
          "Dayanıklılık: <b>" + fmtPct(p.dayaniklilik, 1) + "</b> · Kapsanan talep: " + fmtPct(p.kapsanan_talep_orani, 1) + "<br/>" +
          "Yola erişim: " + (p.yola_erisim ? "Var" : "Yok")
        );
      }
    }).addTo(groups.aday);
  }

  function renderBina() {
    groups.bina.clearLayers();
    var bina = getBina();
    if (!bina) return;
    var field = state.scen === "m76" ? "p_yikilma_m76" : "p_yikilma_ort";
    L.geoJSON(bina, {
      renderer: canvasRenderer,
      style: function (feat) {
        var p = Number((feat.properties || {})[field]) || 0;
        return {
          color: buildingColor(p),
          weight: 0.6,
          fillColor: buildingColor(p),
          fillOpacity: 0.55
        };
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        layer.bindPopup(
          "<b>Bina (OSM " + esc(p.osm_id) + ")</b><br/>" +
          "Kat: " + esc(p.kat) + " (" + esc(katKaynakLabel(p.kat_kaynak)) + ") · Yükseklik tahmin: " + fmtDec(p.yukseklik_m, 1) + " m<br/>" +
          "Yıkılma olasılığı (55 senaryo): <b>" + fmtPct(p.p_yikilma_ort, 2) + "</b><br/>" +
          "Yıkılma olasılığı (yalnız M7,6): <b>" + fmtPct(p.p_yikilma_m76, 2) + "</b>"
        );
      }
    }).addTo(groups.bina);
  }

  function drawSahaEnerjiSites(sites) {
    groups.sahaEnerji.clearLayers();
    if (!Array.isArray(sites) || !sites.length) return;
    sites.forEach(function (s, idx) {
      var rank = s.sira != null ? Number(s.sira) : (idx + 1);
      var isTop10 = rank <= 10;
      var m = L.circleMarker([s.lat, s.lon], {
        renderer: canvasRenderer,
        radius: isTop10 ? 6.5 : 3.8,
        color: isTop10 ? "#991b1b" : "#f59e0b",
        weight: isTop10 ? 2 : 1,
        fillColor: isTop10 ? "#dc2626" : "#fbbf24",
        fillOpacity: isTop10 ? 0.9 : 0.65
      });
      m.bindPopup(
        "<b>SENTETİK Saha Öncelik #" + esc(rank) + "</b> (" + esc(s.saha_id || ("S" + rank)) + ")<br/>" +
        "<span style='color:#fbbf24;'><b>SENTETİK:</b> Gerçek operatör sahası değil, nüfusa göre üretildi.</span><br/>" +
        "Tahmini nüfus: <b>" + fmtInt(s.nufus) + "</b> kişi<br/>" +
        (s.fiziksel_saglam_pay != null ? "Fiziksel sağlam olasılık: <b>" + fmtPct(s.fiziksel_saglam_pay, 1) + "</b><br/>" : "") +
        (s.yakit_erisim_pay != null ? "Yakıt aracı erişimi: <b>" + fmtPct(s.yakit_erisim_pay, 1) + "</b><br/>" : "") +
        (s.kazanc_esdeger_kisi_72s != null ? "72s jeneratör kazancı: <b>+" + fmtInt(s.kazanc_esdeger_kisi_72s) + "</b> eşd. kişi (Hazus ankrajsız TM)" : "")
      );
      m.addTo(groups.sahaEnerji);
    });
  }

  function ensureSahaEnerjiLoadedAndRender() {
    var slug = state.district;
    var note = document.getElementById("sahaEnerjiNote");
    var core = getCore();
    if (core && core.saha_enerji) {
      renderSahaEnerji(core);
      if (document.getElementById("chkSahaEnerji").checked) map.addLayer(groups.sahaEnerji);
      return Promise.resolve(core.saha_enerji);
    }
    if (state.sahaEnerjiCache[slug]) {
      drawSahaEnerjiSites(state.sahaEnerjiCache[slug]);
      if (document.getElementById("chkSahaEnerji").checked) map.addLayer(groups.sahaEnerji);
      if (note) note.textContent = "(" + fmtInt(state.sahaEnerjiCache[slug].length) + " saha · ilk 10 kırmızı)";
      return Promise.resolve(state.sahaEnerjiCache[slug]);
    }
    if (note) note.textContent = "(yükleniyor...)";
    return loadScriptOnce("data/istanbul/" + slug + "/motor_ip27.js")
      .then(function () {
        if (state.district !== slug) return null;
        var motor = (window.__IST_MOTOR_IP27 || {})[slug];
        if (!motor) {
          if (note) note.textContent = "(veri bulunamadı)";
          return null;
        }
        var ranked = [];
        if (window.IP27Engine && typeof window.IP27Engine.evaluateOperatorSites === "function") {
          var sampleCsv = window.IP27Engine.buildSampleOperatorCsv(motor);
          var parsed = window.IP27Engine.parseOperatorCsv(sampleCsv);
          var ev = window.IP27Engine.evaluateOperatorSites(motor, parsed.sites, {
            electricMode: "elektrik_pga_essm_ankrajsiz_tm",
            nGen: 10
          });
          ranked = ev.allSitesRanked || [];
        } else if (motor.saha && Array.isArray(motor.saha.lat)) {
          for (var i = 0; i < motor.saha.lat.length; i++) {
            ranked.push({
              saha_id: "SENTETIK_" + String(i + 1),
              lat: Number(motor.saha.lat[i]),
              lon: Number(motor.saha.lon[i]),
              nufus: Math.round(Number((motor.saha.nufus || [])[i]) || 0)
            });
          }
          ranked.sort(function (a, b) { return b.nufus - a.nufus; });
          ranked.forEach(function (x, k) { x.sira = k + 1; });
        }
        state.sahaEnerjiCache[slug] = ranked;
        drawSahaEnerjiSites(ranked);
        if (document.getElementById("chkSahaEnerji").checked) {
          map.addLayer(groups.sahaEnerji);
        }
        if (note) note.textContent = "(" + fmtInt(ranked.length) + " saha · ilk 10 kırmızı)";
        return ranked;
      })
      .catch(function () {
        if (note) note.textContent = "(yükleme hatası)";
        return null;
      });
  }

  function renderSahaEnerji(core) {
    groups.sahaEnerji.clearLayers();
    var chk = document.getElementById("chkSahaEnerji");
    var row = document.getElementById("rowSahaEnerji");
    var note = document.getElementById("sahaEnerjiNote");

    chk.disabled = false;
    row.classList.remove("disabled");

    if (!core || !core.saha_enerji) {
      var cached = state.sahaEnerjiCache[state.district];
      if (cached) {
        drawSahaEnerjiSites(cached);
        note.textContent = "(" + fmtInt(cached.length) + " saha · ilk 10 kırmızı)";
      } else {
        note.textContent = "(açınca yüklenir · ilk 10 kırmızı)";
      }
      return;
    }

    note.textContent = "(SENTETİK: gerçek operatör sahaları değil)";
    L.geoJSON(core.saha_enerji, {
      renderer: canvasRenderer,
      pointToLayer: function (feat, latlng) {
        var p = feat.properties || {};
        var rank = Number(p.oncelik_sira) || 999;
        var isTop10 = rank <= 10;
        return L.circleMarker(latlng, {
          renderer: canvasRenderer,
          radius: isTop10 ? 6 : 4,
          color: isTop10 ? "#991b1b" : "#f59e0b",
          weight: 1.5,
          fillColor: isTop10 ? "#dc2626" : "#fbbf24",
          fillOpacity: 0.85
        });
      },
      onEachFeature: function (feat, layer) {
        var p = feat.properties || {};
        layer.bindPopup(
          "<b>SENTETİK Saha #" + esc(p.oncelik_sira) + "</b><br/>" +
          "Gerçek operatör sahası değil, nüfusa göre üretildi.<br/>" +
          "Nüfus: " + fmtInt(p.nufus) + "<br/>" +
          "Fiziksel sağlam olasılık: " + fmtPct(p.fiziksel_saglam_olasilik, 1) + "<br/>" +
          "Yakıt aracı ulaşır olasılık: " + fmtPct(p.yakit_araci_ulasir_olasilik, 1) + "<br/>" +
          "72s eşdeğer kazanç: " + fmtInt(p.kazanc_esdeger_kisi_72s) + " kişi"
        );
      }
    }).addTo(groups.sahaEnerji);
  }

  function decodeTierMask(mask) {
    var names = [];
    if (mask & 1) names.push("Olası");
    if (mask & 2) names.push("Kötü");
    if (mask & 4) names.push("Çok Kötü");
    if (mask & 8) names.push("En Kötü");
    return names;
  }

  function ensureSeviye1Loaded() {
    if (window.__IST_SEVIYE1) return Promise.resolve(window.__IST_SEVIYE1);
    return loadScriptOnce("data/istanbul/seviye1_paket.js")
      .then(function () {
        if (typeof window.__ONPLAN_ON_DATA_READY === "function") {
          window.__ONPLAN_ON_DATA_READY(state.district, "seviye1");
        }
        return window.__IST_SEVIYE1 || null;
      })
      .catch(function () {
        return null;
      });
  }

  function renderG46DepoLayer() {
    groups.g46Depo.clearLayers();
    var statusEl = document.getElementById("g46DepoStatus");
    var reachEl = document.getElementById("g46DepoReachNote");
    var hintEl = document.getElementById("g46DepoTimeHint");
    var pkt = window.__IST_SEVIYE1;
    var g46All = pkt && pkt.G46_harita && pkt.G46_harita.ilceler;
    var dObj = g46All && g46All[state.district];
    if (!dObj) {
      if (statusEl) statusEl.textContent = "(yükleniyor...)";
      return;
    }

    // Okabe-Ito renk körlüğü uyumlu G46 noktaları: [i, osm, ad, tur, lat, lon, saglam, mask]
    (dObj.noktalar || []).forEach(function (pt) {
      var osm = pt[1], ad = pt[2], tur = pt[3], lat = pt[4], lon = pt[5], sag = pt[6], mask = pt[7];
      var tiers = decodeTierMask(mask);
      var cnt = tiers.length;
      var fill = "#CC79A7";
      var roleLbl = "Koşullu (ağır kademe)";
      if (cnt === 4) {
        fill = "#009E73";
        roleLbl = "Çekirdek (4/4 kademe)";
      } else if (cnt === 3) {
        fill = "#56B4E9";
        roleLbl = "Sık seçilen (3/4 kademe)";
      } else if (mask === 1) {
        fill = "#0072B2";
        roleLbl = "Yalnız Olası kademe";
      } else if (cnt === 0 && sag) {
        fill = "#22c55e";
        roleLbl = "Sağlam plan uzlaşma noktası";
      }
      var marker = L.circleMarker([lat, lon], {
        renderer: canvasRenderer,
        radius: sag ? 8 : 5.5,
        color: sag ? "#fde047" : "#0f172a",
        weight: sag ? 2.6 : 1.2,
        fillColor: fill,
        fillOpacity: sag ? 0.92 : 0.78
      });
      marker.bindPopup(
        "<b>" + (sag ? "★ G46 Sağlam Plan Noktası" : "G46 Koşullu Aday") + "</b><br/>" +
        esc(placeLabel(ad, tur)) + " (" + esc(turLabel(tur)) + ")<br/>" +
        "OSM ID: <code>" + esc(osm != null ? osm : "—") + "</code><br/>" +
        "Sınıf: <b>" + esc(roleLbl) + "</b><br/>" +
        "Seçildiği kademeler: <b>" + esc(tiers.length ? tiers.join(", ") : "Yalnız sağlam plan") + "</b><br/>" +
        "<small>Ayar: e0275_k8000 (hazus_k3500'te fark ≤ 2 p) · SENTETİK</small>"
      );
      marker.addTo(groups.g46Depo);
    });

    // G46b 1..state.depoN depo işaretçileri
    var nDepo = Math.max(1, Math.min(3, Number(state.depoN) || 3));
    var deps = (dObj.depolar || []).slice(0, nDepo);
    var g35v = (dObj.g35_varis || {})[String(nDepo)] || null;
    deps.forEach(function (dp) {
      var er = dp.erisim || [];
      var icon = L.divIcon({
        className: "cow-num-icon",
        html: '<div class="depo-badge">D' + esc(dp.n) + "</div>",
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      var m = L.marker([dp.lat, dp.lon], { icon: icon });
      m.bindPopup(
        "<b>Ön Konuşlu COW Deposu D" + esc(dp.n) + " (G46b)</b><br/>" +
        esc(placeLabel(dp.ad, dp.tur)) + " (" + esc(turLabel(dp.tur)) + ")<br/>" +
        "OSM ID: <code>" + esc(dp.osm != null ? dp.osm : "—") + "</code><br/>" +
        "Kademeli erişim (" + esc(dp.n) + " depo): Olası <b>" + fmtPct(er[0], 1) +
        "</b> · En Kötü <b>" + fmtPct(er[3], 1) + "</b><br/>" +
        "Sağlam ağ ort. mesafe: <b>" + fmtInt(dp.ort_m) + " m</b><br/>" +
        (g35v ? "G35 tahmini varış (≤20 km): medyan <b>" + fmtDec(g35v[0], 2) + " sa</b> (p90: " + fmtDec(g35v[1], 2) + " sa)<br/>" : "") +
        "<small>Depo ve süreler VARSAYIM · sahalar SENTETİK</small>"
      );
      m.addTo(groups.g46Depo);
    });

    var activeDep = deps[deps.length - 1];
    if (statusEl) {
      statusEl.textContent = "(" + fmtInt((dObj.noktalar || []).length) + " nokta · " + nDepo + " depo)";
    }
    if (reachEl && activeDep && activeDep.erisim) {
      reachEl.textContent = "En kötü erişim: " + fmtPct(activeDep.erisim[3], 1);
    }
    if (hintEl && activeDep) {
      hintEl.textContent =
        "G46b " + nDepo + " depo ort. " + fmtInt(activeDep.ort_m) + " m" +
        (g35v ? " · G35 varış medyan " + fmtDec(g35v[0], 2) + " sa (p90: " + fmtDec(g35v[1], 2) + " sa) [VARSAYIM]" : "");
    }
  }

  function ensureG46DepoLoadedAndRender() {
    var statusEl = document.getElementById("g46DepoStatus");
    if (window.__IST_SEVIYE1) {
      renderG46DepoLayer();
      if (document.getElementById("chkG46Depo").checked) map.addLayer(groups.g46Depo);
      return Promise.resolve(window.__IST_SEVIYE1);
    }
    if (statusEl) statusEl.textContent = "(yükleniyor...)";
    return ensureSeviye1Loaded().then(function (pkt) {
      if (!pkt) {
        if (statusEl) statusEl.textContent = "(yükleme hatası)";
        return null;
      }
      renderG46DepoLayer();
      if (document.getElementById("chkG46Depo").checked) map.addLayer(groups.g46Depo);
      return pkt;
    });
  }

  function setDepoN(n) {
    state.depoN = Math.max(1, Math.min(3, Number(n) || 3));
    document.querySelectorAll("[data-depo-n]").forEach(function (btn) {
      if (Number(btn.getAttribute("data-depo-n")) === state.depoN) btn.classList.add("active");
      else btn.classList.remove("active");
    });
    if (document.getElementById("chkG46Depo").checked) {
      ensureG46DepoLoadedAndRender();
    }
  }

  function findAdayByOsmId(core, osmId) {
    if (!core || !core.aday) return null;
    var feats = core.aday.features || [];
    for (var i = 0; i < feats.length; i++) {
      if ((feats[i].properties || {}).osm_id === osmId) return feats[i].properties;
    }
    return null;
  }

  function findPlanKapsamaByOsmId(core, osmId) {
    if (!core || !core.plan) return null;
    var feats = core.plan.features || [];
    for (var i = 0; i < feats.length; i++) {
      if ((feats[i].properties || {}).osm_id === osmId) return feats[i];
    }
    return null;
  }

  function findRotaByOsmId(core, osmId) {
    if (!core || !core.rota) return null;
    var feats = core.rota.features || [];
    for (var i = 0; i < feats.length; i++) {
      if ((feats[i].properties || {}).osm_id === osmId) return feats[i];
    }
    return null;
  }

  function findYedeklerByPlanSira(core, planSira) {
    if (!core || !core.yedek || planSira == null) return [];
    return (core.yedek.features || []).filter(function (f) {
      return (f.properties || {}).plan_sira === planSira;
    });
  }

  function highlightRouteAndBackups(core, osmId, pointLatLng) {
    groups.rotaHighlight.clearLayers();
    if (!core || osmId == null) return { rota: null, yedekler: [] };

    // ÖNEMLİ: rota.geojson eşlemesi yalnızca osm_id üzerinden yapılır (sira plan.geojson'a aittir).
    var rotaFeat = findRotaByOsmId(core, osmId);
    var planFeat = findPlanKapsamaByOsmId(core, osmId);
    var yedekler = planFeat ? findYedeklerByPlanSira(core, (planFeat.properties || {}).sira) : [];

    if (rotaFeat) {
      var rp = rotaFeat.properties || {};
      L.geoJSON(rotaFeat, {
        style: {
          color: "#38bdf8",
          weight: 5,
          opacity: 0.95
        }
      }).bindTooltip(
        "Rota açık oranı: " + fmtPct(rp.rota_acik_oran, 1) +
        " · Uzunluk: " + fmtInt(rp.uzunluk_m) + " m" +
        " · Ort. p_kapalı: " + fmtPct(rp.ort_p_kapali, 2),
        { sticky: true }
      ).addTo(groups.rotaHighlight);
    }

    if (yedekler.length > 0 && pointLatLng) {
      yedekler.forEach(function (yf) {
        var yp = yf.properties || {};
        var c = (yf.geometry || {}).coordinates;
        if (!c || c.length < 2) return;
        var yLatLng = L.latLng(c[1], c[0]);
        L.polyline([pointLatLng, yLatLng], {
          color: "#fde047",
          weight: 2.2,
          dashArray: "6 5",
          opacity: 0.92
        }).addTo(groups.rotaHighlight);

        var icon = L.divIcon({
          className: "cow-num-icon",
          html: '<div class="yedek-badge">Y' + esc(yp.yedek_sira) + "</div>",
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        });
        L.marker(yLatLng, { icon: icon })
          .bindTooltip(
            "Yedek #" + esc(yp.yedek_sira) + ": " + esc(placeLabel(yp.ad, yp.tur)) +
            " · Mesafe: " + fmtInt(yp.mesafe_m) + " m" +
            " · Dayanıklılık: " + fmtPct(yp.dayaniklilik, 1) +
            " · Jaccard: " + fmtDec(yp.jaccard, 2),
            { direction: "top" }
          )
          .bindPopup(
            "<b>Yedek Alan #" + esc(yp.yedek_sira) + "</b> (Plan #" + esc(yp.plan_sira) + ")<br/>" +
            "Ad: " + esc(yp.ad || "İsimsiz") + " (" + esc(turLabel(yp.tur)) + ")<br/>" +
            "Mesafe: " + fmtInt(yp.mesafe_m) + " m<br/>" +
            "Dayanıklılık: <b>" + fmtPct(yp.dayaniklilik, 1) + "</b><br/>" +
            "Jaccard benzerliği: " + fmtDec(yp.jaccard, 3) + "<br/>" +
            "Plan erişilemezken ulaşılır: " + (yp.plan_erisilemezken_ulasilir == null ? "—" : fmtPct(yp.plan_erisilemezken_ulasilir, 1))
          )
          .addTo(groups.rotaHighlight);
      });
    }

    return { rota: rotaFeat, planFeat: planFeat, yedekler: yedekler };
  }

  function selectPlanPoint(kind, feat, latlng) {
    var core = getCore();
    if (!core || !feat) return;
    var p = feat.properties || {};
    state.selected = { kind: kind, osm_id: p.osm_id, sira: p.sira };

    var res = highlightRouteAndBackups(core, p.osm_id, latlng);
    renderPlanMarkers(core);
    renderInspector(core, kind, feat, res);
    renderQuickPlanStrip(core);
  }

  function renderPlanMarkers(core) {
    groups.planSebeke.clearLayers();
    groups.planKapsama.clearLayers();
    if (!core) return;

    var sebekeFeats = (core.plan_sebeke && core.plan_sebeke.features) || [];
    sebekeFeats.forEach(function (feat) {
      var p = feat.properties || {};
      if (Number(p.sira) > state.cowN) return;
      var coords = (feat.geometry || {}).coordinates;
      if (!coords) return;
      var ll = L.latLng(coords[1], coords[0]);
      var isSel = state.selected && state.selected.kind === "plan_sebeke" && state.selected.osm_id === p.osm_id;
      var icon = L.divIcon({
        className: "cow-num-icon",
        html: '<div class="cow-badge sebeke' + (isSel ? " selected" : "") + '">' + esc(p.sira) + "</div>",
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      var m = L.marker(ll, { icon: icon });
      var isCem = /cemetery|grave_yard/i.test(String(p.tur || "")) || /mezarl/i.test(String(p.ad || ""));
      m.bindPopup(
        "<b>Ana Plan #" + esc(p.sira) + "</b><br/>" +
        esc(placeLabel(p.ad, p.tur)) + "<br/>" +
        "Arazi türü: " + esc(turLabel(p.tur)) + "<br/>" +
        (isCem ? "<span style='color:#fbbf24;'><b>⚠️ Saha izni uyarısı:</b> OSM mezarlık alanı (Canlı Motorda hariç tutulabilir)</span><br/>" : "") +
        "Dayanıklılık: <b>" + fmtPct(p.dayaniklilik, 1) + "</b><br/>" +
        "Ort. karşılanan kişi: <b>" + fmtInt(p.ortalama_karsilanan_kisi) + "</b> (VARSAYIM: 8.000 tavan)"
      );
      m.on("click", function () {
        selectPlanPoint("plan_sebeke", feat, ll);
      });
      m.addTo(groups.planSebeke);
    });

    var planFeats = (core.plan && core.plan.features) || [];
    planFeats.forEach(function (feat) {
      var p = feat.properties || {};
      if (Number(p.sira) > state.cowN) return;
      var coords = (feat.geometry || {}).coordinates;
      if (!coords) return;
      var ll = L.latLng(coords[1], coords[0]);
      var isSel = state.selected && state.selected.kind === "plan" && state.selected.osm_id === p.osm_id;
      var icon = L.divIcon({
        className: "cow-num-icon",
        html: '<div class="cow-badge kapsama' + (isSel ? " selected" : "") + '">' + esc(p.sira) + "</div>",
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      var m = L.marker(ll, { icon: icon });
      m.bindPopup(
        "<b>İkincil Plan #" + esc(p.sira) + " (<code>plan</code> / ip07)</b><br/>" +
        esc(placeLabel(p.ad, p.tur)) + "<br/>" +
        "Tür: " + esc(turLabel(p.tur)) + " · Seçenek: <b>" + esc(p.secenek || "—") + "</b><br/>" +
        "Dayanıklılık: <b>" + fmtPct(p.dayaniklilik, 1) + "</b> · Kapsanan talep: " + fmtPct(p.kapsanan_talep_orani, 1)
      );
      m.on("click", function () {
        selectPlanPoint("plan", feat, ll);
      });
      m.addTo(groups.planKapsama);
    });
  }

  // ---- Sağ panel kartları ----
  function renderQuickPlanStrip(core) {
    var wrap = document.getElementById("quickPlanStrip");
    if (!core || !core.plan_sebeke) {
      wrap.innerHTML = "";
      return;
    }
    var feats = (core.plan_sebeke.features || []).slice().sort(function (a, b) {
      return (a.properties.sira || 0) - (b.properties.sira || 0);
    });
    wrap.innerHTML = feats.map(function (f) {
      var p = f.properties || {};
      var active = state.selected && state.selected.kind === "plan_sebeke" && state.selected.osm_id === p.osm_id;
      var over = Number(p.sira) > state.cowN;
      return '<button type="button" class="q-btn' + (active ? " active" : "") + (over ? " muted-btn" : "") +
        '" data-q-sira="' + esc(p.sira) + '" title="' + esc(placeLabel(p.ad, p.tur)) + '">#' + esc(p.sira) + "</button>";
    }).join("");

    wrap.querySelectorAll("[data-q-sira]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sira = Number(btn.getAttribute("data-q-sira"));
        if (sira > state.cowN) {
          setCowN(sira);
        }
        var feat = feats.find(function (f) { return Number(f.properties.sira) === sira; });
        if (feat) {
          var c = feat.geometry.coordinates;
          var ll = L.latLng(c[1], c[0]);
          map.panTo(ll);
          selectPlanPoint("plan_sebeke", feat, ll);
        }
      });
    });
  }

  function renderInspector(core, kind, feat, routeRes) {
    var el = document.getElementById("inspectorBody");
    if (!feat) {
      el.className = "inspector-empty";
      el.innerHTML =
        "Haritadan bir COW plan noktasına tıklayın (veya aşağıdaki #1–#10 düğmelerinden seçin). İkincil plandaki (<code>plan.geojson</code>) noktalarla eşleşen <code>osm_id</code> için güvenli rota ve 2 yedek alan haritada vurgulanır.";
      return;
    }

    el.className = "";
    var p = feat.properties || {};
    var adayProps = findAdayByOsmId(core, p.osm_id);
    var name = placeLabel(p.ad, p.tur);
    var isSebeke = kind === "plan_sebeke";

    var cells = [
      { k: isSebeke ? "Ana Plan Sıra" : "İkincil Plan Sıra", v: "#" + esc(p.sira) + " · " + esc(name) },
      { k: "Tür / OSM ID", v: esc(turLabel(p.tur)) + " · " + esc(p.osm_id) },
      { k: "Dayanıklılık (erişim)", v: fmtPct(p.dayaniklilik, 1) }
    ];

    if (isSebeke) {
      cells.push({ k: "Ort. karşılanan kişi", v: fmtInt(p.ortalama_karsilanan_kisi) + " (VARSAYIM 8.000 tavan)" });
    } else {
      cells.push({ k: "Kapsanan talep / Seçenek", v: fmtPct(p.kapsanan_talep_orani, 1) + " · " + esc(p.secenek || "—") });
    }

    if (adayProps) {
      cells.push({ k: "Alan (güvenli)", v: fmtInt(adayProps.alan_m2) + " m² (" + fmtInt(adayProps.guvenli_m2) + " m²)" });
      cells.push({ k: "Eğim / Deniz erişimi", v: fmtDec(adayProps.egim_derece, 1) + "° · " + (adayProps.deniz_erisim ? "Var" : "Yok") });
    }

    var html = '<div class="inspector-grid">' +
      cells.map(function (c) {
        return '<div class="ins-item"><div class="k">' + c.k + '</div><div class="v">' + c.v + "</div></div>";
      }).join("") +
      "</div>";

    var isCemeteryPt = /cemetery|grave_yard/i.test(String(p.tur || "")) || /mezarl/i.test(String(p.ad || ""));
    if (isCemeteryPt) {
      html += '<div class="card-note" style="margin-top:6px;border-left:3px solid #f59e0b;padding-left:8px;">' +
        "<b>⚠️ Saha Uygunluk Uyarısı (Mezarlık):</b> Bu nokta OSM açık alan filtresinden gelmiştir; araç girişi ve konuşlanma izni saha denetimi gerektirir. <b>Canlı Plan Motoru</b> kartındaki <i>mezarlıkları hariç tut</i> kutusuyla bu tür alanlar plan dışında bırakılabilir." +
        "</div>";
    }

    if (routeRes && routeRes.rota) {
      var rp = routeRes.rota.properties || {};
      html += '<div class="card-note" style="margin-top:6px;">' +
        "<b>Eşleşen Ön-Hesaplı Güzergâh:</b> Açık kalma oranı <b>" + fmtPct(rp.rota_acik_oran, 1) +
        "</b>, uzunluk " + fmtInt(rp.uzunluk_m) + " m, ort. kapanma " + fmtPct(rp.ort_p_kapali, 2) + ".";
      if (routeRes.yedekler && routeRes.yedekler.length) {
        html += "<br/><b>Alternatif konumlar (2 adet):</b> " + routeRes.yedekler.map(function (yf) {
          var yp = yf.properties || {};
          return "#" + esc(yp.yedek_sira) + " " + esc(yp.ad || turLabel(yp.tur) || "İsimsiz") +
            " (" + fmtInt(yp.mesafe_m) + " m, day. " + fmtPct(yp.dayaniklilik, 1) + ")";
        }).join(" · ");
      }
      html += "</div>";
    } else {
      html += '<div class="card-note" style="margin-top:6px;">' +
        "<b>Güzergâh Notu:</b> Bu ana plan noktası için ön-hesaplı ayrı yol güzergâhı bulunmamaktadır (erişim olasılığı 1.100 Monte Carlo yol grafı gerçekleşmesinden hesaplanmıştır; ön-hesaplı güzergâh ve 2 alternatif konum katmanı İkincil Plan noktaları için üretilmiştir)." +
        "</div>";
    }

    el.innerHTML = html;
  }

  function formatEnergyCondition(key, hazusSrc) {
    if (key === "enerji0.0_r1000" || key === "enerji0.0_r600") {
      return "elektrik kaybı = %0 (yalnız çatı yıkımı)";
    }
    if (key === "enerji0.1_r1000") return "elektrik kaybı = %10 [VARSAYIM]";
    if (key === "enerji0.275_r1000" || key === "enerji0.275_r600") {
      return "elektrik kaybı = %27,5 (6 Şubat gözlemi [VARSAYIM])";
    }
    if (key === "enerji0.5_r1000") return "elektrik kaybı = %50 [VARSAYIM]";
    if (key === "enerji0.75_r1000") return "elektrik kaybı = %75 [VARSAYIM]";
    if (key === "enerjihazus_essm_ankrajli_r1000") {
      var ha = (((hazusSrc || {}).p_enerji_hazus_essm_ankrajli_nufus_agirlikli || {}).ortalama);
      return "Hazus ankrajlı TM (ilçe ort. elektrik kaybı: " + fmtPct(ha, 1) + ")";
    }
    if (key === "enerjihazus_r1000") {
      var hu = (((hazusSrc || {}).p_enerji_hazus_nufus_agirlikli || {}).ortalama);
      return "Hazus ankrajsız TM (ilçe ort. elektrik kaybı: " + fmtPct(hu, 1) + ")";
    }
    return "elektrik kaybı = " + String(key);
  }

  function renderIp14Card(core) {
    var kpiEl = document.getElementById("ip14Kpis");
    var tblEl = document.getElementById("ip14TableWrap");
    var condEl = document.getElementById("ip14ConditionBadge");
    var fourEl = document.getElementById("ip14FourDistrictWrap");
    var noteEl = document.getElementById("ip14EnergyNote");
    var srcEl = document.getElementById("srcIp14");

    var hazusSonuc = (core && core.ip14_enerji_hazus && core.ip14_enerji_hazus.sonuc) || {};
    var isR600 = state.ip14Mode && state.ip14Mode.indexOf("_r600") !== -1;
    var activeKey = isR600 ? state.ip14Mode : (state.ip14Energy || state.ip14Mode || "enerji0.275_r1000");

    if (!core || (!core.ip14_ozet && !core.ip14_enerji_hazus)) {
      kpiEl.innerHTML = "";
      tblEl.innerHTML = '<div class="card-note">ip14_ozet.json verisi bulunamadı.</div>';
      if (condEl) condEl.innerHTML = "";
      if (fourEl) fourEl.innerHTML = "";
      if (noteEl) noteEl.innerHTML = "";
      return;
    }

    var block = hazusSonuc[activeKey] || ((core.ip14_ozet || {}).sonuc || {})[activeKey];
    if (!block) {
      kpiEl.innerHTML = "";
      tblEl.innerHTML = '<div class="card-note">Seçili kip bu ilçe özetinde yok.</div>';
      if (condEl) condEl.innerHTML = "";
      return;
    }

    var condText = formatEnergyCondition(activeKey, hazusSonuc);
    var radiusLabel = isR600 ? "600 m" : "1 km";
    if (srcEl) {
      srcEl.textContent = hazusSonuc[activeKey] ? "Hazus Enerji Taraması" : "Sabit Kesinti Taraması";
    }
    if (condEl) {
      condEl.innerHTML =
        "<b>Aktif koşul:</b> " + esc(condText) + " · yarıçap <b>" + radiusLabel +
        "</b> · <b>N = " + state.cowN + " COW</b> · tavan 8.000 kişi [VARSAYIM]";
    }

    kpiEl.innerHTML =
      '<div class="kpi-box"><div class="lbl">Kayıp nüfus (medyan · ' + (isR600 ? "600m" : "1km") + ')</div><div class="val tabular-nums">' +
      fmtInt(block.kayip_nufus_medyan) + '</div><div class="sub">' + esc(condText) + "</div></div>" +
      '<div class="kpi-box"><div class="lbl">Kayıp nüfus (p90)</div><div class="val tabular-nums">' +
      fmtInt(block.kayip_nufus_p90) + '</div><div class="sub">kötü %10 eşiği (55 senaryo)</div></div>';

    var dis = block.dis_ornek_karsilanan_kayip_payi || {};
    var rowsHtml = ["3", "5", "10"].map(function (nStr) {
      var r = dis[nStr] || {};
      var sb = r.sebeke_kaybi_bilen || {};
      var no = r.nufus_odakli_ip13 || {};
      var sf = r.saf || {};
      var isAct = Number(nStr) === state.cowN;
      return '<tr class="' + (isAct ? "row-active" : "") + '">' +
        "<td>" + nStr + " COW</td>" +
        '<td class="num best">' + fmtPct(sb.ortalama, 1) + " / " + fmtPct(sb.kotu_p10, 1) + "</td>" +
        '<td class="num">' + fmtPct(no.ortalama, 1) + " / " + fmtPct(no.kotu_p10, 1) + "</td>" +
        '<td class="num">' + fmtPct(sf.ortalama, 1) + " / " + fmtPct(sf.kotu_p10, 1) + "</td>" +
        "</tr>";
    }).join("");

    tblEl.innerHTML =
      '<table class="data-table">' +
      "<thead><tr><th>N (" + radiusLabel + ")</th><th class='num'>Şebeke Kaybı Bilen (ort / p10)</th><th class='num'>Nüfus Odaklı (ort / p10)</th><th class='num'>Saf (ort / p10)</th></tr></thead>" +
      "<tbody>" + rowsHtml + "</tbody></table>";

    // G21: 4 ilçe karşılaştırma tablosu (yalnız manifest enerji_taramasi_4ilce JSON'undan)
    var sweepAll = (window.__IST_MANIFEST || {}).enerji_taramasi_4ilce || {};
    var sweepKey = isR600 ? activeKey.replace("_r600", "_r1000") : activeKey;
    var labels = { bakirkoy: "Bakırköy", fatih: "Fatih", zeytinburnu: "Zeytinburnu", avcilar: "Avcılar" };
    if (fourEl && Object.keys(sweepAll).length) {
      var diffs = [];
      var dRows = DISTRICTS.map(function (slug) {
        var dSonuc = (sweepAll[slug] && sweepAll[slug].sonuc) || {};
        var dBlk = dSonuc[sweepKey] || {};
        var d10 = ((dBlk.dis_ornek_karsilanan_kayip_payi || {})["10"]) || {};
        var sbO = (d10.sebeke_kaybi_bilen || {}).ortalama;
        var noO = (d10.nufus_odakli_ip13 || {}).ortalama;
        var diffPts = (sbO != null && noO != null) ? (sbO - noO) * 100 : null;
        if (diffPts != null && isFinite(diffPts)) diffs.push(diffPts);

        var eValTxt = "—";
        if (sweepKey === "enerjihazus_r1000") {
          eValTxt = fmtPct(((dSonuc.p_enerji_hazus_nufus_agirlikli || {}).ortalama), 1);
        } else if (sweepKey === "enerjihazus_essm_ankrajli_r1000") {
          eValTxt = fmtPct(((dSonuc.p_enerji_hazus_essm_ankrajli_nufus_agirlikli || {}).ortalama), 1);
        } else {
          var m = sweepKey.match(/^enerji([0-9.]+)_r1000$/);
          eValTxt = m ? fmtPct(Number(m[1]), 1) : "—";
        }
        var activeCls = slug === state.district ? " class=\"row-active\"" : "";
        return (
          "<tr" + activeCls + ">" +
            "<td>" + esc(labels[slug] || slug) + "</td>" +
            "<td class=\"num\">" + eValTxt + "</td>" +
            "<td class=\"num\">" + fmtInt(dBlk.kayip_nufus_medyan) + "</td>" +
            "<td class=\"num best\">" + fmtPct(sbO, 1) + "</td>" +
            "<td class=\"num\">" + fmtPct(noO, 1) + "</td>" +
            "<td class=\"num\">" + (diffPts != null ? (diffPts >= 0 ? "+" : "") + fmtDec(diffPts, 1) + " p" : "—") + "</td>" +
          "</tr>"
        );
      }).join("");

      fourEl.innerHTML =
        '<table class="data-table">' +
        "<thead><tr><th>İlçe</th><th class='num'>Elek. kaybı</th><th class='num'>Medyan kayıp</th><th class='num'>Şebeke bilen</th><th class='num'>Nüfus odaklı</th><th class='num'>Fark</th></tr></thead>" +
        "<tbody>" + dRows + "</tbody></table>";

      if (noteEl && diffs.length) {
        var minD = Math.min.apply(null, diffs);
        var maxD = Math.max.apply(null, diffs);
        noteEl.innerHTML =
          "Seçili koşulda (<b>" + esc(formatEnergyCondition(sweepKey, hazusSonuc)) +
          "</b>) 4 ilçede şebeke kaybı bilen 10 COW planının farkı: <b>" +
          fmtDec(minD, 1) + " ile " + fmtDec(maxD, 1) + " puan</b>. " +
          "Kesinti yaygınlaşınca (ör. Hazus) fark küçülür; önce sabit enerji katmanı gerekir." +
          (isR600 ? " (Not: üstteki tablo r = 600 m, bu 4-ilçe kıyas tablosu r = 1 km verisidir.)" : "");
      }
    }
  }

  function renderKacCowChart(core) {
    var wrap = document.getElementById("kacCowChart");
    var note = document.getElementById("kacCowNote");
    if (!core || !core.kac_cow || !core.kac_cow.egri || !core.kac_cow.egri.length) {
      wrap.innerHTML = "";
      note.textContent = "Eğri verisi yok.";
      return;
    }

    var rows = core.kac_cow.egri;
    var W = 410, H = 148;
    var padL = 36, padR = 34, padT = 14, padB = 24;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxKisi = Math.max.apply(null, rows.map(function (r) { return r.karsilanan_kisi || 1; }));
    var step = plotW / rows.length;
    var barW = Math.max(12, step - 8);

    var svg = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Kaç COW Yeter grafiği">'];
    // Yatay kılavuzlar
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH * (1 - f);
      svg.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="#1e293b" stroke-width="1"/>');
      svg.push('<text x="' + (W - padR + 4) + '" y="' + (y + 3).toFixed(1) + '" fill="#94a3b8" font-size="8.5">' + Math.round(f * 100) + "%</text>");
    });

    var linePts = [];
    rows.forEach(function (r, idx) {
      var cx = padL + step * idx + step / 2;
      var x = cx - barW / 2;
      var bh = maxKisi > 0 ? (r.karsilanan_kisi / maxKisi) * plotH : 0;
      var y = padT + plotH - bh;
      var isSel = r.cow === state.cowN;
      var isUnder = r.cow <= state.cowN;
      var fill = isSel ? "#fde047" : (isUnder ? "#22d3ee" : "#334155");

      svg.push(
        '<rect class="cow-bar" data-bar-cow="' + r.cow + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) +
        '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, bh).toFixed(1) + '" rx="3" fill="' + fill + '">' +
        "<title>#" + r.cow + " (" + esc(placeLabel(r.ad, r.tur)) + "): " + fmtInt(r.karsilanan_kisi) +
        " kişi · Kümülatif pay: " + fmtPct(r.kumulatif_pay, 1) + "</title></rect>"
      );
      svg.push(
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="' +
        (isSel ? "#fde047" : "#cbd5e1") + '" font-size="9.5" font-weight="' + (isSel ? "800" : "600") + '">' + r.cow + "</text>"
      );

      var ly = padT + plotH * (1 - (r.kumulatif_pay || 0));
      linePts.push(cx.toFixed(1) + "," + ly.toFixed(1));
    });

    svg.push('<polyline fill="none" stroke="#f97316" stroke-width="2" points="' + linePts.join(" ") + '"/>');
    linePts.forEach(function (pt) {
      var xy = pt.split(",");
      svg.push('<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="2.6" fill="#f97316"/>');
    });

    svg.push('<text x="' + (padL - 4) + '" y="' + (padT + 6) + '" text-anchor="end" fill="#94a3b8" font-size="8.5">' + fmtInt(maxKisi) + "</text>");
    svg.push('<text x="' + (padL - 4) + '" y="' + (padT + plotH) + '" text-anchor="end" fill="#94a3b8" font-size="8.5">0</text>');
    svg.push("</svg>");

    wrap.innerHTML = svg.join("");
    wrap.querySelectorAll("[data-bar-cow]").forEach(function (rect) {
      rect.addEventListener("click", function () {
        setCowN(Number(rect.getAttribute("data-bar-cow")));
      });
    });

    var activeRow = rows.find(function (r) { return r.cow === state.cowN; }) || rows[rows.length - 1];
    note.innerHTML =
      "Seçili <b>N = " + state.cowN + "</b>: N'inci COW ort. <b>" + fmtInt(activeRow.karsilanan_kisi) +
      "</b> kişi, kümülatif <b>" + fmtInt(activeRow.kumulatif_kisi) + "</b> kişi (medyan kayıp nüfus " +
      fmtInt(activeRow.kayip_nufus_medyan) + " üzerinden kümülatif oran: <b>" + fmtPct(activeRow.kumulatif_pay, 1) +
      "</b>, r = 1 km, elektrik kaybı = %27,5 [VARSAYIM], kapasite tavanı = 8.000 kişi [VARSAYIM]).";
  }

  function renderIp27Card(core) {
    var body = document.getElementById("ip27Body");
    var srcEl = document.getElementById("srcIp27");
    if (!core || !core.ip27_pga) {
      body.innerHTML = '<div class="card-note">ip27 PGA verisi bulunamadı.</div>';
      return;
    }

    var doc = core.ip27_pga[state.ip27Cap] || core.ip27_pga.kap1000;
    var srcName = state.ip27Cap === "kap3500"
      ? "72 Saat · 3.500 kişi/COW [VARSAYIM]"
      : "72 Saat · 1.000 kişi/COW [VARSAYIM]";
    srcEl.textContent = srcName;

    if (!doc || !doc.sonuc) {
      body.innerHTML = '<div class="card-note">Seçili kapasite özeti yok.</div>';
      return;
    }

    var s = doc.sonuc;
    var ankrajsiz = s.elektrik_pga_essm_ankrajsiz_tm_kesik_pay || {};
    var ankrajli = s.elektrik_pga_essm_ankrajli_tm_kesik_pay || {};
    var pgaBlk = s.elektrik_pga_essm_ankrajsiz_tm || {};
    var jen10 = pgaBlk["10_jenerator"] || {};
    var cow10 = pgaBlk["10_cow"] || {};
    var mix55 = pgaBlk["5_jen_5_cow"] || {};

    body.innerHTML =
      '<div class="kpi-row-3">' +
        '<div class="kpi-box"><div class="lbl">Sentetik saha</div><div class="val tabular-nums">' + fmtInt(s.sentetik_saha) + '</div><div class="sub">SENTETİK (nüfus: ' + fmtInt(s.nufus) + ")</div></div>" +
        '<div class="kpi-box"><div class="lbl">Fiziksel kayıp / Erişim</div><div class="val tabular-nums">' + fmtPct(s.saha_fiziksel_kayip_payi_ort, 1) + '</div><div class="sub">yol erişimi: ' + fmtPct(s.saha_yol_erisimi_ort, 1) + "</div></div>" +
        '<div class="kpi-box"><div class="lbl">Saha medyan PGA</div><div class="val tabular-nums">' + fmtDec(s.saha_pga_medyan_g, 3) + ' g</div><div class="sub">TM grubu: ' + fmtInt(s.tm_grubu_sayisi_ilcede) + "</div></div>" +
      "</div>" +
      '<div class="table-caption" style="margin-top:6px;">Hazus ESSM trafo hasarına göre elektriksiz saha payı</div>' +
      '<table class="data-table">' +
      "<thead><tr><th>TM varsayımı</th><th class='num'>6 sa</th><th class='num'>24 sa</th><th class='num'>48 sa</th><th class='num'>72 sa</th></tr></thead>" +
      "<tbody>" +
      "<tr><td>Ankrajsız TM</td><td class='num'>" + fmtPct(ankrajsiz["6s"], 1) + "</td><td class='num'>" + fmtPct(ankrajsiz["24s"], 1) + "</td><td class='num'>" + fmtPct(ankrajsiz["48s"], 1) + "</td><td class='num emph'>" + fmtPct(ankrajsiz["72s"], 1) + "</td></tr>" +
      "<tr><td>Ankrajlı TM</td><td class='num'>" + fmtPct(ankrajli["6s"], 1) + "</td><td class='num'>" + fmtPct(ankrajli["24s"], 1) + "</td><td class='num'>" + fmtPct(ankrajli["48s"], 1) + "</td><td class='num'>" + fmtPct(ankrajli["72s"], 1) + "</td></tr>" +
      "</tbody></table>" +
      '<div class="table-caption" style="margin-top:6px;">72 saat eşdeğer kişi kazancı (ankrajsız TM, VARSAYIM)</div>' +
      '<table class="data-table">' +
      "<thead><tr><th>Seçenek</th><th class='num'>Hizmet payı</th><th class='num'>72s eşd. kişi</th></tr></thead>" +
      "<tbody>" +
      "<tr><td>10 Jeneratör</td><td class='num'>" + fmtPct(jen10.hizmet_kisi_saat_payi, 1) + "</td><td class='num'>" + fmtInt(jen10.kazanc_esdeger_kisi_72s) + "</td></tr>" +
      "<tr><td>10 COW</td><td class='num'>" + fmtPct(cow10.hizmet_kisi_saat_payi, 1) + "</td><td class='num best'>" + fmtInt(cow10.kazanc_esdeger_kisi_72s) + "</td></tr>" +
      "<tr><td>5 Jen + 5 COW</td><td class='num'>" + fmtPct(mix55.hizmet_kisi_saat_payi, 1) + "</td><td class='num'>" + fmtInt(mix55.kazanc_esdeger_kisi_72s) + "</td></tr>" +
      "</tbody></table>" +
      '<div class="card-note" style="margin-top:5px;">Elektrik 1–3 günde geri döndüğü için COW vs jeneratör tercihi birim maliyet ve 5 yıllık TCO oranına bağlıdır.</div>';
  }

  function renderKarsilastirmaCard(core) {
    var wrap = document.getElementById("karsilastirmaTableWrap");
    if (!core || !core.karsilastirma || !core.karsilastirma.dis_ornek || !core.karsilastirma.dis_ornek.bati_dogu) {
      wrap.innerHTML = '<div class="card-note">karsilastirma.json verisi yok.</div>';
      return;
    }
    var bd = core.karsilastirma.dis_ornek.bati_dogu;
    var rows = ["3", "5", "10"].map(function (nStr) {
      var r = bd[nStr] || {};
      var d = r.dayanikli || {};
      var sk = r.saf_kapsama || {};
      var sa = r.saf_alan || {};
      var isAct = Number(nStr) === state.cowN;
      return '<tr class="' + (isAct ? "row-active" : "") + '">' +
        "<td>" + nStr + " COW</td>" +
        '<td class="num">' + fmtPct(d.ortalama_kapsama, 1) + " / <span class='emph'>" + fmtPct(d.kotu_p10_kapsama, 1) + "</span></td>" +
        '<td class="num">' + fmtPct(sk.ortalama_kapsama, 1) + " / " + fmtPct(sk.kotu_p10_kapsama, 1) + "</td>" +
        '<td class="num">' + fmtPct(sa.ortalama_kapsama, 1) + " / " + fmtPct(sa.kotu_p10_kapsama, 1) + "</td>" +
        "</tr>";
    }).join("");

    wrap.innerHTML =
      '<table class="data-table">' +
      "<thead><tr><th>N</th><th class='num'>Dayanıklı (ort / <u>kötü %10</u>)</th><th class='num'>Saf kapsama (ort / p10)</th><th class='num'>Saf alan (ort / p10)</th></tr></thead>" +
      "<tbody>" + rows + "</tbody></table>";
  }

  function renderDogrulamaCard(core) {
    var body = document.getElementById("dogrulamaBody");
    if (!core || !core.dogrulama) {
      body.innerHTML = '<div class="card-note">Doğrulama hazırlanıyor.</div>';
      return;
    }
    var d = core.dogrulama;
    var y = d.yontemler || {};
    var rows = ["3", "5", "10"].map(function (nStr) {
      var dy = (y.dayanikli || {})[nStr] || {};
      var sk = (y.saf_kapsama || {})[nStr] || {};
      var sa = (y.saf_alan || {})[nStr] || {};
      return "<tr>" +
        "<td>" + nStr + " COW</td>" +
        '<td class="num">' + fmtPct(dy.kapsama, 1) + " / " + fmtPct(dy.hasarli_bina_kapsama, 1) + "</td>" +
        '<td class="num">' + fmtPct(sk.kapsama, 1) + " / " + fmtPct(sk.hasarli_bina_kapsama, 1) + "</td>" +
        '<td class="num">' + fmtPct(sa.kapsama, 1) + " / " + fmtPct(sa.hasarli_bina_kapsama, 1) + "</td>" +
        "</tr>";
    }).join("");

    body.innerHTML =
      '<div class="card-note"><b>' + esc(d.bolge) + "</b> — " + esc(d.yontem) + "</div>" +
      '<div class="kpi-row" style="margin-top:6px;">' +
        '<div class="kpi-box"><div class="lbl">Model yol kapanma</div><div class="val tabular-nums">' + fmtPct(d.model_kapanma_km_payi, 2) + '</div><div class="sub">en yakın M7,8: ' + fmtPct(d.model_kapanma_km_payi_en_yakin_M78, 2) + "</div></div>" +
        '<div class="kpi-box"><div class="lbl">Gözlenen EMSR parça</div><div class="val tabular-nums">' + fmtPct(d.gozlenen_kapanma_km_payi_emsr_parca, 2) + '</div><div class="sub">ulaşılan düğüm: ' + fmtPct(d.gozlenen_ulasilan_dugum_orani, 1) + "</div></div>" +
      "</div>" +
      '<table class="data-table" style="margin-top:6px;">' +
      "<thead><tr><th>N</th><th class='num'>Dayanıklı (kaps. / hasarlı)</th><th class='num'>Saf kapsama</th><th class='num'>Saf alan</th></tr></thead>" +
      "<tbody>" + rows + "</tbody></table>" +
      '<div class="card-note" style="margin-top:6px;">' + esc(d.sonuc_metni) + "</div>";
  }

  function renderSenaryoCard(core) {
    var body = document.getElementById("senaryoBody");
    var badge = document.getElementById("scenBadge");
    if (!core || !core.senaryolar || !core.senaryolar.length) {
      body.innerHTML = '<div class="card-note">senaryolar.json yok.</div>';
      return;
    }

    var all = core.senaryolar;
    var filtered = state.scen === "m76"
      ? all.filter(function (s) { return Number(s.M) === 7.6; })
      : all;

    var mags = filtered.map(function (s) { return Number(s.M); });
    var pgas = filtered.map(function (s) { return Number(s.pga_medyan_ilce_g); });
    var bldgs = filtered.map(function (s) { return Number(s.beklenen_yikilan_bina); }).sort(function (a, b) { return a - b; });
    var medB = bldgs[Math.floor(bldgs.length / 2)] || 0;

    badge.textContent = state.scen === "m76"
      ? filtered.length + " senaryo (yalnız M7,6)"
      : all.length + " senaryo (M" + fmtDec(Math.min.apply(null, mags), 1) + "–" + fmtDec(Math.max.apply(null, mags), 1) + ")";

    body.innerHTML =
      '<div class="kpi-row-3">' +
        '<div class="kpi-box"><div class="lbl">Senaryo sayısı</div><div class="val tabular-nums">' + fmtInt(filtered.length) + '</div><div class="sub">M ' + fmtDec(Math.min.apply(null, mags), 1) + "–" + fmtDec(Math.max.apply(null, mags), 1) + "</div></div>" +
        '<div class="kpi-box"><div class="lbl">İlçe medyan PGA</div><div class="val tabular-nums">' + fmtDec(Math.min.apply(null, pgas), 3) + "–" + fmtDec(Math.max.apply(null, pgas), 3) + ' g</div><div class="sub">ASB14 yer hareketi</div></div>' +
        '<div class="kpi-box"><div class="lbl">Beklenen yıkılan bina</div><div class="val tabular-nums">' + fmtInt(medB) + '</div><div class="sub">aralık: ' + fmtInt(bldgs[0]) + "–" + fmtInt(bldgs[bldgs.length - 1]) + "</div></div>" +
      "</div>";
  }

  function findClosestIp34StepKey(stepMap, targetKm) {
    if (!stepMap) return "0";
    var numKeys = Object.keys(stepMap).filter(function (k) {
      return isFinite(Number(k));
    }).sort(function (a, b) {
      return Number(a) - Number(b);
    });
    if (!numKeys.length) return "0";
    var best = numKeys[0];
    for (var i = 0; i < numKeys.length; i++) {
      if (Number(numKeys[i]) <= targetKm + 1e-9) best = numKeys[i];
    }
    return best;
  }

  function renderG8SokakCard(core) {
    var body = document.getElementById("g8SokakBody");
    if (!body) return;
    if (!core || !core.ip34_ozet || !core.ip34_ozet.ornek_disi) {
      body.innerHTML = '<div class="card-note">ip34_ozet.json verisi bulunamadı.</div>';
      return;
    }
    var ip34 = core.ip34_ozet;
    var od = ip34.ornek_disi;
    var onp = od.onplan || {};
    var sin = od.sinif || {};
    var onpSteps = onp.bina_erisim_pay_ortalama_km_adiminda || {};
    var sinSteps = sin.bina_erisim_pay_ortalama_km_adiminda || {};
    var cowSteps = onp.ulasilan_pay_ortalama_km_adiminda || {};

    var b0 = Number(onpSteps["0"]);
    var isolated0 = isFinite(b0) ? (1 - b0) : null;
    var cow0 = Number(cowSteps["0"]);
    var activeKey = findClosestIp34StepKey(onpSteps, state.sokakKm);
    var activeOnp = onpSteps[activeKey];
    var activeSin = sinSteps[activeKey];
    var liste = ip34.onplan_liste || {};

    document.querySelectorAll("[data-sokak-km]").forEach(function (btn) {
      if (Math.abs(Number(btn.getAttribute("data-sokak-km")) - state.sokakKm) < 1e-6) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    body.innerHTML =
      '<div class="kpi-row-3">' +
        '<div class="kpi-box"><div class="lbl">Temizliksiz erişilmeyen bina</div><div class="val tabular-nums">' + fmtPct(isolated0, 1) + '</div><div class="sub">COW erişimi: ' + fmtPct(cow0, 2) + "</div></div>" +
        '<div class="kpi-box"><div class="lbl">%99 bina erişimi (medyan)</div><div class="val tabular-nums">' + fmtDec(onp.bina_yuzde99_km_medyan, 2) + ' km</div><div class="sub">Ana caddeler önce: ' + fmtDec(sin.bina_yuzde99_km_medyan, 1) + " km</div></div>" +
        '<div class="kpi-box"><div class="lbl">İlk ' + fmtDec(Number(activeKey), Number(activeKey) % 1 ? 2 : 0) + ' km bina erişimi</div><div class="val tabular-nums">' + fmtPct(activeOnp, 2) + '</div><div class="sub">Ana caddeler: ' + fmtPct(activeSin, 2) + "</div></div>" +
      "</div>" +
      '<div class="card-note">' +
        "Ön plan listesi toplam <b>" + fmtInt(liste.parca) + "</b> parça (<b>" + fmtDec(liste.km, 2) + " km</b>, eğitim: " +
        fmtInt(liste.egitim_gerceklesme) + " gerçekleşme); sınama örnek dışı " + fmtInt(od.gerceklesme) + " gerçekleşmede yapılır. " +
        "Kapalı yol uzunluğu tahmini — medyan: <b>" + fmtDec(od.kapali_km_medyan, 2) + " km</b> (p90: " + fmtDec(od.kapali_km_p90, 2) + " km). " +
        "Tahmin k = 0,75 enkaz modeline dayanır." +
      "</div>";
  }

  // ---- Tembel yükleme (yol ve bina) ----
  function syncLayerVisibility() {
    if (document.getElementById("chkPlanSebeke").checked) map.addLayer(groups.planSebeke);
    else map.removeLayer(groups.planSebeke);

    if (document.getElementById("chkPlanKapsama").checked) map.addLayer(groups.planKapsama);
    else map.removeLayer(groups.planKapsama);

    if (document.getElementById("chkYol").checked) map.addLayer(groups.yol);
    else map.removeLayer(groups.yol);

    if (document.getElementById("chkMahalle").checked) map.addLayer(groups.mahalle);
    else map.removeLayer(groups.mahalle);

    if (document.getElementById("chkAday").checked) map.addLayer(groups.aday);
    else map.removeLayer(groups.aday);

    var chkSaha = document.getElementById("chkSahaEnerji");
    if (chkSaha && chkSaha.checked) {
      ensureSahaEnerjiLoadedAndRender();
    } else {
      map.removeLayer(groups.sahaEnerji);
    }

    var chkG46 = document.getElementById("chkG46Depo");
    var g46Box = document.getElementById("g46DepoBox");
    if (chkG46 && chkG46.checked) {
      if (g46Box) g46Box.style.display = "flex";
      ensureG46DepoLoadedAndRender();
    } else {
      if (g46Box) g46Box.style.display = "none";
      map.removeLayer(groups.g46Depo);
    }

    var chkSokak = document.getElementById("chkIlkSokaklar");
    if (chkSokak && chkSokak.checked) {
      ensureSokakLoadedAndRender();
    } else {
      map.removeLayer(groups.ilkSokaklar);
      var cntEl = document.getElementById("sokakActiveCount");
      if (cntEl && !getSokak()) cntEl.textContent = "0,25–20 km";
    }

    var chkBina = document.getElementById("chkBina");
    if (chkBina.checked) {
      ensureBinaLoadedAndRender();
    } else {
      map.removeLayer(groups.bina);
    }
  }

  function ensureSokakLoadedAndRender() {
    var slug = state.district;
    var status = document.getElementById("sokakStatus");
    if (getSokak()) {
      renderIlkSokaklar();
      if (document.getElementById("chkIlkSokaklar").checked) {
        map.addLayer(groups.ilkSokaklar);
      }
      return Promise.resolve(getSokak());
    }
    if (status) status.textContent = "(yükleniyor...)";
    return loadScriptOnce("data/istanbul/" + slug + "/sokak.js")
      .then(function () {
        if (state.district !== slug) return null;
        renderIlkSokaklar();
        if (document.getElementById("chkIlkSokaklar").checked) {
          map.addLayer(groups.ilkSokaklar);
        }
        return getSokak();
      })
      .catch(function () {
        if (status) status.textContent = "(yükleme hatası)";
        return null;
      });
  }

  function ensureBinaLoadedAndRender() {
    var slug = state.district;
    var status = document.getElementById("binaStatus");
    if (getBina()) {
      renderBina();
      map.addLayer(groups.bina);
      status.textContent = "(" + fmtInt((getBina().features || []).length) + " bina)";
      return;
    }
    status.textContent = "(yükleniyor...)";
    loadScriptOnce("data/istanbul/" + slug + "/bina.js")
      .then(function () {
        if (state.district !== slug) return;
        if (document.getElementById("chkBina").checked) {
          renderBina();
          map.addLayer(groups.bina);
          status.textContent = "(" + fmtInt((getBina().features || []).length) + " bina)";
        }
      })
      .catch(function () {
        status.textContent = "(yükleme hatası)";
      });
  }

  function setCowN(n) {
    state.cowN = Math.max(1, Math.min(10, Number(n) || 10));
    document.getElementById("cowSlider").value = String(state.cowN);
    document.getElementById("cowCountVal").textContent = String(state.cowN);
    var core = getCore();
    if (core) {
      renderPlanMarkers(core);
      renderQuickPlanStrip(core);
      renderIp14Card(core);
      renderKacCowChart(core);
      renderKarsilastirmaCard(core);
    }
  }

  function setSokakKm(km, autoEnable) {
    var val = Number(km);
    if (!isFinite(val)) val = 2.0;
    val = Math.max(0.25, Math.min(20, Math.round(val * 4) / 4));
    state.sokakKm = val;
    var sl = document.getElementById("sokakKmSlider");
    var lbl = document.getElementById("sokakKmVal");
    if (sl) sl.value = String(val);
    if (lbl) lbl.textContent = fmtDec(val, 2) + " km";
    if (autoEnable) {
      var chk = document.getElementById("chkIlkSokaklar");
      if (chk) chk.checked = true;
    }
    var core = getCore();
    if (core) renderG8SokakCard(core);
    if (document.getElementById("chkIlkSokaklar").checked) {
      ensureSokakLoadedAndRender();
    } else if (getSokak()) {
      renderIlkSokaklar();
    }
  }

  function updateSokakLabel(core) {
    var status = document.getElementById("sokakStatus");
    if (!status) return;
    if (!core || !core.meta) {
      status.textContent = "";
      return;
    }
    var kb = Math.round(((core.meta.dosya_boyut_kb || {}).sokak || 0));
    var cnt = (core.meta.sayilar || {}).ilk_sokak || 0;
    status.textContent = "(" + fmtInt(cnt) + " parça, ~" + fmtInt(kb) + " KB; açınca yüklenir)";
  }

  function updateBinaLabel(core) {
    var status = document.getElementById("binaStatus");
    if (!core || !core.meta) {
      status.textContent = "";
      return;
    }
    var kb = (core.meta.dosya_boyut_kb || {}).bina || 0;
    var mb = (kb / 1024).toFixed(1).replace(".", ",");
    status.textContent = "(~" + mb + " MB, " + fmtInt((core.meta.sayilar || {}).bina) + " bina; açınca yüklenir)";
  }

  function loadDistrict(slug) {
    if (DISTRICTS.indexOf(slug) === -1) slug = "bakirkoy";
    state.district = slug;
    state.selected = null;
    groups.rotaHighlight.clearLayers();
    groups.bina.clearLayers();
    groups.ilkSokaklar.clearLayers();
    groups.yol.clearLayers();
    groups.sahaEnerji.clearLayers();
    groups.g46Depo.clearLayers();
    document.getElementById("chkBina").checked = false;
    map.removeLayer(groups.bina);

    var loading = document.getElementById("loadingBanner");
    loading.textContent = "İlçe verisi yükleniyor...";
    loading.style.display = "block";
    document.getElementById("districtSel").value = slug;

    loadScriptOnce("data/istanbul/" + slug + "/core.js")
      .then(function () {
        if (state.district !== slug) return;
        var core = getCore();
        if (core && core.meta && core.meta.bbox) {
          var b = core.meta.bbox;
          map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: [18, 18] });
        }
        renderIlceAndMahalle(core);
        renderAday(core);
        renderSahaEnerji(core);
        renderPlanMarkers(core);
        renderQuickPlanStrip(core);
        renderInspector(core, null, null, null);
        renderIp14Card(core);
        renderKacCowChart(core);
        renderIp27Card(core);
        renderG8SokakCard(core);
        renderKarsilastirmaCard(core);
        renderDogrulamaCard(core);
        renderSenaryoCard(core);
        renderMatchedScenarioBanner(core);
        updateBinaLabel(core);
        updateSokakLabel(core);
        syncLayerVisibility();
        loading.style.display = "none";

        if (typeof window.__ONPLAN_ON_DATA_READY === "function") {
          window.__ONPLAN_ON_DATA_READY(slug, "core");
        }

        // Seviye-1 etkileşimli veri paketini kritik ilk yükten sonra arka planda tembel yükle
        ensureSeviye1Loaded();

        if (state.pendingScrollDogrulama) {
          state.pendingScrollDogrulama = false;
          var dCard = document.getElementById("dogrulamaCard");
          if (dCard) {
            if ("open" in dCard) dCard.open = true;
            dCard.scrollIntoView({ behavior: "smooth", block: "start" });
            dCard.classList.add("flash-focus");
            setTimeout(function () { dCard.classList.remove("flash-focus"); }, 1400);
          }
        }

        return loadScriptOnce("data/istanbul/" + slug + "/yol.js");
      })
      .then(function () {
        if (state.district !== slug) return;
        renderYol();
        syncLayerVisibility();
        if (typeof window.__ONPLAN_ON_DATA_READY === "function") {
          window.__ONPLAN_ON_DATA_READY(slug, "yol");
        }
      })
      .catch(function (err) {
        loading.textContent = "Hata: " + err.message;
      });
  }

  function renderMatchedScenarioBanner(core) {
    var box = document.getElementById("matchedScenarioBanner");
    if (!box) return;
    if (state.matchedScenarioId == null || !core || !core.senaryolar) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    var sc = core.senaryolar.find(function (s) { return Number(s.id) === Number(state.matchedScenarioId); });
    if (!sc) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    var metaTxt = "";
    if (state.matchedMeta && state.matchedMeta.p1 != null && state.matchedMeta.neff != null) {
      metaTxt = " · Seçim olasılığı P(#1): <b>" + fmtPct(state.matchedMeta.p1, 1) +
        "</b> · Etkin senaryo N_eff: <b>" + fmtDec(state.matchedMeta.neff, 1) + "</b>";
    }
    box.style.display = "flex";
    box.innerHTML =
      "<div><b>Simülatörden Eşleşen Senaryo #" + esc(sc.id) + "</b> (M" + fmtDec(sc.M, 1) +
      ", merkez " + fmtDec(sc.merkez_km, 0) + " km, kırılma " + fmtDec(sc.kirilma_km, 1) + " km)" + metaTxt + "</div>" +
      "<div>Seçili ilçe R_jb: <b>" + fmtDec(sc.rjb_ilce_km, 1) + " km</b> · Medyan PGA: <b>" +
      fmtDec(sc.pga_medyan_ilce_g, 3) + " g</b> · Beklenen yıkılan bina: <b>" +
      fmtInt(sc.beklenen_yikilan_bina) + "</b> (aşağıdaki COW planı 55 senaryoya karşı dayanıklıdır)</div>" +
      '<div class="matched-scen-actions">' +
      '<a class="matched-scen-link" href="simulator.html">← Simülatöre Dön</a>' +
      '<button type="button" class="matched-scen-link" id="btnClearMatchedScen">Eşleşmeyi Temizle</button>' +
      "</div>";

    var clr = document.getElementById("btnClearMatchedScen");
    if (clr) {
      clr.addEventListener("click", function () {
        state.matchedScenarioId = null;
        state.matchedMeta = null;
        renderMatchedScenarioBanner(getCore());
      });
    }
  }

  // ---- Olay bağlamaları ----
  document.getElementById("districtSel").addEventListener("change", function (e) {
    loadDistrict(e.target.value);
  });

  document.getElementById("baseSel").addEventListener("change", function (e) {
    var val = e.target.value;
    if (val === "osm" && isFileProtocol) {
      e.target.value = "grid";
      val = "grid";
    }
    if (val === "osm" && !baseLayers.osm) {
      baseLayers.osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: OSM_ATTRIB,
        maxZoom: 19
      });
    }
    if (activeBase) map.removeLayer(activeBase);
    activeBase = baseLayers[val] || null;
    if (activeBase) activeBase.addTo(map);
  });

  document.querySelectorAll("[data-scen]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-scen]").forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      state.scen = btn.getAttribute("data-scen");
      renderYol();
      if (document.getElementById("chkBina").checked && getBina()) {
        renderBina();
      }
      renderSenaryoCard(getCore());
    });
  });

  document.getElementById("cowSlider").addEventListener("input", function (e) {
    setCowN(e.target.value);
  });

  document.getElementById("sokakKmSlider").addEventListener("input", function (e) {
    setSokakKm(e.target.value, false);
  });

  document.querySelectorAll("[data-sokak-km]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setSokakKm(Number(btn.getAttribute("data-sokak-km")), true);
    });
  });

  ["chkPlanSebeke", "chkPlanKapsama", "chkYol", "chkMahalle", "chkAday", "chkBina", "chkSahaEnerji", "chkG46Depo", "chkIlkSokaklar"].forEach(function (id) {
    document.getElementById(id).addEventListener("change", syncLayerVisibility);
  });

  document.querySelectorAll("[data-depo-n]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setDepoN(Number(btn.getAttribute("data-depo-n")));
    });
  });

  function syncModeSelectOption(key) {
    var modeSel = document.getElementById("ip14ModeSel");
    if (!modeSel) return;
    var stdKeys = ["enerji0.275_r1000", "enerji0.0_r1000", "enerji0.275_r600", "enerji0.0_r600"];
    if (stdKeys.indexOf(key) !== -1) {
      modeSel.value = key;
      return;
    }
    if (typeof modeSel.querySelector === "function" && typeof document.createElement === "function" && typeof modeSel.appendChild === "function") {
      var dynOpt = modeSel.querySelector('option[data-dyn-energy="1"]');
      if (!dynOpt) {
        dynOpt = document.createElement("option");
        dynOpt.setAttribute("data-dyn-energy", "1");
        modeSel.appendChild(dynOpt);
      }
      var eSel = document.getElementById("ip14EnergySel");
      var lbl = eSel && eSel.options && eSel.selectedIndex >= 0 ? eSel.options[eSel.selectedIndex].textContent : key;
      dynOpt.value = key;
      dynOpt.textContent = "r = 1 km · " + lbl;
      modeSel.value = key;
    }
  }

  document.getElementById("ip14ModeSel").addEventListener("change", function (e) {
    state.ip14Mode = e.target.value;
    var energyBase = state.ip14Mode.replace("_r600", "_r1000");
    state.ip14Energy = energyBase;
    var eSel = document.getElementById("ip14EnergySel");
    if (eSel) eSel.value = energyBase;
    renderIp14Card(getCore());
  });

  document.getElementById("ip14EnergySel").addEventListener("change", function (e) {
    state.ip14Energy = e.target.value;
    state.ip14Mode = state.ip14Energy;
    syncModeSelectOption(state.ip14Energy);
    renderIp14Card(getCore());
  });

  document.getElementById("ip27CapSel").addEventListener("change", function (e) {
    state.ip27Cap = e.target.value;
    renderIp27Card(getCore());
  });

  document.getElementById("btnToggleControls").addEventListener("click", function () {
    var body = document.getElementById("mcBody");
    var btn = document.getElementById("btnToggleControls");
    body.classList.toggle("collapsed");
    btn.innerHTML = body.classList.contains("collapsed") ? "&#9656;" : "&#9662;";
  });

  function setScen(val) {
    state.scen = val === "m76" ? "m76" : "all";
    document.querySelectorAll("[data-scen]").forEach(function (b) {
      if (b.getAttribute("data-scen") === state.scen) b.classList.add("active");
      else b.classList.remove("active");
    });
    renderYol();
    if (document.getElementById("chkBina").checked && getBina()) {
      renderBina();
    }
    renderSenaryoCard(getCore());
  }

  function setLayerFlags(flags) {
    if (!flags) return;
    var mapIds = {
      planSebeke: "chkPlanSebeke",
      planKapsama: "chkPlanKapsama",
      yol: "chkYol",
      mahalle: "chkMahalle",
      aday: "chkAday",
      bina: "chkBina",
      sahaEnerji: "chkSahaEnerji",
      g46Depo: "chkG46Depo",
      ilkSokaklar: "chkIlkSokaklar"
    };
    Object.keys(mapIds).forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(flags, k)) {
        var el = document.getElementById(mapIds[k]);
        if (el && !el.disabled) {
          el.checked = Boolean(flags[k]);
        }
      }
    });
    syncLayerVisibility();
  }

  function getLayerFlags() {
    return {
      planSebeke: document.getElementById("chkPlanSebeke").checked,
      planKapsama: document.getElementById("chkPlanKapsama").checked,
      yol: document.getElementById("chkYol").checked,
      mahalle: document.getElementById("chkMahalle").checked,
      aday: document.getElementById("chkAday").checked,
      bina: document.getElementById("chkBina").checked,
      sahaEnerji: document.getElementById("chkSahaEnerji").checked,
      g46Depo: document.getElementById("chkG46Depo").checked,
      ilkSokaklar: document.getElementById("chkIlkSokaklar").checked
    };
  }

  function fitDistrict(pad) {
    var core = getCore();
    if (core && core.meta && core.meta.bbox && typeof map.fitBounds === "function") {
      var b = core.meta.bbox;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad || [24, 24] });
    }
  }

  function focusPlanPointBySira(sira) {
    var core = getCore();
    if (!core || !core.plan_sebeke) return;
    var feats = core.plan_sebeke.features || [];
    var feat = feats.find(function (f) { return Number((f.properties || {}).sira) === Number(sira); });
    if (!feat || !feat.geometry || !feat.geometry.coordinates) return;
    var c = feat.geometry.coordinates;
    var ll = L.latLng(c[1], c[0]);
    if (typeof map.panTo === "function") map.panTo(ll);
    selectPlanPoint("plan_sebeke", feat, ll);
  }

  function clearSelection() {
    state.selected = null;
    groups.rotaHighlight.clearLayers();
    var c = getCore();
    if (c) {
      renderPlanMarkers(c);
      renderInspector(c, null, null, null);
      renderQuickPlanStrip(c);
    }
  }

  window.__ONPLAN_API = {
    DISTRICTS: DISTRICTS,
    getState: function () { return state; },
    getCore: getCore,
    getYol: getYol,
    getSokak: getSokak,
    ensureSokakLoaded: ensureSokakLoadedAndRender,
    ensureSahaEnerjiLoaded: ensureSahaEnerjiLoadedAndRender,
    ensureSeviye1Loaded: ensureSeviye1Loaded,
    setDepoN: setDepoN,
    loadDistrict: loadDistrict,
    setScen: setScen,
    setCowN: setCowN,
    setSokakKm: setSokakKm,
    setLayerFlags: setLayerFlags,
    getLayerFlags: getLayerFlags,
    fitDistrict: fitDistrict,
    focusPlanPointBySira: focusPlanPointBySira,
    clearSelection: clearSelection,
    findRotaByOsmId: findRotaByOsmId,
    findAdayByOsmId: findAdayByOsmId,
    findPlanKapsamaByOsmId: findPlanKapsamaByOsmId,
    findYedeklerByPlanSira: findYedeklerByPlanSira,
    fmtInt: fmtInt,
    fmtDec: fmtDec,
    fmtPct: fmtPct,
    esc: esc,
    map: map
  };

  // Başlangıç (URL ?ilce=...&senaryo=...&p1=...&neff=... ve #dogrulamaCard desteği)
  (function initFromLocation() {
    var startDistrict = "bakirkoy";
    try {
      var loc = window.location || {};
      var search = loc.search || "";
      if (search && typeof URLSearchParams !== "undefined") {
        var qs = new URLSearchParams(search);
        var qDist = qs.get("ilce");
        if (qDist && DISTRICTS.indexOf(qDist) !== -1) startDistrict = qDist;
        var qScen = qs.get("senaryo");
        if (qScen != null && qScen !== "" && isFinite(Number(qScen))) {
          state.matchedScenarioId = Number(qScen);
          var qp1 = qs.get("p1");
          var qneff = qs.get("neff");
          state.matchedMeta = {
            p1: qp1 != null && isFinite(Number(qp1)) ? Number(qp1) : null,
            neff: qneff != null && isFinite(Number(qneff)) ? Number(qneff) : null
          };
        }
      }
      if (loc.hash === "#dogrulamaCard") {
        state.pendingScrollDogrulama = true;
      }
    } catch (_e) {}
    loadDistrict(startDistrict);
  })();
})();
