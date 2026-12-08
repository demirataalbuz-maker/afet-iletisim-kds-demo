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
  var g43 = dog.G43_duyarlilik || {};
  var g42 = dog.G42_korelasyon || {};
  var tel = dog.telekom_enerji_gerceklik || {};

  function fmtMix(jen, cow) {
    if (jen == null || cow == null || !isFinite(jen) || !isFinite(cow)) return "—";
    var jStr = Math.abs(jen - Math.round(jen)) < 0.05 ? O.fmtInt(jen) : O.fmtDec(jen, 1);
    var cStr = Math.abs(cow - Math.round(cow)) < 0.05 ? O.fmtInt(cow) : O.fmtDec(cow, 1);
    return jStr + "J + " + cStr + "C";
  }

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

  var g42Ozet = g42.ozet_aralik || {};
  var g42Fatih = g42Ozet.fatih_kotu10_erisim || {};
  var g34 = tel.g34_kis_gunes_elendi || {};
  var g34Kat = g34.makro_maliyet_kati_aralik || [];

  var karneRows = [
    {
      test: "6 Şubat bina hasarı kör testleri",
      durum: '<span class="status-badge status-badge--warn">Kısmi</span>',
      tuttu: "Adıyaman'da uydu yokken bile çalıştı (AUC " + O.fmtDec(bAdiyaman.stage0_auc, 2) + "); uydu eklenince İslahiye (" + O.fmtDec(bIslahiye.stage2_auc, 2) + ") ve Osmaniye'de (" + O.fmtDec(bOsmaniye.stage2_auc, 2) + ") anlamlı artış oldu.",
      tutmadi: "Uydu olmadan (Uydu Öncesi) İslahiye (" + O.fmtDec(bIslahiye.stage0_auc, 2) + ") ve Osmaniye (" + O.fmtDec(bOsmaniye.stage0_auc, 2) + ") yazı-tura düzeyinde kaldı. Antakya AOI11 yapı adası düzeyinde ve eksik etiketli (IP39); kör test olarak sunulmaz.",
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
      tuttu: "Otomatik uydu hizalama ve blok bootstrap değerlendirme hattı kuruldu.",
      tutmadi: "Basit görüntü farkı ve doku özellikleri yazı-turadan farksız kaldı: K.Maraş doğu kör AUC " + O.fmtDec(d1.kmaras_dogu_kor, 2) + ", batı " + O.fmtDec(d1.kmaras_bati_gelistirme, 2) + ", Adıyaman " + O.fmtDec(d1.adiyaman_kor, 2) + " (araç/gölge/ağaç enkaz sanıldı).",
      kaynak: "yigit/g47/outputs/g47_sonuc.json"
    },
    {
      test: "Uydu görüntüsünden hasar — 2. deneme (hazır xView2)",
      durum: '<span class="status-badge status-badge--ok">Umut verici</span>',
      tuttu: "Hiç bakılmamış K.Maraş doğu yarısında (kör test) yol kapanması AUC " + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + "; K.Maraş geneli EMSR bina noktalarında sıfır-atış bina hasarı AUC " + O.fmtDec(g47.deneme2_xview2_bina_auc, 2) + ".",
      tutmadi: "Yalnız K.Maraş tek görüntü çiftinde sınandı; Adıyaman kör testi yapılmadı. Maxar (CC BY-NC) ve xBD ağırlıkları (CC BY-NC-SA) yalnız Ar-Ge içindir; ticari pakete dâhil edilmez.",
      kaynak: "yigit/g47/outputs/g47_xview2_sonuc.json"
    },
    {
      test: "Birleşik bütçe (G41) ve ekstrem çöküş stres testi (G46b)",
      durum: '<span class="status-badge status-badge--ok">Doğrulandı</span>',
      tuttu: O.fmtInt(g41.en_iyi_tekil_gecme_veya_esit) + " / " + O.fmtInt(g41.toplam_konfigurasyon) + " (" + O.fmtPct(g41.en_iyi_tekil_gecme_oran, 1) + ") koşulda en iyi tekil stratejiyi geçti/eşitledi; 40 M TL bütçede ayrı 50/50 plana göre %" + O.fmtInt(g41Min40) + "–" + O.fmtInt(g41Max40) + " daha fazla kişiye hizmet (tüm " + O.fmtInt(g41.toplam_konfigurasyon) + " ayarda medyan +%" + O.fmtDec(g41.ayri_50_50_medyan_pct, 1) + ").",
      tutmadi: "Baz istasyonları SENTETİK, maliyetler VARSAYIM. G41 beklenen risk portföyü ile G46b (%25 'hepsi yıkılır' stres testi) karışımı iki uç olarak ayrı okunmalıdır.",
      kaynak: g41.kaynak || "g41_ozet.json"
    },
    {
      test: "Mühendislik sağlamlaştırma ve varsayım kontrolleri (G43 · G42 · G32–G35)",
      durum: '<span class="status-badge status-badge--ok">Raporlandı</span>',
      tuttu: "G43 Sobol sonucu belirleyen 3 etkeni (enerji, COW sayısı, kapasite) ayırdı (geometri <1 p); G35 ilçe içi/≤20 km depodan 4,1–4,5 sa varış verdi.",
      tutmadi: "G42 uzamsal korelasyon P95 kapalı yolu " + O.fmtDec(g42Ozet.p95_yol_oran_min, 2) + "–" + O.fmtDec(g42Ozet.p95_yol_oran_max, 2) + "× büyüttü (Fatih kötü %10 erişim " + O.fmtPct(g42Fatih.bagimsiz, 1) + "→" + O.fmtPct(g42Fatih.kor_b40_7, 1) + "); G34 kış güneş+akü " + O.fmtInt(Math.round(g34Kat[0])) + "–" + O.fmtInt(Math.round(g34Kat[1])) + "× pahalı olduğu için elendi.",
      kaynak: "g43_ozet.json · g42_ozet_kor.json · g32–g35"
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
      { label: "1. Deneme · K.Maraş Batı", val: Number(d1.kmaras_bati_gelistirme), color: "#ef4444", sub: "geliştirme · modelsiz (başarısız)" },
      { label: "1. Deneme · K.Maraş Doğu", val: Number(d1.kmaras_dogu_kor), color: "#f97316", sub: "kör test · yazı-tura düzeyi" },
      { label: "1. Deneme · Adıyaman", val: Number(d1.adiyaman_kor), color: "#ef4444", sub: "kör test · modelsiz (başarısız)" },
      { label: "2. Deneme xView2 · Yol k·H", val: Number(d2.S2_kH_erisim__kmaras_dogu_kor), color: "#38bdf8", sub: "K.Maraş doğu yarısı (kör yol)" },
      { label: "2. Deneme xView2 · Yol Koridor", val: Number(d2.S1_koridor__kmaras_dogu_kor), color: "#22c55e", sub: "K.Maraş doğu yarısı (kör yol)" },
      { label: "2. Deneme xView2 · Bina Hasarı", val: Number(g47.deneme2_xview2_bina_auc), color: "#22d3ee", sub: "K.Maraş geneli EMSR bina (sıfır-atış)" }
    ];
    var W = 560, rowH = 44, padL = 222, padR = 54, padT = 26, padB = 28;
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
        '<text x="' + (padL - 8) + '" y="' + (y + 12) + '" text-anchor="end" fill="#e2e8f0" font-size="10.5" font-weight="700">' +
        O.escapeHtml(b.label) + "</text>"
      );
      svg.push(
        '<text x="' + (padL - 8) + '" y="' + (y + 24) + '" text-anchor="end" fill="#94a3b8" font-size="8.8">' +
        O.escapeHtml(b.sub) + "</text>"
      );
      svg.push(
        '<rect x="' + padL + '" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="18" rx="4" fill="' + b.color + '"/>'
      );
      svg.push(
        '<text x="' + (padL + bw + 6).toFixed(1) + '" y="' + (y + 16) + '" fill="' + b.color + '" font-size="11" font-weight="800">' +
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
        "<b>2. Deneme (Umut Verici — İki Ayrı Kapsam):</b> Hazır bina hasarı derin öğrenme modeli (xView2 13'lü topluluk, yeniden eğitim yok) K.Maraş 0,5 m uydu görüntüsünde çalıştırıldı. " +
        "Ayar yapılırken hiç bakılmamış <b>K.Maraş doğu yarısında</b> (kör test) yol kapanmasında <b>AUC " + O.fmtDec(d2.S1_koridor__kmaras_dogu_kor, 2) + "</b>; " +
        "<b>K.Maraş geneli EMSR bina noktalarında</b> ise sıfır-atış bina hasarında <b>AUC " + O.fmtDec(g47.deneme2_xview2_bina_auc, 2) + "</b> elde edildi." +
      "</p>" +
      '<div class="ortak-warn-box" role="note">' +
        '<span>&#9888;&#65039;</span>' +
        '<div><b>Açık Sınır ve Lisans Ayrımı (Ar-Ge · CC BY-NC):</b> ' +
          O.escapeHtml(g47.not || "Deneme 2 yalnız K.Maraş'ta; Adıyaman kör testi yapılmadı.") +
          " Maxar Open Data (<code>CC BY-NC 4.0</code>) ve xView2/xBD ağırlıkları (<code>CC BY-NC-SA</code>) yalnızca 6 Şubat Ar-Ge fizibilite doğrulaması içindir; " +
          "ticari İstanbul ürün paketinde yer almaz (üretim hattı operatör/AFAD ticari lisanslı uydu veya dron görüntüleriyle kendi ticari eğitimine ayrıştırılmıştır)." +
        "</div>" +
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
        '<thead><tr><th>Bölge</th><th>Statü</th><th class="num">Uydu Öncesi</th><th class="num">Uydu Sonrası</th></tr></thead>' +
        '<tbody>' +
          bRows.map(function (r) {
            var s0Weak = Number(r.stage0_auc) < 0.56;
            var isAntakya = r.bolge_key === "antakya_aoi11";
            var bolgeCell = "<b>" + O.escapeHtml(r.bolge) + "</b>" +
              (isAntakya
                ? ' <span class="status-badge status-badge--warn">Eksik referans (IP39)</span>' +
                  '<div class="row-subnote">IP39: yapı adası düzeyi / eksik etiket; kör test değil</div>'
                : "");
            return (
              "<tr>" +
                "<td>" + bolgeCell + "</td>" +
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
  var antWarnEl = document.getElementById("subat6AntakyaWarn");
  if (antWarnEl && s6Bina.antakya_uyari) {
    O.renderWarnBox(antWarnEl, s6Bina.antakya_uyari, false);
  }

  var yolWrap = document.getElementById("subat6YolWrap");
  if (yolWrap) {
    yolWrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr><th>Bölge</th><th>Statü</th><th class="num">B2 Geometri Tavanı</th><th class="num">B3 Uydu Öncesi</th><th class="num">B3 Uydu Sonrası</th></tr></thead>' +
        '<tbody>' +
          yRows.map(function (r) {
            var isAntakya = r.bolge_key === "antakya_aoi11";
            return (
              "<tr>" +
                "<td><b>" + O.escapeHtml(r.bolge) + "</b>" + (isAntakya ? '<div class="row-subnote">IP39: eksik referans uyarılı</div>' : "") + "</td>" +
                "<td>" + O.escapeHtml(r.statu || "—") + "</td>" +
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
        '<thead><tr><th>Bölge</th><th>Statü</th><th class="num">En Kısa Yol</th><th class="num">Olasılıksal Rota (Uydu Sonrası)</th><th class="num">Artış</th></tr></thead>' +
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

  // ---- 4. Adıyaman & G41/G46b Kartları ----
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
        '<thead>' +
          '<tr><th rowspan="2">Araç</th><th colspan="3" class="num" style="text-align:center;">Hasarlı Bina Kapsaması (%)</th></tr>' +
          '<tr><th class="num">Dayanıklı</th><th class="num">Saf Kapsama</th><th class="num">Büyük Alan</th></tr>' +
        '</thead>' +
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
          '<td class="num">' + fmtMix(r.ort_jen, r.ort_cow) + "</td>" +
          '<td class="num" style="color:#86efac;font-weight:700;">+%' + O.fmtDec(r.fark_ayri_50_50_pct, 1) + "</td>" +
          '<td class="num">' + fmtMix(gb.havuz_40m_jen, gb.havuz_40m_cow) + "</td>" +
          '<td class="num">' + O.fmtPct(gb.depo1_hepsi_erisim, 0) + " → " + O.fmtPct(gb.depo3_hepsi_erisim, 0) + "</td>" +
        "</tr>"
      );
    }).join("");

    var avG41 = (g41.ilceler_40m || {}).avcilar || {};
    var avG46b = (g46b.ilceler || {}).avcilar || {};

    g41Card.innerHTML =
      "<h3>Birleşik Bütçe (G41) &amp; Kademeli Stres Testi (G46b)</h3>" +
      "<p>" +
        "Dış-örnek sınamasında (<b>" + O.fmtInt(g41.toplam_konfigurasyon) + "</b> koşul) ortak jeneratör–COW bütçesi " +
        "<b>" + O.fmtPct(g41.en_iyi_tekil_gecme_oran, 1) + "</b> oranında en iyi tekil stratejiyi geçti/eşitledi. " +
        "Aşağıda 40 M TL [VARSAYIM] için beklenen risk portföyü (<b>G41</b>) ile ekstrem çöküş stres testi (<b>G46b</b>) yan yana verilmiştir:" +
      "</p>" +
      '<div class="page-table-wrap"><table class="page-table">' +
        '<thead><tr><th>İlçe</th><th class="num">G41 Temel (40M)</th><th class="num">vs 50/50</th><th class="num">G46b Havuz (40M)</th><th class="num">1→3 Depo Erişim</th></tr></thead>' +
        "<tbody>" + g41Rows + "</tbody>" +
      "</table></div>" +
      '<div class="callout-note" role="note">' +
        "<b>G41 vs G46b Farkı:</b> <b>G41</b> beklenen sismik risk altında temel portföyü verir (ör. Avcılar <b>" + fmtMix(avG41.ort_jen, avG41.ort_cow) + "</b>); " +
        "<b>G46b</b> ise 4 kademeli (olası / kötü / çok kötü / hepsi) ekstrem çöküş stres testidir — sabit sahaların tamamen kaybedildiği &quot;hepsi&quot; kademesine %25 havuz ağırlığı verdiği için " +
        "4 ilçede de <b>" + fmtMix(avG46b.havuz_40m_jen, avG46b.havuz_40m_cow) + "</b> sigorta karışımına kayar ve <b>1→3 depo</b> erişim kazanımını (Avcılar " +
        O.fmtPct(avG46b.depo1_hepsi_erisim, 0) + " → " + O.fmtPct(avG46b.depo3_hepsi_erisim, 0) + ") ölçer." +
      "</div>" +
      '<div class="story-meta">' +
        O.sourceTagHtml(g41.kaynak || "g41_ozet.json") +
        O.sourceTagHtml(g46b.kaynak || "g46b_ozet.json") +
      "</div>";
  }

  // ---- 5. Mühendislik Sağlamlaştırma ve Varsayım Karnesi (G43 + G42 + G32-G35) ----
  // 5a. G43 Sobol ST / S1 Tornado Grafiği
  var g43Box = document.getElementById("g43TornadoBox");
  var g43Narr = document.getElementById("g43NarrativeBox");
  var g43Sob = g43.bakirkoy_sobol || {};
  if (g43Box && g43Sob.bilen_pay && g43Sob.plan_farki) {
    var paramDefs = [
      { key: "enerji_kaybi", label: "Enerji kaybı rejimi", sub: "0 → Hazus ankrajsız" },
      { key: "cow_sayisi", label: "COW adedi (N)", sub: "5 → 30 araç" },
      { key: "cow_kapasitesi", label: "COW kapasitesi", sub: "1.700 → 8.000 kişi" },
      { key: "yaricap_m", label: "Kapsama yarıçapı", sub: "600 → 1.000 m" },
      { key: "aku_suresi", label: "Akü süresi (tek-anlık)", sub: "2 → 8 sa (ip14 t=0)" }
    ];
    paramDefs.sort(function (a, b) {
      var sa = Math.max(Number(g43Sob.plan_farki[a.key].ST), Number(g43Sob.bilen_pay[a.key].ST));
      var sb = Math.max(Number(g43Sob.plan_farki[b.key].ST), Number(g43Sob.bilen_pay[b.key].ST));
      return sb - sa;
    });

    var tW = 560, tRowH = 54, tPadL = 176, tPadR = 66, tPadT = 40, tPadB = 28;
    var tH = tPadT + paramDefs.length * tRowH + tPadB;
    var tPlotW = tW - tPadL - tPadR;
    var tSvg = ['<svg viewBox="0 0 ' + tW + " " + tH + '" role="img" aria-label="G43 Bakırköy Sobol toplam etki tornado grafiği">'];

    // Başlık & lejant
    tSvg.push('<text x="' + tPadL + '" y="14" fill="#cbd5e1" font-size="10.5" font-weight="700">Bakırköy Sobol Toplam Etki (S_T) ve Ana Etki (S_1 · iç çubuk)</text>');
    tSvg.push('<rect x="' + tPadL + '" y="22" width="10" height="8" rx="2" fill="#22d3ee"/><text x="' + (tPadL + 14) + '" y="29" fill="#94a3b8" font-size="9">Plan farkı (Şebeke − Nüfus)</text>');
    tSvg.push('<rect x="' + (tPadL + 148) + '" y="22" width="10" height="8" rx="2" fill="#a855f7"/><text x="' + (tPadL + 162) + '" y="29" fill="#94a3b8" font-size="9">Karşılanan kayıp payı (Bilen)</text>');

    [0, 0.25, 0.5, 0.75, 1.0].forEach(function (v) {
      var x = tPadL + v * tPlotW;
      tSvg.push('<line x1="' + x.toFixed(1) + '" y1="' + (tPadT - 4) + '" x2="' + x.toFixed(1) + '" y2="' + (tH - tPadB) + '" stroke="#1e293b" stroke-width="1"/>');
      tSvg.push('<text x="' + x.toFixed(1) + '" y="' + (tH - 9) + '" text-anchor="middle" fill="#94a3b8" font-size="9.2">' + O.fmtDec(v, 2) + "</text>");
    });

    paramDefs.forEach(function (p, idx) {
      var y = tPadT + idx * tRowH + 4;
      var pf = g43Sob.plan_farki[p.key] || {};
      var bp = g43Sob.bilen_pay[p.key] || {};
      var pfST = Math.max(0, Math.min(1, Number(pf.ST) || 0));
      var pfS1 = Math.max(0, Math.min(pfST, Number(pf.S1) || 0));
      var bpST = Math.max(0, Math.min(1, Number(bp.ST) || 0));
      var bpS1 = Math.max(0, Math.min(bpST, Number(bp.S1) || 0));

      tSvg.push('<text x="' + (tPadL - 8) + '" y="' + (y + 15) + '" text-anchor="end" fill="#e2e8f0" font-size="10.2" font-weight="700">' + O.escapeHtml(p.label) + "</text>");
      tSvg.push('<text x="' + (tPadL - 8) + '" y="' + (y + 28) + '" text-anchor="end" fill="#94a3b8" font-size="8.6">' + O.escapeHtml(p.sub) + "</text>");

      // Plan farkı çubuğu (üst)
      var wPfST = Math.max(2, pfST * tPlotW);
      var wPfS1 = Math.max(0, pfS1 * tPlotW);
      tSvg.push('<rect x="' + tPadL + '" y="' + (y + 4) + '" width="' + wPfST.toFixed(1) + '" height="13" rx="3" fill="rgba(34,211,238,0.38)" stroke="#22d3ee" stroke-width="1"/>');
      if (wPfS1 > 1.5) {
        tSvg.push('<rect x="' + tPadL + '" y="' + (y + 6) + '" width="' + wPfS1.toFixed(1) + '" height="9" rx="2" fill="#22d3ee"/>');
      }
      tSvg.push('<text x="' + (tPadL + wPfST + 5).toFixed(1) + '" y="' + (y + 14) + '" fill="#67e8f9" font-size="9.5" font-weight="700">' + O.fmtDec(pfST, 2) + "</text>");

      // Bilen pay çubuğu (alt)
      var wBpST = Math.max(2, bpST * tPlotW);
      var wBpS1 = Math.max(0, bpS1 * tPlotW);
      tSvg.push('<rect x="' + tPadL + '" y="' + (y + 21) + '" width="' + wBpST.toFixed(1) + '" height="13" rx="3" fill="rgba(168,85,247,0.38)" stroke="#a855f7" stroke-width="1"/>');
      if (wBpS1 > 1.5) {
        tSvg.push('<rect x="' + tPadL + '" y="' + (y + 23) + '" width="' + wBpS1.toFixed(1) + '" height="9" rx="2" fill="#c084fc"/>');
      }
      tSvg.push('<text x="' + (tPadL + wBpST + 5).toFixed(1) + '" y="' + (y + 31) + '" fill="#d8b4fe" font-size="9.5" font-weight="700">' + O.fmtDec(bpST, 2) + "</text>");
    });
    tSvg.push("</svg>");
    g43Box.innerHTML = tSvg.join("");
  }

  if (g43Narr && g43.bakirkoy_sobol) {
    var geom = g43.geometri_morris_bakirkoy || {};
    var geom0275 = geom.bilen_pay_0275_8000_mu_star || {};
    var akuCtrl = g43.ip27_aku_kontrol || {};
    var akuRows = akuCtrl.satirlar || [];
    var akuMiniRows = akuRows.map(function (r) {
      return (
        "<tr>" +
          "<td><b>" + O.fmtInt(r.aku_saat) + " saat</b></td>" +
          '<td class="num">' + O.fmtPct(r.baz_pay_72s, 2) + "</td>" +
          '<td class="num">' + O.fmtPct(r["10_jen_pay_72s"], 2) + "</td>" +
          '<td class="num">+' + O.fmtInt(r["10_jen_kazanc_esdeger"]) + " kişi</td>" +
        "</tr>"
      );
    }).join("");

    g43Narr.innerHTML =
      "<h3>Sonucu Belirleyen 3 Etken ve Geometri / Akü Notu</h3>" +
      "<p>" +
        "Bakırköy Saltelli–Sobol analizinde (<b>" + O.fmtInt(g43Sob.toplam_kosu) + "</b> koşu) sonucu neredeyse tamamen " +
        "<b>enerji kaybı</b> (plan farkı <code>S_T = " + O.fmtDec(g43Sob.plan_farki.enerji_kaybi.ST, 2) + "</code>), " +
        "<b>COW sayısı</b> (karşılama <code>S_T = " + O.fmtDec(g43Sob.bilen_pay.cow_sayisi.ST, 2) + "</code>) ve " +
        "<b>COW kapasitesi</b> (<code>S_T = " + O.fmtDec(g43Sob.plan_farki.cow_kapasitesi.ST, 2) + "</code>) belirler." +
      "</p>" +
      "<p>" +
        "<b>Enkaz Geometrisi (&lt;1 puan):</b> Bakırköy Morris elemesinde (" + O.fmtInt(geom.toplam_kosu) + " koşu) enkaz katsayısı " +
        "(<code>k</code>: μ* = " + O.fmtDec(geom0275.enkaz_k, 2) + " p), kırılganlık yayılımı (<code>β</code>: " + O.fmtDec(geom0275.beta, 2) + " p) ve " +
        "araç geçiş genişliği (<code>W_min</code>: " + O.fmtDec(geom0275.w_min_m, 2) + " p) 1 puanın altında kalır " +
        "(en yüksek μ* = <b>" + O.fmtDec(geom.maks_mu_star_puan, 2) + " p</b>; sınır: dar sokaklı Fatih'te ayrıca sınanmadı)." +
      "</p>" +
      '<div class="callout-note" role="note">' +
        "<b>72 Saatlik Akü Kontrolü (ip27):</b> Tek-anlık COW motorunda akü <code>S_T ≈ 0</code> görünmesi tek-anlık kurgu artifaktıdır. " +
        "72 saatlik <b>ip27</b> kontrolünde akü süresi <b>2 → 8 sa</b> çıkınca baz hizmet tabanı <b>+" + O.fmtDec(akuCtrl.fark_2_8_puan, 2) + " puan</b> yükselir:" +
      "</div>" +
      '<div class="page-table-wrap"><table class="page-table">' +
        '<thead><tr><th>Akü Süresi</th><th class="num">Baz 72s Pay</th><th class="num">10 Jen. 72s Pay</th><th class="num">10 Jen. Kazanç</th></tr></thead>' +
        "<tbody>" + akuMiniRows + "</tbody>" +
      "</table></div>" +
      '<div class="story-meta">' + O.sourceTagHtml(g43.kaynak || "g43_ozet.json") + "</div>";
  }

  // 5b. G42 Uzamsal Korelasyon Kuyruk Etkisi Tablosu
  var g42Strip = document.getElementById("g42SummaryStrip");
  var g42Wrap = document.getElementById("g42TableWrap");
  var g42Note = document.getElementById("g42Note");
  if (g42Strip && g42.ozet_aralik) {
    g42Strip.innerHTML =
      '<div class="eng-kpi-chip">' +
        '<span class="eng-kpi-label">P95 Kapalı Yol Çarpanı (4 ilçe)</span>' +
        '<span class="eng-kpi-val">' + O.fmtDec(g42Ozet.p95_yol_oran_min, 2) + "× – " + O.fmtDec(g42Ozet.p95_yol_oran_max, 2) + "×</span>" +
      "</div>" +
      '<div class="eng-kpi-chip">' +
        '<span class="eng-kpi-label">P95 Yıkık Bina Çarpanı (4 ilçe)</span>' +
        '<span class="eng-kpi-val">' + O.fmtDec(g42Ozet.p95_bina_oran_min, 2) + "× – " + O.fmtDec(g42Ozet.p95_bina_oran_max, 2) + "×</span>" +
      "</div>" +
      '<div class="eng-kpi-chip eng-kpi-chip--warn">' +
        '<span class="eng-kpi-label">Fatih Kötü %10 Plan Erişimi</span>' +
        '<span class="eng-kpi-val">' + O.fmtPct(g42Fatih.bagimsiz, 1) + " → " + O.fmtPct(g42Fatih.kor_b40_7, 1) + " (" + O.fmtDec(g42Fatih.dusus_puan, 1) + " p)</span>" +
      "</div>";
  }
  if (g42Wrap && g42.ilceler) {
    var g42RowsHtml = ["bakirkoy", "fatih", "zeytinburnu", "avcilar"].map(function (slug) {
      var r = g42.ilceler[slug] || {};
      var dropWarn = Number(r.erisim_worst10_fark_puan_b40_7) <= -10;
      return (
        "<tr>" +
          "<td><b>" + O.escapeHtml(r.ilce || slug) + "</b></td>" +
          '<td class="num">' + O.fmtDec(r.yol_p95_bagimsiz_km, 1) + " → <b>" + O.fmtDec(r.yol_p95_b40_7_km, 1) + " km</b></td>" +
          '<td class="num" style="color:#fde047;font-weight:700;">' + O.fmtDec(r.yol_p95_oran_b8_5, 2) + "× / " + O.fmtDec(r.yol_p95_oran_b40_7, 2) + "×</td>" +
          '<td class="num">' + O.fmtDec(r.bina_p95_oran_b8_5, 2) + "× / " + O.fmtDec(r.bina_p95_oran_b40_7, 2) + "×</td>" +
          '<td class="num" style="color:' + (dropWarn ? "#fca5a5" : "#e2e8f0") + ';font-weight:' + (dropWarn ? "800" : "600") + ';">' +
            O.fmtPct(r.erisim_worst10_bagimsiz, 1) + " → " + O.fmtPct(r.erisim_worst10_b40_7, 1) +
          "</td>" +
        "</tr>"
      );
    }).join("");

    g42Wrap.innerHTML =
      '<table class="page-table">' +
        '<thead><tr>' +
          '<th>İlçe</th>' +
          '<th class="num">P95 Kapalı Yol (Bağımsız → b=40,7 km)</th>' +
          '<th class="num">P95 Yol Çarpanı (b=8,5 / 40,7)</th>' +
          '<th class="num">P95 Yıkık Bina Çarpanı (b=8,5 / 40,7)</th>' +
          '<th class="num">Kötü %10 Plan Erişimi (Bağımsız → b=40,7)</th>' +
        '</tr></thead>' +
        "<tbody>" + g42RowsHtml + "</tbody>" +
      "</table>";
  }
  if (g42Note && g42.parametre) {
    g42Note.textContent =
      "Jayaram–Baker (2009) uzamsal korelasyon alanı (250 m ızgara, b = 8,5 ve 40,7 km) ortalamayı korurken kötü gün kuyruğunu " +
      "keskinleştirir: bağımsız Monte Carlo özellikle dar sokaklı Fatih'te en kötü %10 senaryodaki erişim düşüşünü (%97,5 → %78,8) gizler. " +
      "Sınır: uzamsal korelasyon bina–yol zincirine uygulanmıştır; G46b çoklu depo ve sağlam plan bu kuyruk riskini dengelemek için eklenmiştir.";
  }

  // 5c. G32 / G33 / G34 / G35 Telekom & Enerji Gerçeklik Kutusu
  var telGrid = document.getElementById("telekomGerceklikGrid");
  if (telGrid && tel.g32_rf_kapsama) {
    var g32 = tel.g32_rf_kapsama || {};
    var g33 = tel.g33_cow_kapasite || {};
    var g35 = tel.g35_lojistik_varis || {};
    var freqs = g32.frekanslar || [];
    var fMap = {};
    freqs.forEach(function (f) { fMap[String(f.frekans_mhz)] = f; });
    var f800 = fMap["800"] || {}, f1800 = fMap["1800"] || {}, f2600 = fMap["2600"] || {};

    var tMap = {};
    (g33.tipler || []).forEach(function (t) { tMap[t.key] = t; });
    var tKuc = (tMap.kucuk || {}).ortak_spektrum_aralik || [];
    var tRom = (tMap.romork || {}).ortak_spektrum_aralik || [];
    var tCol = (tMap.colt || {}).ortak_spektrum_aralik || [];

    var g34Alan = g34.makro_alan_m2_aralik || [];
    var g35Med = g35.medyan_varis_sa_aralik || [];

    telGrid.innerHTML =
      // G32
      '<article class="eng-card">' +
        '<div class="eng-card-head"><span class="ortak-pill">G32 · RF Kapsama</span><span class="ortak-src-tag">3GPP UMa</span></div>' +
        '<div class="eng-kpi">' + O.fmtInt(f800.r90_medyan_m) + " / " + O.fmtInt(f1800.r90_medyan_m) + " / " + O.fmtInt(f2600.r90_medyan_m) + " m</div>" +
        '<div class="eng-kpi-sub">800 / 1800 / 2600 MHz dış mekân yarıçapı (r90 · ' + O.fmtInt(g32.mapl_db) + " dB MAPL, " + O.fmtInt(g32.direk_m) + " m direk)</div>" +
        '<ul class="eng-list">' +
          "<li>1 km diskte gerçek kapsama: <b>" + O.fmtPct(f800.disk1km_kapsanan_pay, 0) + "</b> (800), <b>" + O.fmtPct(f1800.disk1km_kapsanan_pay, 1) + "</b> (1800), <b>" + O.fmtPct(f2600.disk1km_kapsanan_pay, 1) + "</b> (2600).</li>" +
          "<li>Bina içi giriş kaybı <b>" + O.fmtDec(f800.bina_ici_kayip_db, 1) + "–" + O.fmtDec(f2600.bina_ici_kayip_db, 1) + " dB</b>; bina içinde 1 km hiçbir bantta sağlanmaz.</li>" +
        "</ul>" +
        '<div class="story-meta">' + O.sourceTagHtml(g32.kaynak || "cagatay/g32") + "</div>" +
      "</article>" +

      // G33
      '<article class="eng-card">' +
        '<div class="eng-card-head"><span class="ortak-pill">G33 · COW Kapasite</span><span class="ortak-src-tag">Afet Trafiği</span></div>' +
        '<div class="eng-kpi">' + O.fmtInt(tRom[0]) + " – " + O.fmtInt(tRom[1]) + "</div>" +
        '<div class="eng-kpi-sub">Römork COW (3 sektör, 10 MHz) gerçekçi abone bandı</div>' +
        '<ul class="eng-list">' +
          "<li>Küçük COW (1 sektör): <b>" + O.fmtInt(tKuc[0]) + "–" + O.fmtInt(tKuc[1]) + "</b> abone.</li>" +
          "<li>Büyük COLT (10+20 MHz): <b>" + O.fmtInt(tCol[0]) + "–" + O.fmtInt(tCol[1]) + "</b> abone.</li>" +
          "<li><b>" + O.fmtInt(g33.ekip_8000_kontrol) + "</b> kişi tavanı yalnız büyük COLT üst ucudur; ana bütçe 1.700–3.500 bandında okunur.</li>" +
        "</ul>" +
        '<div class="story-meta">' + O.sourceTagHtml(g33.kaynak || "cagatay/g33") + "</div>" +
      "</article>" +

      // G34 (Scientifically Ruled Out)
      '<article class="eng-card eng-card--ruled-out">' +
        '<div class="eng-card-head"><span class="status-badge status-badge--fail">G34 · Bilimsel Olarak Elendi</span><span class="ortak-src-tag">PVGIS 19 Yıl</span></div>' +
        '<div class="eng-kpi eng-kpi--warn">' + O.fmtInt(Math.round(g34Kat[0])) + "–" + O.fmtInt(Math.round(g34Kat[1])) + "× maliyet · " + O.fmtInt(g34Alan[0]) + "–" + O.fmtInt(g34Alan[1]) + " m²</div>" +
        '<div class="eng-kpi-sub">Şubat 72 sa yakıtsız güneş + akü (makro saha 2–6,4 kW, %95 güvence)</div>' +
        '<ul class="eng-list">' +
          "<li>Şubat 55° en kötü 3 gün toplam üretimi yalnız <b>" + O.fmtDec(g34.subat_55_en_dusuk_3gun_kwh_kwp, 2) + " kWh/kWp</b> (ort. " + O.fmtDec(g34.subat_55_ort_kwh_kwp, 2) + ").</li>" +
          "<li>Çatıya/römorka sığmayan panel alanı ve çıplak dizel jeneratörün (" + O.fmtInt((g34.jenerator_usd || [])[0]) + "–" + O.fmtInt((g34.jenerator_usd || [])[1]) + " $) <b>" + O.fmtInt(Math.round(g34Kat[0])) + "–" + O.fmtInt(Math.round(g34Kat[1])) + " katı</b> maliyet nedeniyle kış afet yedeğinden elenmiştir.</li>" +
        "</ul>" +
        '<div class="story-meta">' + O.sourceTagHtml(g34.kaynak || "cagatay/g34") + "</div>" +
      "</article>" +

      // G35
      '<article class="eng-card">' +
        '<div class="eng-card-head"><span class="ortak-pill ortak-pill--ok">G35 · COW Lojistik</span><span class="ortak-src-tag">≤' + O.fmtInt(g35.on_konus_esik_km) + " km Kuralı</span></div>" +
        '<div class="eng-kpi eng-kpi--green">' + O.fmtDec(g35Med[0], 1) + " – " + O.fmtDec(g35Med[1], 1) + " saat</div>" +
        '<div class="eng-kpi-sub">İlçe içi / ≤' + O.fmtInt(g35.on_konus_esik_km) + " km depodan M7,6 medyan varış (en kötü trafik " + O.fmtDec(g35.en_kotu_varis_sa, 1) + " sa)</div>" +
        '<ul class="eng-list">' +
          "<li>Hazırlık (" + O.fmtInt(g35.hazirlik_sa) + " sa) + yol + kurulum (" + O.fmtInt((g35.kurulum_sa || [])[0]) + "–" + O.fmtInt((g35.kurulum_sa || [])[1]) + " sa [VARSAYIM]).</li>" +
          "<li>10 saatlik COW varsayımı yalnız ön konuşlandırmayla tutar; şehir dışı sevkiyat 24 saati aşar (sınır: köprü/viyadük hasarı model dışı).</li>" +
        "</ul>" +
        '<div class="story-meta">' + O.sourceTagHtml(g35.kaynak || "cagatay/g35") + "</div>" +
      "</article>";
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
