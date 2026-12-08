/* Ortak Site Yardımcıları (ORTAK_SITE_PLANI.md)
 * Üst çubuk (Giriş + 4 mod sekmesi), sabit uyarı kutusu, kısa sözlük, sınırlar kutusu ve Türkçe sayı biçimlendirme.
 * Sunucusuz çalışır (GitHub Pages ve file:/// uyumlu).
 */
(function (global) {
  "use strict";

  var PROJECT_NAME = "Afet İletişim KDS · Deprem Öncesi Şebeke Dayanıklılık Planı";

  // ORTAK_SITE_PLANI.md + Hoca Gösterimi: Giriş + 4 mod (tümü hazır)
  var MODES = [
    {
      id: "giris",
      num: "0",
      label: "Özet",
      href: "index.html",
      ready: true,
      title: "5 dakikada proje özeti: sorun, fikir, ana sonuçlar ve sınırlar"
    },
    {
      id: "onplan",
      num: "1",
      label: "Ön Plan",
      href: "onplan.html",
      ready: true,
      title: "İstanbul 4 ilçe deprem öncesi COW ve enerji planı"
    },
    {
      id: "depremani",
      num: "2",
      label: "Deprem Anı",
      href: "kriz.html",
      ready: true,
      title: "6 Şubat 2023 saat saat zaman çizelgesi (30 dk → 5. gün)"
    },
    {
      id: "dogrulama",
      num: "3",
      label: "Doğrulama",
      href: "dogrulama.html",
      ready: true,
      title: "Neyi test ettik, ne tuttu, ne tutmadı: 6 Şubat, Adıyaman, G47 uydu ve simülatör karnesi"
    },
    {
      id: "simulator",
      num: "4",
      label: "Simülatör",
      href: "simulator.html",
      ready: true,
      title: "Tarayıcıda sunucusuz deprem sarsıntı simülatörü ve İstanbul 55-senaryo eşleştiricisi"
    }
  ];

  var SIM_DISCLAIMER_TR =
    "Eğitim ve planlama amaçlı varsayımsal senaryo. Gerçek bir depremin tahmini değildir. " +
    "Sarsıntı, yayımlanmış bir yer hareketi denklemiyle hesaplanır; yerel zemin ve bina durumu hesaba tam katılmaz.";

  var GLOSSARY_ITEMS = [
    {
      terim: "COW (Mobil Baz İstasyonu)",
      aciklama: "Tekerlekli araç veya römork üzerinde taşınan geçici baz istasyonu. Sabit istasyon sustuğunda bölgeye gidip mobil iletişim sağlar."
    },
    {
      terim: "Sarsıntı Şiddeti (PGA / MMI)",
      aciklama: "PGA yerin en yüksek yatay ivmesini (yerçekimi g cinsinden), MMI ise sarsıntının insan ve binalardaki hissedilen etkisini (I–X) gösterir."
    },
    {
      terim: "Kırılganlık (Hasar Eğrisi)",
      aciklama: "Belirli bir sarsıntı şiddetinde bir binanın veya trafo merkezinin ağır hasar alma olasılığını veren istatistiksel eğridir."
    },
    {
      terim: "Kör Test (Dış Örnek)",
      aciklama: "Modelin ayarlanırken hiç görmediği ilçe, deprem bölgesi veya senaryo üzerinde sınanmasıdır. Ezber değil, genelleme gücünü ölçer."
    },
    {
      terim: "AUC (0,5 – 1,0)",
      aciklama: "Sıralama ayırt ediciliği puanı. 0,50 yazı-tura (rastgele) düzeyidir; 1,00 kusursuz sıralama demektir. Doğruluk yüzdesi değildir."
    },
    {
      terim: "Kişi-Saat",
      aciklama: "Bağlantı kazancının büyüklük ve süre bileşimi: örneğin 1.000 kişiye 10 saat bağlantı sağlamak 10.000 kişi-saat eder."
    },
    {
      terim: "Sağlam Plan (En Kötü Pişmanlık)",
      aciklama: "Yalnız tek bir ortalama veya en kötü senaryoya değil, dört şiddet kademesine birden bakarak her durumda kaybı düşük tutan yerleşim planı."
    }
  ];

  var LIMITS_ITEMS = [
    {
      baslik: "Baz istasyonu sahaları SENTETİK",
      metin: "Gerçek operatör baz istasyonu verisi ve koordinatları yoktur; varsayılan sahalar açık nüfus dağılımından üretilmiş vekil modeldir."
    },
    {
      baslik: "Hasar ve elektrik kaybı olasılık tahminidir",
      metin: "Bina yıkımı İBB 2019 verisine kalibre edilmiş olasılık tahminidir; elektrik kesintisi ve maliyet kalemleri VARSAYIM ve HAZUS eğrilerine dayanır."
    },
    {
      baslik: "Tekrarlanma oranları ve TL sınırları",
      metin: "İstanbul senaryo tekrarlanma aralıkları yayımlanmış iki bilimsel çalışmadan (Parsons 2004; Murru vd. 2016) alınmıştır; ekonomik TL göstergeleri VARSAYIM niteliğindedir."
    },
    {
      baslik: "Uydu hasar denemesi tek bölgede sınandı",
      metin: "Hazır derin öğrenme modeliyle yapılan 2. uydu denemesi yalnız K.Maraş'ta kör test edildi; Adıyaman kör testi henüz yapılmadı ve iletim ağı (baz istasyonu geri bağlantısı) model dışıdır."
    }
  ];

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderTopBar(container, activeModeId, subtitle) {
    if (!container) return;
    var subHtml = subtitle
      ? '<span class="ortak-brand-sub">' + escapeHtml(subtitle) + "</span>"
      : "";

    var tabsHtml = MODES.map(function (m) {
      var isActive = m.id === activeModeId;
      if (!m.ready && !isActive) {
        return (
          '<span class="ortak-tab ortak-tab--passive" role="link" aria-disabled="true" ' +
          'title="' + escapeHtml(m.title) + '">' +
          '<span class="ortak-tab-num">' + m.num + "</span>" +
          "<span>" + escapeHtml(m.label) + "</span>" +
          '<span class="ortak-tab-soon">Yakında</span>' +
          "</span>"
        );
      }
      return (
        '<a class="ortak-tab' + (isActive ? " ortak-tab--active" : "") + '" ' +
        'href="' + escapeHtml(m.href) + '" ' +
        (isActive ? 'aria-current="page" ' : "") +
        'title="' + escapeHtml(m.title) + '">' +
        '<span class="ortak-tab-num">' + m.num + "</span>" +
        "<span>" + escapeHtml(m.label) + "</span>" +
        "</a>"
      );
    }).join("");

    container.classList.add("ortak-topbar");
    container.innerHTML =
      '<a class="ortak-brand ortak-brand-link" href="index.html" title="5 dakikada proje özeti sayfasına dön">' +
        '<div class="ortak-pulse-dot" aria-hidden="true"></div>' +
        "<div>" +
          '<div class="ortak-brand-title">' + escapeHtml(PROJECT_NAME) + "</div>" +
          subHtml +
        "</div>" +
      "</a>" +
      '<nav class="ortak-mode-nav" aria-label="Site modları">' + tabsHtml + "</nav>";
  }

  function renderWarnBox(container, text, asStrip) {
    if (!container) return;
    container.className = "ortak-warn-box" + (asStrip ? " ortak-warn-strip" : "");
    container.setAttribute("role", "note");
    container.innerHTML =
      '<span aria-hidden="true" style="font-size:13px;line-height:1.2;">&#9888;&#65039;</span>' +
      "<div>" + escapeHtml(text || SIM_DISCLAIMER_TR) + "</div>";
  }

  function renderGlossary(container) {
    if (!container) return;
    container.innerHTML =
      '<div class="ortak-glossary-grid">' +
      GLOSSARY_ITEMS.map(function (it) {
        return (
          '<div class="ortak-glossary-item">' +
            '<div class="ortak-glossary-term">' + escapeHtml(it.terim) + "</div>" +
            '<div class="ortak-glossary-desc">' + escapeHtml(it.aciklama) + "</div>" +
          "</div>"
        );
      }).join("") +
      "</div>";
  }

  function renderLimitsBox(container) {
    if (!container) return;
    container.innerHTML =
      '<div class="ortak-limits-grid">' +
      LIMITS_ITEMS.map(function (it) {
        return (
          '<div class="ortak-limit-item">' +
            '<div class="ortak-limit-title">&#9888; ' + escapeHtml(it.baslik) + "</div>" +
            '<div class="ortak-limit-desc">' + escapeHtml(it.metin) + "</div>" +
          "</div>"
        );
      }).join("") +
      "</div>";
  }

  var _nfInt = null;
  function fmtInt(val) {
    if (val == null || !isFinite(val)) return "—";
    var n = Math.round(Number(val));
    try {
      if (!_nfInt) _nfInt = new Intl.NumberFormat("tr-TR");
      return _nfInt.format(n);
    } catch (_e) {
      return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }
  }

  function fmtDec(val, digits) {
    if (val == null || !isFinite(val)) return "—";
    var d = digits == null ? 2 : digits;
    return Number(val).toFixed(d).replace(".", ",");
  }

  function fmtPop(val) {
    if (val == null || !isFinite(val)) return "—";
    var n = Math.max(0, Math.round(Number(val)));
    if (n >= 1000000) return fmtDec(n / 1000000, 2) + " mn";
    if (n >= 10000) return fmtInt(Math.round(n / 100) * 100);
    return fmtInt(n);
  }

  function fmtPct(frac, digits) {
    if (frac == null || !isFinite(frac)) return "—";
    return "%" + fmtDec(Number(frac) * 100, digits == null ? 1 : digits);
  }

  function mmiToRoman(mmi) {
    var r = Math.max(1, Math.min(10, Math.round(Number(mmi) || 1)));
    var romans = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    return romans[r];
  }

  function sourceTagHtml(sourceName) {
    return '<span class="ortak-src-tag">' + escapeHtml(sourceName) + "</span>";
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
    if (!tur) return "alan";
    var k = String(tur).trim().toLowerCase();
    return OSM_TUR_TR[k] || String(tur);
  }

  function placeLabel(ad, tur) {
    if (ad && String(ad).trim()) return String(ad);
    return "İsimsiz (" + turLabel(tur) + ")";
  }

  function isCemetery(ad, tur) {
    return /cemetery|grave_yard/i.test(String(tur || "")) || /mezarl/i.test(String(ad || ""));
  }

  var SLIP_TR = {
    "dextral": "Sağ yanal",
    "sinistral": "Sol yanal",
    "normal": "Normal",
    "reverse": "Ters fay",
    "strike-slip": "Doğrultu atımlı",
    "strike_slip": "Doğrultu atımlı",
    "dextral-normal": "Sağ yanal–normal",
    "sinistral-normal": "Sol yanal–normal",
    "dextral-reverse": "Sağ yanal–ters",
    "sinistral-reverse": "Sol yanal–ters",
    "subduction_thrust": "Dalma-batma itkisi",
    "subduction-thrust": "Dalma-batma itkisi",
    "point": "Nokta kaynak"
  };

  function slipLabel(slip) {
    if (!slip) return "—";
    var k = String(slip).trim().toLowerCase();
    return SLIP_TR[k] || String(slip);
  }

  var HIGHWAY_TR = {
    "residential": "mahalle içi",
    "secondary": "ikincil cadde",
    "secondary_link": "ikincil bağlantı yolu",
    "primary": "ana cadde",
    "primary_link": "ana cadde bağlantısı",
    "tertiary": "ara cadde",
    "tertiary_link": "ara cadde bağlantısı",
    "trunk": "ana arter",
    "trunk_link": "ana arter bağlantısı",
    "motorway": "otoyol",
    "motorway_link": "otoyol bağlantısı",
    "service": "servis yolu",
    "unclassified": "ara sokak",
    "living_street": "yaya öncelikli sokak",
    "pedestrian": "yaya yolu",
    "footway": "yaya patikası",
    "cycleway": "bisiklet yolu",
    "track": "toprak yol",
    "path": "patika",
    "2111-highways": "otoyol / ana yol",
    "21120-primary road": "ana cadde",
    "21121-secondary road": "ikincil cadde",
    "21122-local road": "mahalle yolu",
    "21124-cart track": "toprak yol",
    "997-not applicable": "sınıflandırılmamış yol"
  };

  function highwayLabel(hw) {
    if (!hw) return "yol";
    var k = String(hw).trim().toLowerCase();
    return HIGHWAY_TR[k] || String(hw);
  }

  var MOUNT_TR = {
    "rooftop_candidate": "Çatı adayı",
    "openspace": "Açık alan",
    "open_space": "Açık alan",
    "arterialhub": "Ana arter düğümü",
    "arterial_hub": "Ana arter düğümü",
    "ground_tower": "Zemin kulesi",
    "tower": "Kule",
    "pole": "Direk üstü",
    "street_pole": "Direk üstü"
  };

  function mountLabel(m) {
    if (!m) return "—";
    var k = String(m).trim().toLowerCase();
    return MOUNT_TR[k] || String(m);
  }

  var SOURCE_FORMAT_TR = {
    "district_pga_json": "İlçe PGA JSON",
    "geojson_station_pct_g": "GeoJSON istasyon (%g)",
    "geojson_station_g": "GeoJSON istasyon (g)"
  };

  function sourceFormatLabel(f) {
    if (!f) return "—";
    var k = String(f).trim().toLowerCase();
    return SOURCE_FORMAT_TR[k] || String(f);
  }

  global.ORTAK = {
    PROJECT_NAME: PROJECT_NAME,
    MODES: MODES,
    SIM_DISCLAIMER_TR: SIM_DISCLAIMER_TR,
    GLOSSARY_ITEMS: GLOSSARY_ITEMS,
    LIMITS_ITEMS: LIMITS_ITEMS,
    OSM_TUR_TR: OSM_TUR_TR,
    SLIP_TR: SLIP_TR,
    HIGHWAY_TR: HIGHWAY_TR,
    MOUNT_TR: MOUNT_TR,
    SOURCE_FORMAT_TR: SOURCE_FORMAT_TR,
    escapeHtml: escapeHtml,
    renderTopBar: renderTopBar,
    renderWarnBox: renderWarnBox,
    renderGlossary: renderGlossary,
    renderLimitsBox: renderLimitsBox,
    fmtInt: fmtInt,
    fmtDec: fmtDec,
    fmtPop: fmtPop,
    fmtPct: fmtPct,
    mmiToRoman: mmiToRoman,
    sourceTagHtml: sourceTagHtml,
    turLabel: turLabel,
    placeLabel: placeLabel,
    isCemetery: isCemetery,
    slipLabel: slipLabel,
    highwayLabel: highwayLabel,
    mountLabel: mountLabel,
    sourceFormatLabel: sourceFormatLabel
  };
})(typeof window !== "undefined" ? window : globalThis);
