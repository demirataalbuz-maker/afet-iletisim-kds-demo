/* Doğrulama Sayfası (site/dogrulama.html)
 * Tüm sayıları window.__HOCA_OZET, window.__DOGRULAMA_OZET ve window.SIM_BACKTEST
 * paketlerinden okur; elle sabit sonuç yazmaz.
 */
(function () {
  "use strict";

  var O = window.ORTAK;
  if (!O) return;

  O.renderTopBar(
    document.getElementById("ortakTopBar"),
    "dogrulama",
    "Neyi test ettik, ne tuttu, ne tutmadı · 6 Şubat kör testleri, Adıyaman, G47 uydu ve simülatör"
  );

  O.renderWarnBox(
    document.getElementById("topWarnStrip"),
    "Doğrulama İlkesi: Tutan sonuçlar kadar başarısız çıkan denemeler de olduğu gibi raporlanır. AUC 0,50 yazı-tura, 1,00 kusursuz sıralamadır (doğruluk yüzdesi değildir). Baz istasyonu sahaları SENTETİK, maliyetler VARSAYIM değerleridir.",
    true
  );

  O.renderLimitsBox(document.getElementById("limitsContainer"));
  O.renderGlossary(document.getElementById("glossaryContainer"));

  var ozet = window.__HOCA_OZET || {};
  var dog = window.__DOGRULAMA_OZET || {};
  var simBt = window.SIM_BACKTEST || {};

  var g47 = ozet.G47_uydu_hasar || {};
  var g41 = dog.G41_birlesik_butce || {};
  var g46b = dog.G46b_kademeli_butce || {};
  var s6Bina = dog.subat6_bina_hasari || {};
  var s6Yol = dog.subat6_yol_kapanma || {};
  var s6Tah = dog.subat6_tahliye_ve_cow || {};
  var adiyaman = (dog.adiyaman_onplan_sinama || {}).veri || {};

  // ---- 1. Özet Karne Tablosu ----
  var d1 = g47.deneme1_basarisiz_auc || {};
  var d2 = g47.deneme2_xview2_yol_auc || {};
  var bRows = s6Bina.bolgeler || [];
  var bAdiyaman = bRows.find(function (r) { return r.bolge_key === "adiyaman_aoi02"; }) || {};
  var bIslahiye = bRows.find(function (r) { return r.bolge_key === "islahiye_aoi10"; }) || {};
  var bOsmaniye = bRows.find(function (r) { return r.bolge_key === "osmaniye_aoi06"; }) || {};

  var yRows = s6Yol.bolgeler || [];
  var b3Vals = yRows.map(function (r) { return Number(r.b3_stage2_auc); }).filter(isFinite);
  var b3Min = b3Vals.length ? Math.min.apply(null, b3Vals) : null;
  var b3Max = b3Vals.length ? Math.max.apply(null, b3Vals) : null;
  var b2Vals = yRows.map(function (r) { return Number(r.b2_ust_sinir_auc); }).filter(isFinite);
  var b2Min = b2Vals.length ? Math.min.apply(null, b2Vals) : null;
  var b2Max = b2Vals.length ? Math.max.apply(null, b2Vals) : null;

  var adyDay10 = (((adiyaman.yontemler || {}).dayanikli || {})["10"] || {}).hasarli_bina_kapsama;
  var adyAlan10 = (((adiyaman.yontemler || {}).saf_alan || {})["10"] || {}).hasarli_bina_kapsama;

  var g41Diffs40 = Object.keys(g41.ilceler_40m || {}).map(function (slug) {
    return Number((g41.ilceler_40m[slug] || {}).fark_ayri_50_50_pct);
  }).filter(isFinite);
  var g41Min40 = g41Diffs40.length ? Math.round(Math.min.apply(null, g41Diffs40)) : null;
  var g41Max40 = g41Diffs40.length ? Math.round(Math.max.apply(null, g41Diffs40)) : null;

  var karneRows = [
    {
      test: "6 Şubat bina hasarı kör testleri",
      durum: '<span class="status-badge status-badge--warn">Kısmi</span>',
      tuttu: "Adıyaman'da uydu yokken bile çalıştı (AUC " + O.fmtDec(bAdiyaman.stage0_auc, 2) + "); uydu eklenince İslahiye (" + O.fmtDec(bIslahiye.stage2_auc, 2) + ") ve Osmaniye'de (" + O.fmtDec(bOsmaniye.stage2_auc, 2) + ") anlamlı artış oldu.",
      tutmadi: "Uydu olmadan (Stage 0) İslahiye (" + O.fmtDec(bIslahiye.stage0_auc, 2) + ") ve Osmaniye (" + O.fmtDec(bOsmaniye.stage0_auc, 2) + ") yazı-tura düzeyinde kaldı.",
      kaynak: s6Bina.kaynak || "stepE2_fifth_region_report.json"
    },
    {
      test: "6 Şubat yol kapanma modeli (B2/B3)",
      durum: '<span class="status-badge status-badge--warn">Orta</span>',
      tuttu: "Gerçek bina hasarı bilindiğinde geometri tavanı yüksek (AUC " + O.fmtDec(b2Min, 2) + "–" + O.fmtDec(b2Max, 2) + "); olasılıksal rota kamp erişimini tüm bölgelerde artırdı.",
      tutmadi: "Operasyonel uçtan uca tahmin (tahmini bina hasarıyla) orta düzeyde kaldı: araç AUC " + O.fmtDec(b3Min, 2) + "–" + O.fmtDec(b3Max, 2) + ".",
      kaynak: "stepB2_k_calibration.json · stepB3_road_closure_prob.json"
    },
    {
      test: "Adıyaman deprem öncesi saha sınaması (EMSR648)",
      durum: '<span class="status-badge status-badge--warn">Sınırlı</span>',
      tuttu: "Talebi gözeten yerleşim 10 COW'da hasarlı binaların " + O.fmtPct(adyDay10, 1) + "'ini kapsadı (büyük alan seçimi " + O.fmtPct(adyAlan10, 1) + ").",
      tutmadi: "Model yol kapanmasını gözlenenin altında tahmin etti (" + O.fmtPct(adiyaman.model_kapanma_km_payi, 1) + " vs " + O.fmtPct(adiyaman.gozlenen_kapanma_km_payi_emsr_parca, 1) + "); dayanıklı ve saf kapsama aynı noktaları seçtiği için fark sınanamadı.",
      kaynak: (dog.adiyaman_onplan_sinama || {}).kaynak || "dogrulama.json"
    },
    {
      test: "Uydu görüntüsünden hasar — 1. deneme (modelsiz)",
      durum: '<span class="status-badge status-badge--fail">Başarısız</span>',
      tuttu: "Otomatik Maxar indirme, hizalama ve blok bootstrap değerlendirme hattı kuruldu.",
      tutmadi: "Basit görüntü farkı ve doku özellikleri yazı-turadan farksız kaldı: K.Maraş doğu kör AUC " + O.fmtDec(d1.kmaras_dogu_kor, 2) + ", batı " + O.fmtDec(d1.kmaras_bati_gelistirme, 2) + ", Adıyaman " + O.fmtDec(d1.adiyaman_kor, 2) + " (araç/gölge/ağaç enkaz sanıldı).",
      kaynak: "yigit/g47/outputs/g47_sonuc.json"
    },
    {
      test: "Uydu görüntüsünden hasar — 2. deneme (hazır xView2)",
      durum: '<span class="status-badge status-badge--ok">Umut verici</span>',
      tuttu: "Hiç bakılmamış K.Maraş doğu yarısında (kör) yol kapanması AUC " + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + ", bina hasarı AUC " + O.fmtDec(g47.deneme2_xview2_bina_auc, 2) + ".",
      tutmadi: "Yalnız K.Maraş'ta tek görüntü çiftiyle denendi; Adıyaman kör testi yapılmadı. Ağırlıklar ticari olmayan lisanslı.",
      kaynak: "yigit/g47/outputs/g47_xview2_sonuc.json"
    },
    {
      test: "Birleşik bütçe (jeneratör + COW) dış-örnek testi",
      durum: '<span class="status-badge status-badge--ok">Doğrulandı</span>',
      tuttu: O.fmtInt(g41.en_iyi_tekil_gecme_veya_esit) + " / " + O.fmtInt(g41.toplam_konfigurasyon) + " (" + O.fmtPct(g41.en_iyi_tekil_gecme_oran, 1) + ") koşulda en iyi tekil stratejiyi geçti/eşitledi; 40 M TL bütçede ayrı 50/50 plana göre %" + O.fmtInt(g41Min40) + "–" + O.fmtInt(g41Max40) + " daha fazla kişiye hizmet (tüm " + O.fmtInt(g41.toplam_konfigurasyon) + " ayarda medyan +%" + O.fmtDec(g41.ayri_50_50_medyan_pct, 1) + ", küçük bütçeler oranı büyütüyor).",
      tutmadi: "Baz istasyonları SENTETİK, birim maliyetler ve bütçeler VARSAYIM değerleridir.",
      kaynak: g41.kaynak || "g41_ozet.json"
    },
    {
      test: "Sarsıntı simülatörü 4 tarihi deprem geri testi",
      durum: '<span class="status-badge status-badge--ok">Tutarlı</span>',
      tuttu: "1999 Gölcük, 2020 Elazığ, 2020 İzmir ve 2023 Kahramanmaraş'ta ortalama |ΔMMI| = " + O.fmtDec(((simBt.summary || {}).mean_of_median_abs_delta_mmi), 2) + " (yüksek sıralama korelasyonu).",
      tutmadi: "İzmir 2020 Bayraklı alüvyon havza büyütmesi gibi yerel 3B basen etkileri 1B Vs30 denklemiyle tam yakalanmaz.",
      kaynak: simBt.source_json || "outputs/stepSIM_backtest.json"
    }
  ];

  var karneWrap = document.getElementById("karneTableWrap");
  if (karneWrap) {
    karneWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Neyi Test Ettik?</th><th>Durum</th><th>Ne Tuttu?</th><th>Ne Tutmadı / Sınır</th><th>Kaynak</th></tr></thead>' +
        '<tbody>' +
          karneRows.map(function (r) {
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(r.test) + "</b></td>" +
                "<td>" + r.durum + "</td>" +
                "<td>" + O.escapeHtml(r.tuttu) + "</td>" +
                "<td>" + O.escapeHtml(r.tutmadi) + "</td>" +
                "<td>" + O.sourceTagHtml(r.kaynak) + "</td>" +
              "</tr>"
            );
          }).join("") +
        "</tbody>" +
      "</table>";
  }

  // ---- 2. G47 Uydu Hasar SVG Grafiği ----
  var g47Box = document.getElementById("g47ChartBox");
  var g47Narr = document.getElementById("g47NarrativeBox");
  if (g47Box) {
    var bars = [
      { label: "1. Deneme · K.Maraş Batı", val: Number(d1.kmaras_bati_gelistirme), color: "#ef4444", sub: "başarısız (modelsiz)" },
      { label: "1. Deneme · K.Maraş Doğu (kör)", val: Number(d1.kmaras_dogu_kor), color: "#f97316", sub: "başarısız (yazı-tura)" },
      { label: "1. Deneme · Adıyaman (kör)", val: Number(d1.adiyaman_kor), color: "#ef4444", sub: "başarısız (modelsiz)" },
      { label: "2. Deneme xView2 · Yol k·H (kör)", val: Number(d2.S2_kH_erisim__kmaras_dogu_kor), color: "#38bdf8", sub: "K.Maraş doğu kör" },
      { label: "2. Deneme xView2 · Yol Koridor (kör)", val: Number(d2.S1_koridor__kmaras_dogu_kor), color: "#22c55e", sub: "K.Maraş doğu kör" },
      { label: "2. Deneme xView2 · Bina Hasarı", val: Number(g47.deneme2_xview2_bina_auc), color: "#22d3ee", sub: "EMSR bina noktaları" }
    ];
    var W = 540, rowH = 36, padL = 205, padR = 54, padT = 26, padB = 28;
    var H = padT + bars.length * rowH + padB;
    var plotW = W - padL - padR;

    var svg = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="G47 uydu görüntüsünden hasar AUC karşılaştırması">'];
    // Izgara ve 0,50 yazı-tura çizgisi
    [0, 0.25, 0.5, 0.75, 1.0].forEach(function (v) {
      var x = padL + v * plotW;
      var isCoin = Math.abs(v - 0.5) < 0.001;
      svg.push(
        '<line x1="' + x.toFixed(1) + '" y1="' + (padT - 6) + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB) +
        '" stroke="' + (isCoin ? "#f59e0b" : "#1e293b") + '" stroke-width="' + (isCoin ? "1.6" : "1") +
        '"' + (isCoin ? ' stroke-dasharray="4 3"' : "") + "/>"
      );
      svg.push(
        '<text x="' + x.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" fill="' +
        (isCoin ? "#fde047" : "#94a3b8") + '" font-size="9.5" font-weight="' + (isCoin ? "800" : "600") + '">' +
        O.fmtDec(v, 2) + (isCoin ? " (yazı-tura)" : "") + "</text>"
      );
    });
    svg.push('<text x="' + padL + '" y="14" fill="#cbd5e1" font-size="10.5" font-weight="700">AUC Sıralama Puanı (0,50 yazı-tura · 1,00 kusursuz)</text>');

    bars.forEach(function (b, idx) {
      var y = padT + idx * rowH + 6;
      var bw = Math.max(2, Math.min(1, isFinite(b.val) ? b.val : 0) * plotW);
      svg.push(
        '<text x="' + (padL - 8) + '" y="' + (y + 14) + '" text-anchor="end" fill="#e2e8f0" font-size="10.5" font-weight="700">' +
        O.escapeHtml(b.label) + "</text>"
      );
      svg.push(
        '<rect x="' + padL + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="19" rx="4" fill="' + b.color + '"/>'
      );
      svg.push(
        '<text x="' + (padL + bw + 6).toFixed(1) + '" y="' + (y + 13.5) + '" fill="' + b.color + '" font-size="11" font-weight="800">' +
        O.fmtDec(b.val, 2) + "</text>"
      );
    });
    svg.push("</svg>");
    g47Box.innerHTML = svg.join("");
  }

  if (g47Narr) {
    g47Narr.innerHTML =
      "<h3>Neden İki Denemeyi de Gösteriyoruz?</h3>" +
      "<p>" +
        "<b>1. Deneme (Başarısız):</b> Hazır yapay zekâ modeli kullanmadan, yalnız deprem öncesi/sonrası uydu görüntüsü farkı ve doku özellikleriyle yol kapanması tahmin edilmeye çalışıldı. " +
        "Sonuç K.Maraş doğu kör bölgesinde <b>AUC " + O.fmtDec(d1.kmaras_dogu_kor, 2) + "</b>, Adıyaman'da <b>" + O.fmtDec(d1.adiyaman_kor, 2) + "</b> çıktı — yani yazı-turadan farksızdı. " +
        "Gölge, park halindeki araçlar ve ağaçlar enkaz sanıldı." +
      "</p>" +
      "<p>" +
        "<b>2. Deneme (Umut Verici):</b> Hazır bina hasarı derin öğrenme modeli (xView2 13'lü topluluk, yeniden eğitim yok) K.Maraş 0,5 m uydu görüntüsünde çalıştırıldı. " +
        "Ayar yapılırken hiç bakılmamış K.Maraş doğu yarısında yol kapanmasında <b>AUC " + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + "</b>, " +
        "bina hasarında <b>AUC " + O.fmtDec(g47.deneme2_xview2_bina_auc, 2) + "</b> elde edildi." +
      "</p>" +
      '<div class="ortak-warn-box" role="note">' +
        '<span>&#9888;&#65039;</span>' +
        '<div><b>Açık Sınır:</b> ' + O.escapeHtml(g47.not || "Deneme 2 yalnız K.Maraş'ta; Adıyaman kör testi yapılmadı.") + '</div>' +
      "</div>" +
      '<div class="story-meta">' +
        (Array.isArray(g47.kaynak) ? g47.kaynak.map(O.sourceTagHtml).join(" ") : O.sourceTagHtml("g47_xview2_sonuc.json")) +
      "</div>";
  }

  // ---- 3. 6 Şubat Bina / Yol / Tahliye Tabloları ----
  var binaWrap = document.getElementById("subat6BinaWrap");
  if (binaWrap) {
    binaWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Bölge</th><th>Statü</th><th class="num">Uydu Öncesi (S0)</th><th class="num">Uydu Sonrası (S2)</th></tr></thead>' +
        '<tbody>' +
          bRows.map(function (r) {
            var s0Weak = Number(r.stage0_auc) < 0.56;
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(r.bolge) + "</b></td>" +
                "<td>" + O.escapeHtml(r.statu) + "</td>" +
                '<td class="num" style="color:' + (s0Weak ? "#fca5a5" : "#e2e8f0") + ';font-weight:700;">' + O.fmtDec(r.stage0_auc, 2) + "</td>" +
                '<td class="num" style="color:#86efac;font-weight:700;">' + O.fmtDec(r.stage2_auc, 2) + "</td>" +
              "</tr>"
            );
          }).join("") +
        "</tbody>" +
      "</table>";
  }
  var bNote = document.getElementById("subat6BinaNote");
  if (bNote) bNote.textContent = s6Bina.not || "";

  var yolWrap = document.getElementById("subat6YolWrap");
  if (yolWrap) {
    yolWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Bölge</th><th class="num">B2 Geometri Tavanı</th><th class="num">B3 Uçtan Uca (S0)</th><th class="num">B3 Uçtan Uca (S2)</th></tr></thead>' +
        '<tbody>' +
          yRows.map(function (r) {
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(r.bolge) + "</b></td>" +
                '<td class="num">' + O.fmtDec(r.b2_ust_sinir_auc, 2) + "</td>" +
                '<td class="num">' + O.fmtDec(r.b3_stage0_auc, 2) + "</td>" +
                '<td class="num" style="color:var(--cyan);font-weight:700;">' + O.fmtDec(r.b3_stage2_auc, 2) + "</td>" +
              "</tr>"
            );
          }).join("") +
        "</tbody>" +
      "</table>";
  }
  var yNote = document.getElementById("subat6YolNote");
  if (yNote) yNote.textContent = s6Yol.not || "";

  var tahWrap = document.getElementById("subat6TahliyeWrap");
  if (tahWrap) {
    var tRows = s6Tah.bolgeler || [];
    tahWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Bölge</th><th>Statü</th><th class="num">En Kısa Yol (Naif)</th><th class="num">Olasılıksal Rota (Stage 2)</th><th class="num">Artış</th></tr></thead>' +
        '<tbody>' +
          tRows.map(function (r) {
            var diff = Number(r.stage2_erisim_pct) - Number(r.naif_erisim_pct);
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(r.bolge) + "</b></td>" +
                "<td>" + O.escapeHtml(r.statu) + "</td>" +
                '<td class="num">%' + O.fmtDec(r.naif_erisim_pct, 1) + "</td>" +
                '<td class="num" style="color:#86efac;font-weight:700;">%' + O.fmtDec(r.stage2_erisim_pct, 1) + "</td>" +
                '<td class="num">+' + O.fmtDec(diff, 1) + " puan</td>" +
              "</tr>"
            );
          }).join("") +
        "</tbody>" +
      "</table>";
  }
  var tNote = document.getElementById("subat6TahliyeNote");
  if (tNote) tNote.textContent = s6Tah.not || "";

  // ---- 4. Adıyaman & G41 Kartları ----
  var adyCard = document.getElementById("adiyamanCard");
  if (adiyaman.bolge && adyCard) {
    var ynt = adiyaman.yontemler || {};
    var adyRows = ["3", "5", "10"].map(function (n) {
      var dRow = (ynt.dayanikli || {})[n] || {};
      var sRow = (ynt.saf_kapsama || {})[n] || {};
      var aRow = (ynt.saf_alan || {})[n] || {};
      return (
        "<tr>" +
          "<td><b>" + n + " COW</b></td>" +
          '<td class="num">' + O.fmtPct(dRow.hasarli_bina_kapsama, 1) + "</td>" +
          '<td class="num">' + O.fmtPct(sRow.hasarli_bina_kapsama, 1) + "</td>" +
          '<td class="num">' + O.fmtPct(aRow.hasarli_bina_kapsama, 1) + "</td>" +
        "</tr>"
      );
    }).join("");

    adyCard.innerHTML =
      "<h3>" + O.escapeHtml(adiyaman.bolge) + " — Mühürlü Saha Sınaması</h3>" +
      "<p>" + O.escapeHtml(adiyaman.yontem || "") + "</p>" +
      '<div class="page-table-wrap"><table class="page-table">' +
        '<thead><tr><th>Araç</th><th class="num">Dayanıklı</th><th class="num">Saf Kapsama</th><th class="num">Büyük Alan</th></tr></thead>' +
        "<tbody>" + adyRows + "</tbody>" +
      "</table></div>" +
      "<p>" + O.escapeHtml(adiyaman.sonuc_metni || "") + "</p>" +
      '<div class="story-meta">' + O.sourceTagHtml((dog.adiyaman_onplan_sinama || {}).kaynak || "dogrulama.json") + "</div>";
  }

  var g41Card = document.getElementById("g41Card");
  if (g41Card) {
    var g41Rows = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"].map(function (slug) {
      var r = (g41.ilceler_40m || {})[slug] || {};
      var gb = (g46b.ilceler || {})[slug] || {};
      return (
        "<tr>" +
          "<td><b>" + O.escapeHtml(r.ilce || slug) + "</b></td>" +
          '<td class="num">' + O.fmtInt(r.ort_jen) + "J + " + O.fmtInt(r.ort_cow) + "C</td>" +
          '<td class="num" style="color:#86efac;font-weight:700;">+%' + O.fmtDec(r.fark_ayri_50_50_pct, 1) + "</td>" +
          '<td class="num">' + O.fmtPct(gb.depo1_hepsi_erisim, 0) + " → " + O.fmtPct(gb.depo3_hepsi_erisim, 0) + "</td>" +
        "</tr>"
      );
    }).join("");

    g41Card.innerHTML =
      "<h3>Birleşik Bütçe (G41) &amp; Kademeli Depo Erişimi (G46b)</h3>" +
      "<p>" +
        "Dış-örnek sınamasında (<b>" + O.fmtInt(g41.toplam_konfigurasyon) + "</b> koşul) ortak jeneratör–COW bütçesi " +
        "<b>" + O.fmtPct(g41.en_iyi_tekil_gecme_oran, 1) + "</b> oranında en iyi tekil stratejiyi geçti/eşitledi. " +
        "Aşağıda 40 M TL [VARSAYIM] örnek karışımı ve en kötü kademede 1→3 depo ile hedef erişimi görülüyor:" +
      "</p>" +
      '<div class="page-table-wrap"><table class="page-table">' +
        '<thead><tr><th>İlçe</th><th class="num">Karışım (40M)</th><th class="num">vs 50/50</th><th class="num">1→3 Depo Erişim</th></tr></thead>' +
        "<tbody>" + g41Rows + "</tbody>" +
      "</table></div>" +
      '<div class="story-meta">' +
        O.sourceTagHtml(g41.kaynak || "g41_ozet.json") +
        O.sourceTagHtml(g46b.kaynak || "g46b_ozet.json") +
      "</div>";
  }

  // ---- 5. Simülatör 4 Tarihi Deprem Geri Testi ----
  var simWrap = document.getElementById("simBacktestWrap");
  if (simWrap && Array.isArray(simBt.events)) {
    simWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Tarihi Deprem</th><th>Büyüklük</th><th class="num">Medyan |ln PGA|</th><th class="num">Medyan |ΔMMI|</th><th class="num">Sıralama (ρ)</th><th>Not</th></tr></thead>' +
        '<tbody>' +
          simBt.events.map(function (ev) {
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(ev.label) + "</b><br/><small style=\"color:var(--muted);\">" + O.escapeHtml(ev.date) + "</small></td>" +
                "<td>" + O.escapeHtml(ev.display_mag) + "</td>" +
                '<td class="num">' + O.fmtDec(ev.median_abs_ln_pga, 2) + "</td>" +
                '<td class="num">' + O.fmtDec(ev.median_abs_delta_mmi, 2) + "</td>" +
                '<td class="num" style="color:#86efac;font-weight:700;">' + O.fmtDec(ev.spearman_rho_pga, 3) + "</td>" +
                "<td>" + O.escapeHtml(ev.note || "") + "</td>" +
              "</tr>"
            );
          }).join("") +
        "</tbody>" +
      "</table>";
  }
})();
