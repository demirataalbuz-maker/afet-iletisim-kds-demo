/* Giriş Sayfası (site/index.html) — Sinyal-0 genel bakış dinamik içerik bağlayıcı.
 * Tüm sayılar manifest.js, ozet_sonuclar.js ve dogrulama_ozet.js
 * paketlerinden okunur; elle yazılmış sabit sonuç yoktur.
 */
(function () {
  "use strict";

  var O = window.ORTAK;
  if (!O) return;

  O.renderTopBar(
    document.getElementById("ortakTopBar"),
    "giris",
    "Deprem öncesi şebeke dayanıklılık platformu · İstanbul 4 ilçe ve 6 Şubat doğrulaması"
  );

  O.renderWarnBox(
    document.getElementById("topWarnStrip"),
    "Karar Destek Prototipi: Gerçek operatör baz istasyonu verisi yoktur; baz istasyonu konumları SENTETİK, bina hasarı ve elektrik kesintileri olasılık tahmini / VARSAYIM modelidir.",
    true
  );

  O.renderLimitsBox(document.getElementById("limitsContainer"));
  O.renderGlossary(document.getElementById("glossaryContainer"));

  var manifest = window.__IST_MANIFEST || {};
  var ozet = window.__HOCA_OZET || {};
  var dog = window.__DOGRULAMA_OZET || {};

  // Sorun kartı alt özet istatistikleri (manifest.js'ten)
  var ilceler = manifest.ilceler || [];
  if (ilceler.length) {
    var topBina = 0, topYol = 0, topAday = 0;
    ilceler.forEach(function (d) {
      var s = d.sayilar || {};
      topBina += Number(s.bina) || 0;
      topYol += Number(s.yol) || 0;
      topAday += Number(s.aday) || 0;
    });
    var elSorun = document.getElementById("sorunStats");
    if (elSorun) {
      elSorun.innerHTML =
        O.sourceTagHtml("manifest.js") +
        " <span><b>" + ilceler.length + " ilçe</b> · <b>" + O.fmtInt(topBina) +
        "</b> bina · <b>" + O.fmtInt(topYol) + "</b> yol parçası · <b>" +
        O.fmtInt(topAday) + "</b> aday alan</span>";
    }
  }

  // 3 Ana Sonuç kartları (G38+G41, G44+G46, G47+Doğrulama)
  var grid = document.getElementById("anaSonuclarGrid");
  if (!grid) return;

  var g38 = ozet.G38_kac_cow || {};
  var g44 = ozet.G44_yillik_fayda || {};
  var g46 = ozet.G46_saglam_plan || {};
  var g47 = ozet.G47_uydu_hasar || {};
  var g41 = dog.G41_birlesik_butce || {};

  var tot1700 = (g38.dort_ilce_toplam_bilen || {})["1700"];
  var tot3500 = (g38.dort_ilce_toplam_bilen || {})["3500"];
  var tot8000 = (g38.dort_ilce_toplam_bilen || {})["8000"];
  var bk1700 = ((g38.ilceler || {})["Bakırköy"] || {})["1700"] || {};

  var tekAr = g44.tekrarlanma_yil_aralik || [null, null];
  var kisiAr = [];
  Object.keys(g44.ilceler || {}).forEach(function (ad) {
    var ar = (g44.ilceler[ad] || {}).cow10_kisi_saat_yil;
    if (Array.isArray(ar) && ar.length === 2) {
      kisiAr.push(ar[0], ar[1]);
    }
  });
  var minKs = kisiAr.length ? Math.min.apply(null, kisiAr) : null;
  var maxKs = kisiAr.length ? Math.max.apply(null, kisiAr) : null;

  var sagVals = [];
  var tekKademeVals = [];
  Object.keys(g46.ilceler || {}).forEach(function (ad) {
    var rec = g46.ilceler[ad] || {};
    var sv = Number(rec.saglam);
    if (isFinite(sv)) sagVals.push(sv);
    ["olasi", "kotu", "cok_kotu", "hepsi"].forEach(function (k) {
      var v = Number(rec[k]);
      if (isFinite(v)) tekKademeVals.push(v);
    });
  });
  var maxSag = sagVals.length ? Math.max.apply(null, sagVals) : null;
  var maxTekKademe = tekKademeVals.length ? Math.max.apply(null, tekKademeVals) : null;
  var g46Ayar = g46.ayar || "e0275_k8000";
  var g46HazusMax = Number((dog.G46b_kademeli_butce || {}).g46_hazus_maks_pismanlik);

  var d1 = g47.deneme1_basarisiz_auc || {};
  var d2 = g47.deneme2_xview2_yol_auc || {};
  var d1Min = Math.min(Number(d1.kmaras_bati_gelistirme), Number(d1.kmaras_dogu_kor), Number(d1.adiyaman_kor));
  var d1Max = Math.max(Number(d1.kmaras_bati_gelistirme), Number(d1.kmaras_dogu_kor), Number(d1.adiyaman_kor));

  var bkG41 = (g41.ilceler_40m || {}).bakirkoy || {};
  var g41Diffs40 = Object.keys(g41.ilceler_40m || {}).map(function (slug) {
    return Number((g41.ilceler_40m[slug] || {}).fark_ayri_50_50_pct);
  }).filter(isFinite);
  var g41Min40 = g41Diffs40.length ? Math.round(Math.min.apply(null, g41Diffs40)) : null;
  var g41Max40 = g41Diffs40.length ? Math.round(Math.max.apply(null, g41Diffs40)) : null;

  grid.innerHTML =
    // Kart 1: Kaç COW ve Hangi Karışım?
    '<article class="story-card">' +
      '<h3>1) Kaç COW ve Hangi Karışım?</h3>' +
      '<div class="story-num">' + O.fmtInt(tot1700) + ' / ' + O.fmtInt(tot3500) + ' / ' + O.fmtInt(tot8000) + ' COW</div>' +
      '<p>' +
        'Dört ilçede bağlantısı kopan nüfusun yarısına ulaşmak için COW kapasitesi 1.700 / 3.500 / 8.000 kişi ' +
        'olduğunda toplam <b>' + O.fmtInt(tot1700) + ' / ' + O.fmtInt(tot3500) + ' / ' + O.fmtInt(tot8000) + '</b> araç gerekiyor. ' +
        'Bakırköy\'de (1.700 kişi) şebeke kaybını bilen plan <b>' + O.fmtInt(bk1700.bilen) + '</b>, nüfus odaklı plan <b>' + O.fmtInt(bk1700.nufus) + '</b> COW istiyor. ' +
        '40 M TL bütçede [VARSAYIM] ayrı plana göre <b>%' + O.fmtInt(g41Min40) + '–' + O.fmtInt(g41Max40) + ' daha fazla kişiye hizmet</b> veriyor ' +
        '(Bakırköy: <b>' + O.fmtInt(bkG41.ort_jen) + ' jen. + ' + O.fmtInt(bkG41.ort_cow) + ' COW</b>).' +
      '</p>' +
      '<div class="story-meta">' +
        O.sourceTagHtml(g38.kaynak || "g38_ozet.csv") +
        O.sourceTagHtml(g41.kaynak || "g41_ozet.json") +
      '</div>' +
    '</article>' +

    // Kart 2: Yılda Ne Kazandırır & Sağlam Plan
    '<article class="story-card">' +
      '<h3>2) Yılda Ne Kazandırır &amp; Kötü Depreme Hazır Plan</h3>' +
      '<div class="story-num story-num--green">' + O.fmtInt(minKs) + ' – ' + O.fmtInt(maxKs) + ' kişi-saat/yıl</div>' +
      '<p>' +
        'Bu büyüklükte bir İstanbul depremi ortalama <b>' + O.fmtDec(tekAr[0], 1) + '–' + O.fmtDec(tekAr[1], 1) + ' yılda bir</b> bekleniyor. ' +
        '10 COW ilçe başına yılda ortalama <b>' + O.fmtInt(minKs) + '–' + O.fmtInt(maxKs) + ' kişi-saat</b> bağlantı kazandırıyor. ' +
        'Dört şiddet kademesini birlikte gözeten <b>sağlam plan</b> (<code>' + O.escapeHtml(g46Ayar) + '</code> koşulunda), her ilçede en kötü kaybı <b>0–' + O.fmtDec(maxSag, 2) + ' puanda</b> tutuyor ' +
        '(yalnız tek kademeye bakıldığında kayıp <b>' + O.fmtDec(maxTekKademe, 1) + ' puana</b> çıkabiliyor' +
        (isFinite(g46HazusMax) ? '; <code>hazus_k3500</code> koşulunda kapasite sınırı nedeniyle fark ≤' + O.fmtDec(g46HazusMax, 2) + ' p' : '') + ').' +
      '</p>' +
      '<div class="story-meta">' +
        O.sourceTagHtml(g44.kaynak || "g44_sonuc.json") +
        O.sourceTagHtml(g46.kaynak || "g46_ozet.json") +
      '</div>' +
    '</article>' +

    // Kart 3: 6 Şubat Doğrulaması & Uydu Denemeleri
    '<article class="story-card">' +
      '<h3>3) Neyi Test Ettik: Ne Tuttu, Ne Tutmadı?</h3>' +
      '<div class="story-num story-num--amber">AUC ' + O.fmtDec(d1Min, 2) + '–' + O.fmtDec(d1Max, 2) + ' → ' + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + '</div>' +
      '<p>' +
        '6 Şubat uydu görüntüsünden hasar tespitinde <b>1. deneme başarısız oldu</b> (AUC ' + O.fmtDec(d1Min, 2) + '–' + O.fmtDec(d1Max, 2) + ', yazı-tura düzeyi). ' +
        'Hazır derin öğrenme modeliyle <b>2. deneme</b> hiç bakılmamış K.Maraş doğu yarısında yol kapanmasında <b>AUC ' + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + '</b> (kör test); ' +
        'K.Maraş geneli EMSR bina noktalarında ise sıfır-atış bina hasarında <b>AUC ' + O.fmtDec(g47.deneme2_xview2_bina_auc, 2) + '</b> verdi ' +
        '(sınır: yalnız K.Maraş, Adıyaman kör testi yapılmadı; ticari olmayan Ar-Ge ağırlıkları). ' +
        'Tutan ve tutmayan tüm testler ayrı Doğrulama sayfasında.' +
      '</p>' +
      '<div class="story-meta">' +
        O.sourceTagHtml("g47_xview2_sonuc.json") +
        '<a href="dogrulama.html" style="color:var(--cyan);font-weight:700;text-decoration:none;">Doğrulama karnesi →</a>' +
      '</div>' +
    '</article>';
})();
