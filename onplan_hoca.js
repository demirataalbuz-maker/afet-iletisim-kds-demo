/* Hoca Gösterimi Kartları + Seviye-1 Etkileşimli G41 & G38 (site/onplan.html)
 * G38 (Kaç COW gerekir + 1..50 eğri + ulusal dolaşım/tek operatör %39,2 tavanı),
 * G41 (Etkileşimli Birleşik Bütçe & Jeneratör–COW Karışım Keşif Aracı, 1.134 konfigürasyon),
 * G44 (Yılda ne kazandırır), G46 (Kötü depreme de hazır sağlam plan), Sınırlar ve Sözlük.
 * Tüm sayılar window.__HOCA_OZET, window.__DOGRULAMA_OZET ve tembel window.__IST_SEVIYE1 paketlerinden okunur.
 */
(function () {
  "use strict";

  var SLUG_TO_NAME = {
    bakirkoy: "Bakırköy",
    fatih: "Fatih",
    zeytinburnu: "Zeytinburnu",
    avcilar: "Avcılar"
  };
  var DISTRICT_ORDER = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"];

  var selectedCap = "1700";
  var g38View = "bar";      // "bar" (4 ilçe %50) | "curve" (1..50 COW eğrisi)
  var g38SingleOp = false;  // false = ulusal dolaşım açık | true = tek operatör (%39,2)

  var g41State = {
    butce: 40,
    oran: 4.5,
    kap: 3500,
    modeIdx: 0, // 0: ankrajsız TM, 1: ankrajlı TM, 2: sabit %27,5
    rM: 1000
  };

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtInt(v) {
    if (v == null || !isFinite(v)) return "—";
    try {
      return new Intl.NumberFormat("tr-TR").format(Math.round(Number(v)));
    } catch (_e) {
      return String(Math.round(Number(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }
  }

  function fmtDec(v, d) {
    if (v == null || !isFinite(v)) return "—";
    return Number(v).toFixed(d == null ? 1 : d).replace(".", ",");
  }

  function fmtCowVal(v) {
    if (typeof v === "string") return v;
    return fmtInt(v);
  }

  function getActiveSlug() {
    var sel = document.getElementById("districtSel");
    if (sel && sel.value && SLUG_TO_NAME[sel.value]) return sel.value;
    if (window.__ONPLAN_API && typeof window.__ONPLAN_API.getState === "function") {
      var st = window.__ONPLAN_API.getState();
      if (st && st.district && SLUG_TO_NAME[st.district]) return st.district;
    }
    return "bakirkoy";
  }

  function buildG38BarSvg(g38, activeSlug) {
    var rows = DISTRICT_ORDER.map(function (slug) {
      var name = SLUG_TO_NAME[slug];
      var cell = ((g38.ilceler || {})[name] || {})[selectedCap] || {};
      var bNum = typeof cell.bilen === "number" ? cell.bilen : 52;
      var nNum = typeof cell.nufus === "number" ? cell.nufus : 52;
      return {
        slug: slug,
        name: name,
        bilenRaw: cell.bilen,
        nufusRaw: cell.nufus,
        bilenNum: bNum,
        nufusNum: nNum
      };
    });

    var maxVal = Math.max.apply(null, rows.map(function (r) { return Math.max(r.bilenNum, r.nufusNum, 10); }));
    var W = 410, rowH = 34, padL = 86, padR = 46, padT = 18, padB = 18;
    var H = padT + rows.length * rowH + padB;
    var plotW = W - padL - padR;

    var svg = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="4 ilçede gereken COW sayısı kıyaslaması">'];
    svg.push(
      '<text x="' + padL + '" y="11" fill="#22d3ee" font-size="9" font-weight="800">&#9632; Şebeke kaybını bilen</text>' +
      '<text x="' + (padL + 122) + '" y="11" fill="#94a3b8" font-size="9" font-weight="700">&#9632; Nüfus odaklı</text>'
    );

    rows.forEach(function (r, idx) {
      var y0 = padT + idx * rowH + 4;
      var isAct = r.slug === activeSlug;
      if (isAct) {
        svg.push('<rect x="2" y="' + (y0 - 3) + '" width="' + (W - 4) + '" height="' + (rowH - 4) + '" rx="5" fill="rgba(34,211,238,0.10)"/>');
      }
      svg.push(
        '<text x="' + (padL - 6) + '" y="' + (y0 + 14) + '" text-anchor="end" fill="' +
        (isAct ? "#fde047" : "#e2e8f0") + '" font-size="10" font-weight="' + (isAct ? "800" : "600") + '">' +
        esc(r.name) + "</text>"
      );
      var bwB = Math.max(4, (r.bilenNum / maxVal) * plotW);
      var bwN = Math.max(4, (r.nufusNum / maxVal) * plotW);
      svg.push('<rect x="' + padL + '" y="' + y0 + '" width="' + bwB.toFixed(1) + '" height="10" rx="2.5" fill="#22d3ee"/>');
      svg.push('<text x="' + (padL + bwB + 4).toFixed(1) + '" y="' + (y0 + 8.5) + '" fill="#67e8f9" font-size="9.2" font-weight="800">' + esc(fmtCowVal(r.bilenRaw)) + "</text>");
      svg.push('<rect x="' + padL + '" y="' + (y0 + 12) + '" width="' + bwN.toFixed(1) + '" height="10" rx="2.5" fill="#475569"/>');
      svg.push('<text x="' + (padL + bwN + 4).toFixed(1) + '" y="' + (y0 + 20.5) + '" fill="#cbd5e1" font-size="9" font-weight="700">' + esc(fmtCowVal(r.nufusRaw)) + "</text>");
    });
    svg.push("</svg>");
    return { svgHtml: svg.join(""), rows: rows };
  }

  function buildG38CurveSvg(g38Egri, activeSlug, activeName) {
    var dObj = g38Egri && g38Egri.ilceler && g38Egri.ilceler[activeSlug];
    var cObj = dObj && dObj.kap && dObj.kap[selectedCap];
    if (!cObj) return null;

    var scale = Number(g38Egri.olcek) || 10000;
    var arrB = g38SingleOp ? cObj.tb : cObj.b;
    var arrN = g38SingleOp ? cObj.tn : cObj.n;
    if (!Array.isArray(arrB) || !arrB.length) return null;

    var W = 410, H = 178, padL = 38, padR = 16, padT = 22, padB = 26;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxY = g38SingleOp ? 0.50 : 1.0;

    function xPos(n) { return padL + ((n - 1) / 49) * plotW; }
    function yPos(frac) { return padT + plotH * (1 - Math.min(maxY, Math.max(0, frac)) / maxY); }

    var svg = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="1 ile 50 COW kapsama eğrisi">'];
    svg.push(
      '<text x="' + padL + '" y="12" fill="#22d3ee" font-size="8.8" font-weight="800">&#9473; Şebeke bilen</text>' +
      '<text x="' + (padL + 84) + '" y="12" fill="#94a3b8" font-size="8.8" font-weight="700">&#9477; Nüfus odaklı</text>' +
      '<text x="' + (W - padR) + '" y="12" text-anchor="end" fill="#fde047" font-size="8.5" font-weight="700">' +
      esc(activeName) + " · " + fmtInt(Number(selectedCap)) + " kişi/COW</text>"
    );

    // Y ekseni kılavuzları
    var yTicks = g38SingleOp ? [0, 0.2, 0.392, 0.5] : [0, 0.25, 0.5, 0.75, 1.0];
    yTicks.forEach(function (fv) {
      var yy = yPos(fv);
      var isCapLine = g38SingleOp ? Math.abs(fv - 0.392) < 0.005 : Math.abs(fv - 0.5) < 0.005;
      svg.push(
        '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) +
        '" stroke="' + (isCapLine ? (g38SingleOp ? "#f59e0b" : "#475569") : "#1e293b") +
        '" stroke-width="' + (isCapLine ? "1.2" : "1") + '"' + (isCapLine ? ' stroke-dasharray="4 3"' : "") + "/>"
      );
      svg.push(
        '<text x="' + (padL - 4) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end" fill="' +
        (isCapLine && g38SingleOp ? "#fbbf24" : "#94a3b8") + '" font-size="8.2">%' +
        fmtDec(fv * 100, g38SingleOp && isCapLine ? 1 : 0) + "</text>"
      );
    });

    // X ekseni kılavuzları (1, 10, 20, 30, 40, 50)
    [1, 10, 20, 30, 40, 50].forEach(function (nv) {
      var xx = xPos(nv);
      svg.push('<line x1="' + xx.toFixed(1) + '" y1="' + padT + '" x2="' + xx.toFixed(1) + '" y2="' + (padT + plotH) + '" stroke="#1e293b" stroke-width="0.8"/>');
      svg.push('<text x="' + xx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#cbd5e1" font-size="8.6">' + nv + "</text>");
    });
    svg.push('<text x="' + (padL + plotW / 2) + '" y="' + (H - 1) + '" text-anchor="middle" fill="#64748b" font-size="7.6">COW sayısı (N = 1..50)</text>');

    var ptsB = arrB.map(function (v, idx) { return xPos(idx + 1).toFixed(1) + "," + yPos(v / scale).toFixed(1); }).join(" ");
    var ptsN = arrN.map(function (v, idx) { return xPos(idx + 1).toFixed(1) + "," + yPos(v / scale).toFixed(1); }).join(" ");

    svg.push('<polyline fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-dasharray="4 3" points="' + ptsN + '"/>');
    svg.push('<polyline fill="none" stroke="#22d3ee" stroke-width="2.3" points="' + ptsB + '"/>');

    [10, 20, 50].forEach(function (nv) {
      var vb = (arrB[nv - 1] || 0) / scale;
      var cx = xPos(nv), cy = yPos(vb);
      svg.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3" fill="#fde047" stroke="#083344" stroke-width="1"/>');
      var anchor = nv === 50 ? "end" : "start";
      var dx = nv === 50 ? -4 : 4;
      svg.push(
        '<text x="' + (cx + dx).toFixed(1) + '" y="' + Math.max(padT + 9, cy - 5).toFixed(1) +
        '" text-anchor="' + anchor + '" fill="#67e8f9" font-size="8.4" font-weight="800">%' +
        fmtDec(vb * 100, 1) + "</text>"
      );
    });

    svg.push("</svg>");

    var oz = cObj.ozet || {};
    var v10b = (arrB[9] || 0) / scale;
    var v20b = (arrB[19] || 0) / scale;
    var v50b = (arrB[49] || 0) / scale;
    var capMsg = g38SingleOp
      ? ("<b>Tek Operatör (Ulusal Dolaşım Kapalı · %39,2 tavan, BTK 2025 Q4):</b> " + esc(activeName) +
         " 10 COW %" + fmtDec(v10b * 100, 1) + " · 20 COW %" + fmtDec(v20b * 100, 1) +
         " · 50 COW %" + fmtDec(v50b * 100, 1) + ". Dolaşım açılmadıkça kaç COW konulursa konsun toplam kayıp nüfusun en fazla <b>%39,2</b>'sine ulaşılabilir.")
      : ("<b>Ulusal Dolaşım Açık (tüm aboneler):</b> " + esc(activeName) +
         " 10 COW %" + fmtDec(v10b * 100, 1) + " · 20 COW %" + fmtDec(v20b * 100, 1) +
         " · 50 COW %" + fmtDec(v50b * 100, 1) +
         (oz.n80_b ? (" (%80 hedefi: <b>" + oz.n80_b + " COW</b>)") : "") +
         ". Tek operatör (%39,2) anahtarıyla dolaşım kapalıyken tavanın ~2,5× düştüğünü görebilirsiniz.");

    return { svgHtml: svg.join(""), noteHtml: capMsg };
  }

  function findG41Row(g41Tablo, slugIdx, modeIdx, rM, kap, oran, butce) {
    var rows = g41Tablo.satirlar || [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r[0] === slugIdx && r[1] === modeIdx && r[2] === rM && r[3] === kap && Math.abs(r[4] - oran) < 0.05 && r[5] === butce) {
        return r;
      }
    }
    return null;
  }

  function buildInteractiveG41Html(activeSlug, activeName, dog) {
    var pkt = window.__IST_SEVIYE1;
    var g41Tab = pkt && pkt.G41_tablo;

    // Seviye-1 paketi henüz yüklenmediyse dogrulama_ozet.js tablosuna zarif yedek
    if (!g41Tab || !Array.isArray(g41Tab.satirlar)) {
      var g41 = (dog || {}).G41_birlesik_butce || {};
      if (!g41.ilceler_40m) return "";
      var g41Rows = DISTRICT_ORDER.map(function (slug) {
        var r = g41.ilceler_40m[slug] || {};
        var cls = slug === activeSlug ? ' class="row-active"' : "";
        return (
          "<tr" + cls + ">" +
            "<td>" + esc(r.ilce || SLUG_TO_NAME[slug]) + "</td>" +
            '<td class="num">' + fmtInt(r.ort_jen) + " jen. + " + fmtInt(r.ort_cow) + " COW</td>" +
            '<td class="num best">+%' + fmtDec(r.fark_ayri_50_50_pct, 1) + "</td>" +
          "</tr>"
        );
      }).join("");
      return (
        '<div class="table-caption" style="margin-top:6px;">Ortak Bütçede Jeneratör–COW Karışımı (40 M TL · 3.500 kişi/COW [VARSAYIM])</div>' +
        '<table class="data-table">' +
          '<thead><tr><th>İlçe</th><th class="num">Önerilen Karışım</th><th class="num">Ayrı 50/50\'ye göre</th></tr></thead>' +
          "<tbody>" + g41Rows + "</tbody>" +
        "</table>" +
        '<div class="hoca-src-row">Kaynak: <code>' + esc(g41.kaynak || "g41_ozet.json") + "</code></div>"
      );
    }

    var slugIdx = DISTRICT_ORDER.indexOf(activeSlug);
    if (slugIdx < 0) slugIdx = 0;

    var usedRM = g41State.rM;
    var activeRow = findG41Row(g41Tab, slugIdx, g41State.modeIdx, usedRM, g41State.kap, g41State.oran, g41State.butce);
    var rFallbackNote = "";
    if (!activeRow && usedRM === 750) {
      usedRM = 1000;
      activeRow = findG41Row(g41Tab, slugIdx, g41State.modeIdx, 1000, g41State.kap, g41State.oran, g41State.butce);
      rFallbackNote = " (Not: Sabit %27,5 için 750 m yalnız Bakırköy'de üretildi; 1.000 m gösteriliyor.)";
    }

    var budgetBtns = [10, 20, 30, 40, 60, 80].map(function (b) {
      var act = b === g41State.butce ? " active" : "";
      return '<button type="button" class="q-btn' + act + '" data-g41-butce="' + b + '">' + b + " M TL</button>";
    }).join("");

    var modNames = g41Tab.mod_ad || ["Hazus ankrajsız TM", "Hazus ankrajlı TM", "Sabit %27,5 kesinti"];
    var modOpts = modNames.map(function (lbl, idx) {
      return '<option value="' + idx + '"' + (idx === g41State.modeIdx ? " selected" : "") + ">" + esc(lbl) + "</option>";
    }).join("");

    var oranOpts = [2.0, 4.5, 8.0].map(function (o) {
      return '<option value="' + o + '"' + (Math.abs(o - g41State.oran) < 0.05 ? " selected" : "") + ">r = " + fmtDec(o, 1) + " (1 COW = " + fmtDec(o, 1) + " jen.)</option>";
    }).join("");

    var kapOpts = [1700, 3500, 8000].map(function (k) {
      return '<option value="' + k + '"' + (k === g41State.kap ? " selected" : "") + ">" + fmtInt(k) + " kişi/COW</option>";
    }).join("");

    var rOpts = [1000, 750].map(function (rm) {
      return '<option value="' + rm + '"' + (rm === g41State.rM ? " selected" : "") + ">" + (rm === 1000 ? "1.000 m (800 MHz)" : "750 m (1800 MHz)") + "</option>";
    }).join("");

    var detailHtml = "";
    if (activeRow) {
      // [ilce_idx, mode_idx, r_m, kap, oran, butce, ort_jen, ort_cow, bir_kisi, jen_kisi, cow_kisi, ayri_kisi, fark50, farkTekil]
      var jen = activeRow[6], cow = activeRow[7];
      var birK = activeRow[8], jenK = activeRow[9], cowK = activeRow[10], ayrK = activeRow[11];
      var f50 = activeRow[12], fTek = activeRow[13];
      var maxK = Math.max(birK, jenK, cowK, ayrK, 1);

      var stratBars = [
        { lbl: "Birleşik (G41)", val: birK, col: "#22d3ee" },
        { lbl: "Yalnız Jeneratör", val: jenK, col: "#f59e0b" },
        { lbl: "Yalnız COW", val: cowK, col: "#60a5fa" },
        { lbl: "Ayrı 50/50", val: ayrK, col: "#64748b" }
      ].map(function (s) {
        var wPct = Math.max(2, (s.val / maxK) * 100);
        return (
          '<div class="g41-bar-row">' +
            "<span>" + esc(s.lbl) + "</span>" +
            '<div class="g41-bar-track"><div class="g41-bar-fill" style="width:' + wPct.toFixed(1) + "%;background:" + s.col + '"></div></div>' +
            '<span class="g41-bar-num">' + fmtInt(s.val) + "</span>" +
          "</div>"
        );
      }).join("");

      detailHtml =
        '<div class="g41-mix-banner">' +
          "<div>" +
            '<div class="g41-mix-val">' + esc(activeName) + " · " + fmtInt(g41State.butce) + " M TL → " +
              fmtDec(jen, jen % 1 ? 1 : 0) + " Jen. + " + fmtDec(cow, cow % 1 ? 1 : 0) + " COW</div>" +
            '<div class="g41-mix-sub">72s eşdeğer kazanç: <b>' + fmtInt(birK) + " kişi</b> · Ayrı 50/50'ye göre <b>" +
              (f50 >= 0 ? "+" : "") + "%" + fmtDec(f50, 1) + "</b> · En iyi tekile göre <b>" +
              (fTek >= 0 ? "+" : "") + "%" + fmtDec(fTek, 1) + "</b>" + esc(rFallbackNote) + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="g41-bars">' + stratBars + "</div>";
    }

    var tblRows = DISTRICT_ORDER.map(function (slug, idx) {
      var r = findG41Row(g41Tab, idx, g41State.modeIdx, g41State.rM, g41State.kap, g41State.oran, g41State.butce) ||
        findG41Row(g41Tab, idx, g41State.modeIdx, 1000, g41State.kap, g41State.oran, g41State.butce);
      if (!r) return "";
      var cls = slug === activeSlug ? ' class="row-active"' : "";
      return (
        "<tr" + cls + ">" +
          "<td>" + esc(SLUG_TO_NAME[slug]) + "</td>" +
          '<td class="num">' + fmtDec(r[6], r[6] % 1 ? 1 : 0) + "J + " + fmtDec(r[7], r[7] % 1 ? 1 : 0) + "C</td>" +
          '<td class="num">' + fmtInt(r[8]) + "</td>" +
          '<td class="num best">' + (r[12] >= 0 ? "+" : "") + "%" + fmtDec(r[12], 1) + "</td>" +
        "</tr>"
      );
    }).join("");

    return (
      '<div class="g41-explorer">' +
        '<div class="table-caption">Etkileşimli Ortak Bütçe Planlayıcı (G41 · ' + fmtInt(g41Tab.satir_sayisi) + " konfigürasyon [SENTETİK / VARSAYIM])</div>" +
        '<div class="g41-budget-btns">' + budgetBtns + "</div>" +
        '<div class="g41-ctrl-grid">' +
          '<label class="g41-ctrl-field"><span>Maliyet oranı r [VARSAYIM]:</span><select data-g41-sel="oran">' + oranOpts + "</select></label>" +
          '<label class="g41-ctrl-field"><span>COW kapasitesi [VARSAYIM]:</span><select data-g41-sel="kap">' + kapOpts + "</select></label>" +
          '<label class="g41-ctrl-field"><span>Elektrik modu:</span><select data-g41-sel="modeIdx">' + modOpts + "</select></label>" +
          '<label class="g41-ctrl-field"><span>Erişim yarıçapı:</span><select data-g41-sel="rM">' + rOpts + "</select></label>" +
        "</div>" +
        detailHtml +
        '<table class="data-table">' +
          '<thead><tr><th>İlçe</th><th class="num">Karışım</th><th class="num">72s Eşd. Kişi</th><th class="num">vs 50/50</th></tr></thead>' +
          "<tbody>" + tblRows + "</tbody>" +
        "</table>" +
        '<div class="hoca-src-row">Kaynak: <code>' + esc(g41Tab.kaynak || "g41_tablolar.csv") + "</code> · Tüm sahalar SENTETİK, maliyet/kapasite VARSAYIM.</div>" +
      "</div>"
    );
  }

  function renderG38AndG41() {
    var ozet = window.__HOCA_OZET;
    var dog = window.__DOGRULAMA_OZET || {};
    var body = document.getElementById("hocaKacCowBody");
    var srcEl = document.getElementById("srcHocaKacCow");
    if (!body || !ozet || !ozet.G38_kac_cow) return;

    var g38 = ozet.G38_kac_cow;
    var activeSlug = getActiveSlug();
    var activeName = SLUG_TO_NAME[activeSlug] || "Bakırköy";
    var pkt = window.__IST_SEVIYE1;
    var hasCurve = Boolean(pkt && pkt.G38_egri && pkt.G38_egri.ilceler && pkt.G38_egri.ilceler[activeSlug]);

    if (srcEl) {
      srcEl.textContent = hasCurve ? "G38 (1..50) · G41 (1.134)" : (g38.kaynak || "g38_ozet.csv");
    }

    var tot = g38.dort_ilce_toplam_bilen || {};
    var bk17 = ((g38.ilceler || {})["Bakırköy"] || {})["1700"] || {};

    var capBtns = ["1700", "3500", "8000"].map(function (cap) {
      var act = cap === selectedCap ? " active" : "";
      return '<button type="button" class="q-btn hoca-cap-btn' + act + '" data-hoca-cap="' + cap + '">' +
        fmtInt(Number(cap)) + " kişi/COW</button>";
    }).join("");

    var barPack = buildG38BarSvg(g38, activeSlug);
    var activeRow = barPack.rows.find(function (r) { return r.slug === activeSlug; }) || barPack.rows[0];

    var viewToggleHtml = "";
    var chartHtml = '<div class="chart-wrap">' + barPack.svgHtml + "</div>";
    var curveNoteHtml = "";

    if (hasCurve) {
      viewToggleHtml =
        '<div class="hoca-mode-row">' +
          '<div class="hoca-cap-row">' +
            '<button type="button" class="q-btn' + (g38View === "bar" ? " active" : "") + '" data-g38-view="bar">4 İlçe (%50)</button>' +
            '<button type="button" class="q-btn' + (g38View === "curve" ? " active" : "") + '" data-g38-view="curve">1..50 COW Eğrisi</button>' +
          "</div>" +
          (g38View === "curve"
            ? ('<div class="hoca-cap-row">' +
                '<button type="button" class="q-btn' + (!g38SingleOp ? " active" : "") + '" data-g38-roam="0">Ulusal Dolaşım</button>' +
                '<button type="button" class="q-btn' + (g38SingleOp ? " active" : "") + '" data-g38-roam="1">Tek Op. (%39,2)</button>' +
              "</div>")
            : '<span class="mc-sub">Tek operatör dolaşımsız tavanı: %39,2</span>') +
        "</div>";

      if (g38View === "curve") {
        var curvePack = buildG38CurveSvg(pkt.G38_egri, activeSlug, activeName);
        if (curvePack) {
          chartHtml = '<div class="chart-wrap">' + curvePack.svgHtml + "</div>";
          curveNoteHtml = '<div class="hoca-cond-note">' + curvePack.noteHtml + "</div>";
        }
      }
    }

    var g41Html = buildInteractiveG41Html(activeSlug, activeName, dog);

    body.innerHTML =
      '<div class="card-note" style="margin-top:0;">' +
        "Bir COW <b>1.700 kişiye</b> hizmet verirse dört ilçede kayıp nüfusun yarısına ulaşmak için toplam <b>" + fmtInt(tot["1700"]) + " COW</b> gerekiyor " +
        "(3.500 kişide <b>" + fmtInt(tot["3500"]) + "</b>, 8.000 kişide <b>" + fmtInt(tot["8000"]) + "</b>). " +
        "Bakırköy'de (1.700 kişi) şebeke kaybını bilen plan <b>" + fmtCowVal(bk17.bilen) + "</b>, nüfus odaklı plan <b>" + fmtCowVal(bk17.nufus) + "</b> COW istiyor. " +
        "<b>" + esc(activeName) + "</b> (" + fmtInt(Number(selectedCap)) + " kişi/COW): bilen <b>" + esc(fmtCowVal(activeRow.bilenRaw)) +
        "</b> vs nüfus <b>" + esc(fmtCowVal(activeRow.nufusRaw)) + "</b>." +
      "</div>" +
      '<div class="hoca-cap-row"><span class="mc-sub">COW kapasitesi:</span> ' + capBtns + "</div>" +
      viewToggleHtml +
      chartHtml +
      curveNoteHtml +
      g41Html;

    body.querySelectorAll("[data-hoca-cap]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedCap = btn.getAttribute("data-hoca-cap") || "1700";
        renderG38AndG41();
      });
    });

    body.querySelectorAll("[data-g38-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        g38View = btn.getAttribute("data-g38-view") || "bar";
        renderG38AndG41();
      });
    });

    body.querySelectorAll("[data-g38-roam]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        g38SingleOp = btn.getAttribute("data-g38-roam") === "1";
        renderG38AndG41();
      });
    });

    body.querySelectorAll("[data-g41-butce]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        g41State.butce = Number(btn.getAttribute("data-g41-butce")) || 40;
        renderG38AndG41();
      });
    });

    body.querySelectorAll("[data-g41-sel]").forEach(function (sel) {
      sel.addEventListener("change", function () {
        var key = sel.getAttribute("data-g41-sel");
        if (key === "oran") g41State.oran = Number(sel.value) || 4.5;
        else if (key === "kap") g41State.kap = Number(sel.value) || 3500;
        else if (key === "modeIdx") g41State.modeIdx = Number(sel.value) || 0;
        else if (key === "rM") g41State.rM = Number(sel.value) || 1000;
        renderG38AndG41();
      });
    });
  }

  function renderG44() {
    var ozet = window.__HOCA_OZET;
    var body = document.getElementById("hocaYillikFaydaBody");
    var srcEl = document.getElementById("srcHocaYillik");
    if (!body || !ozet || !ozet.G44_yillik_fayda) return;

    var g44 = ozet.G44_yillik_fayda;
    var activeSlug = getActiveSlug();
    var activeName = SLUG_TO_NAME[activeSlug] || "Bakırköy";
    var tek = g44.tekrarlanma_yil_aralik || [null, null];
    var actDist = (g44.ilceler || {})[activeName] || {};
    var actKs = actDist.cow10_kisi_saat_yil || [null, null];
    var yDeg = g44.yerlesim_degeri_kisi_yil_kap1700 || {};

    if (srcEl) srcEl.textContent = g44.kaynak || "g44_sonuc.json";

    var rowsHtml = DISTRICT_ORDER.map(function (slug) {
      var name = SLUG_TO_NAME[slug];
      var d = (g44.ilceler || {})[name] || {};
      var ks = d.cow10_kisi_saat_yil || [null, null];
      var yd = yDeg[name] || [0, 0];
      var ydTxt = (yd[0] === 0 && yd[1] === 0) ? "0 (tümü dolu)" : (fmtInt(yd[0]) + "–" + fmtInt(yd[1]) + " kişi/yıl");
      var cls = slug === activeSlug ? ' class="row-active"' : "";
      return (
        "<tr" + cls + ">" +
          "<td>" + esc(name) + "</td>" +
          '<td class="num best">' + fmtInt(ks[0]) + " – " + fmtInt(ks[1]) + "</td>" +
          '<td class="num">' + esc(ydTxt) + "</td>" +
        "</tr>"
      );
    }).join("");

    body.innerHTML =
      '<div class="kpi-row">' +
        '<div class="kpi-box"><div class="lbl">Beklenen deprem aralığı</div><div class="val tabular-nums">' +
          fmtDec(tek[0], 1) + "–" + fmtDec(tek[1], 1) + ' yıl</div><div class="sub">2 yayımlanmış çalışma (6 model)</div></div>' +
        '<div class="kpi-box"><div class="lbl">' + esc(activeName) + ' · 10 COW / yıl</div><div class="val tabular-nums">' +
          fmtInt(actKs[0]) + "–" + fmtInt(actKs[1]) + '</div><div class="sub">kişi-saat (kap=1.000, Hazus)</div></div>' +
      "</div>" +
      '<table class="data-table">' +
        '<thead><tr><th>İlçe</th><th class="num">10 COW (kap=1.000, Hazus)</th><th class="num">Yerleşim farkı (kap=1.700, p=0,275)</th></tr></thead>' +
        "<tbody>" + rowsHtml + "</tbody>" +
      "</table>" +
      '<div class="hoca-cond-note">' +
        "<b>Koşul ayrımı:</b> Sol sütun <b>10 COW: kap=1.000 kişi, Hazus ankrajsız TM</b> (kişi-saat/yıl); " +
        "sağ sütun <b>Yerleşim farkı: kap=1.700 kişi, p=0,275</b> sabit kesinti koşulundandır." +
      "</div>" +
      '<div class="card-note">' +
        "Gerçekçi kapasitede (1.700 kişi) 10 COW diğer üç ilçede nereye konursa konsun doluyor (yerleşim farkı 0); Bakırköy'de doğru yer yılda <b>" +
        fmtInt((yDeg["Bakırköy"] || [])[0]) + "–" + fmtInt((yDeg["Bakırköy"] || [])[1]) +
        " kişi</b> ek kazanç getiriyor. Ana mesaj: asıl karar COW'un sayısı ve jeneratörle karışımı. (Sahalar SENTETİK.)" +
      "</div>" +
      '<div class="hoca-src-row">Kaynak: <code>' + esc(g44.kaynak || "g44_sonuc.json") + "</code></div>";
  }

  function renderG46() {
    var ozet = window.__HOCA_OZET;
    var body = document.getElementById("hocaSaglamPlanBody");
    var srcEl = document.getElementById("srcHocaSaglam");
    if (!body || !ozet || !ozet.G46_saglam_plan) return;

    var g46 = ozet.G46_saglam_plan;
    var activeSlug = getActiveSlug();
    var activeName = SLUG_TO_NAME[activeSlug] || "Bakırköy";
    var d = (g46.ilceler || {})[activeName] || {};
    var ayarStr = g46.ayar || "e0275_k8000";

    if (srcEl) srcEl.textContent = (g46.kaynak || "g46_ozet.json") + " · " + ayarStr;

    var items = [
      { key: "olasi", label: "Yalnız Olası", val: Number(d.olasi), color: "#38bdf8" },
      { key: "kotu", label: "Yalnız Kötü", val: Number(d.kotu), color: "#eab308" },
      { key: "cok_kotu", label: "Yalnız Çok Kötü", val: Number(d.cok_kotu), color: "#f97316" },
      { key: "hepsi", label: "Yalnız En Kötü", val: Number(d.hepsi), color: "#ef4444" },
      { key: "saglam", label: "Sağlam Plan ★", val: Number(d.saglam), color: "#22c55e" }
    ];

    var maxV = Math.max.apply(null, items.map(function (it) { return isFinite(it.val) ? it.val : 0; }).concat([10]));
    var W = 410, rowH = 26, padL = 104, padR = 50, padT = 14, padB = 10;
    var H = padT + items.length * rowH + padB;
    var plotW = W - padL - padR;

    var svg = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Senaryo kademelerine göre en kötü pişmanlık kıyası">'];
    svg.push('<text x="' + padL + '" y="10" fill="#94a3b8" font-size="8.8">' + esc(activeName) + ' · En kötü kayıp (yüzde puan — düşük daha iyi)</text>');

    items.forEach(function (it, idx) {
      var y = padT + idx * rowH + 4;
      var isBest = it.key === "saglam";
      var bw = Math.max(3, ((isFinite(it.val) ? it.val : 0) / maxV) * plotW);
      if (isBest) {
        svg.push('<rect x="2" y="' + (y - 3) + '" width="' + (W - 4) + '" height="' + (rowH - 3) + '" rx="4" fill="rgba(34,197,94,0.12)"/>');
      }
      svg.push(
        '<text x="' + (padL - 6) + '" y="' + (y + 12) + '" text-anchor="end" fill="' +
        (isBest ? "#86efac" : "#cbd5e1") + '" font-size="9.5" font-weight="' + (isBest ? "800" : "600") + '">' +
        esc(it.label) + "</text>"
      );
      svg.push('<rect x="' + padL + '" y="' + (y + 1) + '" width="' + bw.toFixed(1) + '" height="14" rx="3" fill="' + it.color + '"/>');
      svg.push(
        '<text x="' + (padL + bw + 5).toFixed(1) + '" y="' + (y + 11.5) + '" fill="' + it.color +
        '" font-size="9.5" font-weight="800">' + fmtDec(it.val, 2) + " p</text>"
      );
    });
    svg.push("</svg>");

    var allPills = DISTRICT_ORDER.map(function (slug) {
      var nm = SLUG_TO_NAME[slug];
      var sv = ((g46.ilceler || {})[nm] || {}).saglam;
      var cls = slug === activeSlug ? " active" : "";
      return '<span class="q-btn' + cls + '" style="cursor:default;">' + esc(nm) + ": <b>" + fmtDec(sv, 2) + " p</b></span>";
    }).join(" ");

    var mapBtnHtml = window.__ONPLAN_API
      ? '<div class="hoca-cap-row" style="margin-top:4px;"><button type="button" class="q-btn" data-g46-show-map="1">Haritada G46 Sağlam Noktaları &amp; 1–3 Depoyu Aç</button></div>'
      : "";

    body.innerHTML =
      '<div class="hoca-cond-note">' +
        "<b>Koşul:</b> ayar: <code>" + esc(ayarStr) + "</code> · <code>hazus_k3500</code> ayarında kademeler arası fark <b>≤ 2 p</b>." +
      "</div>" +
      '<div class="card-note" style="margin-top:0;">' +
        "COW yerleri yalnız <b>olası</b> depreme göre seçilirse kötü depremde <b>1–8 puan</b>, yalnız <b>en kötü</b> duruma göre seçilirse sık depremde <b>10–50 puan</b> kayıp oluyor. " +
        "Dört durumu birlikte gözeten <b>sağlam plan</b>, tüm ilçelerde en kötü kaybı <b>0–3,4 puanda</b> tutuyor." +
      "</div>" +
      '<div class="chart-wrap">' + svg.join("") + "</div>" +
      '<div class="quick-plan-strip">' + allPills + "</div>" +
      mapBtnHtml +
      '<div class="hoca-src-row">Kaynak: <code>' + esc(g46.kaynak || "g46_ozet.json") + "</code> · ayar: <code>" + esc(ayarStr) + "</code></div>";

    body.querySelectorAll("[data-g46-show-map]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var chk = document.getElementById("chkG46Depo");
        if (chk) {
          chk.checked = true;
        }
        if (window.__ONPLAN_API && typeof window.__ONPLAN_API.setLayerFlags === "function") {
          window.__ONPLAN_API.setLayerFlags({ g46Depo: true });
        }
      });
    });
  }

  function renderGlossaryAndLimits() {
    if (window.ORTAK) {
      var limEl = document.getElementById("hocaLimitsBody");
      var glEl = document.getElementById("hocaSozlukBody");
      if (limEl && typeof window.ORTAK.renderLimitsBox === "function") {
        window.ORTAK.renderLimitsBox(limEl);
      }
      if (glEl && typeof window.ORTAK.renderGlossary === "function") {
        window.ORTAK.renderGlossary(glEl);
      }
    }
  }

  function renderAllHocaCards() {
    renderG38AndG41();
    renderG44();
    renderG46();
    renderGlossaryAndLimits();
  }

  var distSel = document.getElementById("districtSel");
  if (distSel) {
    distSel.addEventListener("change", function () {
      renderG38AndG41();
      renderG44();
      renderG46();
    });
  }

  // Programatik loadDistrict() ve arka planda tembel yüklenen seviye1_paket.js için kanca
  var prevOnReady = window.__ONPLAN_ON_DATA_READY;
  window.__ONPLAN_ON_DATA_READY = function (slug, kind) {
    if (typeof prevOnReady === "function") {
      prevOnReady(slug, kind);
    }
    if (kind === "core" || kind === "seviye1") {
      renderG38AndG41();
      renderG44();
      renderG46();
    }
  };

  renderAllHocaCards();
  window.__HOCA_CARDS = { renderAll: renderAllHocaCards };
})();
