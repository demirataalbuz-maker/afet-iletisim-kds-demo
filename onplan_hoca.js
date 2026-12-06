/* Hoca Gösterimi Kartları (site/onplan.html)
 * G38 (Kaç COW gerekir), G41 (Birleşik bütçe karışımı), G44 (Yılda ne kazandırır),
 * G46 (Kötü depreme de hazır sağlam plan), Sınırlar ve Kısa Terim Sözlüğü.
 * Tüm sayılar window.__HOCA_OZET ve window.__DOGRULAMA_OZET paketlerinden okunur.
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

  function renderG38AndG41() {
    var ozet = window.__HOCA_OZET;
    var dog = window.__DOGRULAMA_OZET || {};
    var body = document.getElementById("hocaKacCowBody");
    var srcEl = document.getElementById("srcHocaKacCow");
    if (!body || !ozet || !ozet.G38_kac_cow) return;

    var g38 = ozet.G38_kac_cow;
    var g41 = dog.G41_birlesik_butce || {};
    var activeSlug = getActiveSlug();
    var activeName = SLUG_TO_NAME[activeSlug] || "Bakırköy";

    if (srcEl) {
      srcEl.textContent = g38.kaynak || "g38_ozet.csv";
    }

    var tot = g38.dort_ilce_toplam_bilen || {};
    var bk17 = ((g38.ilceler || {})["Bakırköy"] || {})["1700"] || {};

    // Kapasite seçici düğmeleri
    var capBtns = ["1700", "3500", "8000"].map(function (cap) {
      var act = cap === selectedCap ? " active" : "";
      return '<button type="button" class="q-btn hoca-cap-btn' + act + '" data-hoca-cap="' + cap + '">' +
        fmtInt(Number(cap)) + " kişi/COW</button>";
    }).join("");

    // SVG çift çubuk grafik (4 ilçe: şebeke kaybını bilen vs nüfus odaklı)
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

    // G41 birleşik bütçe (40 M TL, 3.500 kişi/COW, r=4,5 [VARSAYIM]) özet tablosu
    var g41Html = "";
    if (g41.ilceler_40m) {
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
      g41Html =
        '<div class="table-caption" style="margin-top:6px;">Ortak Bütçede Jeneratör–COW Karışımı (40 M TL · 3.500 kişi/COW [VARSAYIM])</div>' +
        '<table class="data-table">' +
          '<thead><tr><th>İlçe</th><th class="num">Önerilen Karışım</th><th class="num">Ayrı 50/50\'ye göre</th></tr></thead>' +
          "<tbody>" + g41Rows + "</tbody>" +
        "</table>" +
        '<div class="hoca-src-row">Kaynaklar: <code>' + esc(g38.kaynak || "g38_ozet.csv") + "</code> · <code>" + esc(g41.kaynak || "g41_ozet.json") + "</code></div>";
    }

    var activeRow = rows.find(function (r) { return r.slug === activeSlug; }) || rows[0];
    body.innerHTML =
      '<div class="card-note" style="margin-top:0;">' +
        "Bir COW <b>1.700 kişiye</b> hizmet verirse dört ilçede kayıp nüfusun yarısına ulaşmak için toplam <b>" + fmtInt(tot["1700"]) + " COW</b> gerekiyor " +
        "(3.500 kişide <b>" + fmtInt(tot["3500"]) + "</b>, 8.000 kişide <b>" + fmtInt(tot["8000"]) + "</b>). " +
        "Bakırköy'de (1.700 kişi) şebeke kaybını bilen plan <b>" + fmtCowVal(bk17.bilen) + "</b>, nüfus odaklı plan <b>" + fmtCowVal(bk17.nufus) + "</b> COW istiyor. " +
        "<b>" + esc(activeName) + "</b> (" + fmtInt(Number(selectedCap)) + " kişi/COW): bilen <b>" + esc(fmtCowVal(activeRow.bilenRaw)) +
        "</b> vs nüfus <b>" + esc(fmtCowVal(activeRow.nufusRaw)) + "</b>." +
      "</div>" +
      '<div class="hoca-cap-row"><span class="mc-sub">COW kapasitesi:</span> ' + capBtns + "</div>" +
      '<div class="chart-wrap">' + svg.join("") + "</div>" +
      g41Html;

    body.querySelectorAll("[data-hoca-cap]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedCap = btn.getAttribute("data-hoca-cap") || "1700";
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
          fmtInt(actKs[0]) + "–" + fmtInt(actKs[1]) + '</div><div class="sub">kişi-saat bağlantı kazancı</div></div>' +
      "</div>" +
      '<table class="data-table">' +
        '<thead><tr><th>İlçe</th><th class="num">10 COW (kişi-saat/yıl)</th><th class="num">Yerleşim farkı (1.700)</th></tr></thead>' +
        "<tbody>" + rowsHtml + "</tbody>" +
      "</table>" +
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

    if (srcEl) srcEl.textContent = g46.kaynak || "g46_ozet.json";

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

    body.innerHTML =
      '<div class="card-note" style="margin-top:0;">' +
        "COW yerleri yalnız <b>olası</b> depreme göre seçilirse kötü depremde <b>1–8 puan</b>, yalnız <b>en kötü</b> duruma göre seçilirse sık depremde <b>10–50 puan</b> kayıp oluyor. " +
        "Dört durumu birlikte gözeten <b>sağlam plan</b>, tüm ilçelerde en kötü kaybı <b>0–3,4 puanda</b> tutuyor." +
      "</div>" +
      '<div class="chart-wrap">' + svg.join("") + "</div>" +
      '<div class="quick-plan-strip">' + allPills + "</div>" +
      '<div class="hoca-src-row">Kaynak: <code>' + esc(g46.kaynak || "g46_ozet.json") + "</code></div>";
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

  renderAllHocaCards();
  window.__HOCA_CARDS = { renderAll: renderAllHocaCards };
})();
