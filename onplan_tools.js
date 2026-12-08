/* İstanbul Ön Plan Yardımcı Modülleri (G13 Jüri Demosu)
 * Tarayıcı (window.ONPLAN_TOOLS) ve Node.js (module.exports) uyumlu UMD modülü.
 * Yalnız core.js ve yol.js içindeki gerçek verileri kullanır; sayı üretmez/süslemez.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ONPLAN_TOOLS = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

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
    if (typeof window !== "undefined" && window.ORTAK && typeof window.ORTAK.turLabel === "function") {
      return window.ORTAK.turLabel(tur);
    }
    if (!tur) return "alan";
    var k = String(tur).trim().toLowerCase();
    return OSM_TUR_TR[k] || String(tur);
  }

  var DISTRICT_TR = {
    bakirkoy: "Bakırköy",
    fatih: "Fatih",
    zeytinburnu: "Zeytinburnu",
    avcilar: "Avcılar"
  };

  function districtNameTr(slug) {
    if (!slug) return "İstanbul";
    return DISTRICT_TR[String(slug).toLowerCase()] || String(slug);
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
    if (typeof window !== "undefined" && window.ORTAK && typeof window.ORTAK.highwayLabel === "function") {
      return window.ORTAK.highwayLabel(hw);
    }
    if (!hw) return "—";
    var k = String(hw).trim().toLowerCase();
    return OSM_YOL_TR[k] || String(hw);
  }

  function placeLabel(ad, tur) {
    if (ad && String(ad).trim()) return String(ad);
    return "İsimsiz (" + turLabel(tur) + ")";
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

  function fmtPct(frac, d) {
    if (frac == null || !isFinite(frac)) return "—";
    return "%" + fmtDec(Number(frac) * 100, d == null ? 1 : d);
  }

  function pickDemoScenario(senaryolar, matchedScenarioId) {
    if (!Array.isArray(senaryolar) || !senaryolar.length) return null;
    if (matchedScenarioId != null) {
      var hit = senaryolar.find(function (s) { return Number(s.id) === Number(matchedScenarioId); });
      if (hit) return hit;
    }
    var m74 = senaryolar.filter(function (s) { return Math.abs(Number(s.M) - 7.4) < 0.05; });
    var pool = m74.length ? m74 : senaryolar;
    var sorted = pool.slice().sort(function (a, b) {
      return Number(a.pga_medyan_ilce_g || 0) - Number(b.pga_medyan_ilce_g || 0);
    });
    return sorted[Math.floor(sorted.length / 2)];
  }

  function buildDemoSteps(core, yol, opts) {
    opts = opts || {};
    if (!core) return [];

    var meta = core.meta || {};
    var districtName = meta.ad || "İstanbul İlçesi";
    var senaryolar = core.senaryolar || [];
    var mags = senaryolar.map(function (s) { return Number(s.M); }).filter(isFinite);
    var pgas = senaryolar.map(function (s) { return Number(s.pga_medyan_ilce_g); }).filter(isFinite);
    var minMag = mags.length ? Math.min.apply(null, mags) : null;
    var maxMag = mags.length ? Math.max.apply(null, mags) : null;
    var minPga = pgas.length ? Math.min.apply(null, pgas) : null;
    var maxPga = pgas.length ? Math.max.apply(null, pgas) : null;

    var pickedScen = pickDemoScenario(senaryolar, opts.matchedScenarioId);
    var scenLabel = pickedScen
      ? ("Senaryo #" + pickedScen.id + " (M" + fmtDec(pickedScen.M, 1) +
        ", R_jb " + fmtDec(pickedScen.rjb_ilce_km, 1) + " km, medyan PGA " +
        fmtDec(pickedScen.pga_medyan_ilce_g, 3) + " g)")
      : "Marmara senaryo topluluğu";

    // Adım 2: İBB 2019 mahalle hasarı toplamları
    var mFeats = (core.mahalle && core.mahalle.features) || [];
    var totIbbBina = 0;
    var totAgir = 0;
    var worstMahalle = null;
    var worstRatio = -1;
    mFeats.forEach(function (f) {
      var p = f.properties || {};
      var b = Number(p.bina_ibb) || 0;
      var ag = (Number(p.cok_agir) || 0) + (Number(p.agir) || 0);
      totIbbBina += b;
      totAgir += ag;
      var ratio = b > 0 ? ag / b : 0;
      if (ratio > worstRatio) {
        worstRatio = ratio;
        worstMahalle = p.ad || "—";
      }
    });
    var agirPay = totIbbBina > 0 ? totAgir / totIbbBina : null;

    // Adım 3: Kapanan yollar ve elektriksiz SENTETİK sahalar
    var yFeats = (yol && yol.features) || [];
    var totYol = yFeats.length || ((meta.sayilar || {}).yol || 0);
    var yolRisk15 = 0;
    var yolRisk05 = 0;
    yFeats.forEach(function (f) {
      var pv = Number((f.properties || {}).p_kapali_m76);
      if (pv >= 0.15) yolRisk15 += 1;
      if (pv >= 0.05) yolRisk05 += 1;
    });

    var ip27 = (core.ip27_pga && core.ip27_pga.kap1000 && core.ip27_pga.kap1000.sonuc) || {};
    var ank = ip27.elektrik_pga_essm_ankrajsiz_tm_kesik_pay || {};
    var synSaha = ip27.sentetik_saha;
    var districtPop = ip27.nufus;
    var jen10 = ((ip27.elektrik_pga_essm_ankrajsiz_tm || {})["10_jenerator"]) || {};
    var cow10pga = ((ip27.elektrik_pga_essm_ankrajsiz_tm || {})["10_cow"]) || {};

    // Adım 4: COW planı (ip14_ozet + plan_sebeke)
    var ip14e = ((core.ip14_ozet || {}).sonuc || {})["enerji0.275_r1000"] || {};
    var ip14n = ((core.ip14_ozet || {}).sonuc || {})["enerji0.0_r1000"] || {};
    var hazSonuc = ((core.ip14_enerji_hazus || {}).sonuc) || {};
    var ip14Hz = hazSonuc.enerjihazus_r1000 || {};
    var hzPct = (hazSonuc.p_enerji_hazus_nufus_agirlikli || {}).ortalama;
    var cowE = ((ip14e.dis_ornek_karsilanan_kayip_payi || {})["10"]) || {};
    var cowN0 = ((ip14n.dis_ornek_karsilanan_kayip_payi || {})["10"]) || {};
    var cowHz = ((ip14Hz.dis_ornek_karsilanan_kayip_payi || {})["10"]) || {};
    var sbE = cowE.sebeke_kaybi_bilen || {};
    var noE = cowE.nufus_odakli_ip13 || {};
    var sb0 = cowN0.sebeke_kaybi_bilen || {};
    var no0 = cowN0.nufus_odakli_ip13 || {};
    var sbHz = cowHz.sebeke_kaybi_bilen || {};
    var noHz = cowHz.nufus_odakli_ip13 || {};

    var psFeats = ((core.plan_sebeke && core.plan_sebeke.features) || []).slice().sort(function (a, b) {
      return Number((a.properties || {}).sira || 0) - Number((b.properties || {}).sira || 0);
    });
    function isCemeteryFeat(f) {
      var fp = (f && f.properties) || {};
      return /cemetery|grave_yard/i.test(String(fp.tur || "")) || /mezarl/i.test(String(fp.ad || ""));
    }
    var nonCemFeat = psFeats.find(function (f) { return !isCemeteryFeat(f); }) || psFeats[0];
    var firstCow = nonCemFeat ? (nonCemFeat.properties || {}) : {};
    var firstCowSira = firstCow.sira != null ? Number(firstCow.sira) : 1;
    var firstCowName = placeLabel(firstCow.ad, firstCow.tur);
    var cemInTop10 = psFeats.filter(isCemeteryFeat).length;

    // Adım 5: 6 Şubat doğrulama (+ opsiyonel G38/G41/G46/G47 güncel özet)
    var dog = core.dogrulama || {};
    var dogDy10 = ((dog.yontemler || {}).dayanikli || {})["10"] || {};
    var dogSf10 = ((dog.yontemler || {}).saf_kapsama || {})["10"] || {};
    var obsRoadClosure = dog.gozlenen_kapanma_km_payi_emsr_parca != null
      ? dog.gozlenen_kapanma_km_payi_emsr_parca
      : dog.gozlenen_kapanma_km_payi;
    var dogBolgeRaw = dog.bolge || "Adıyaman (EMSR648 AOI02), 6 Şubat 2023";
    var dogBolgeLabel = /6\s*Şubat/i.test(dogBolgeRaw) ? dogBolgeRaw : ("6 Şubat " + dogBolgeRaw);

    var hocaOzet = typeof window !== "undefined" ? window.__HOCA_OZET : null;
    var dogOzet = typeof window !== "undefined" ? window.__DOGRULAMA_OZET : null;
    var slugKey = meta.ilce || opts.districtSlug || "";
    var g41Row40 = dogOzet && dogOzet.G41_birlesik_butce && dogOzet.G41_birlesik_butce.ilceler_40m
      ? dogOzet.G41_birlesik_butce.ilceler_40m[slugKey]
      : null;
    var g38Dist = hocaOzet && hocaOzet.G38_kac_cow && hocaOzet.G38_kac_cow.ilceler
      ? hocaOzet.G38_kac_cow.ilceler[districtName]
      : null;
    var g46Dist = hocaOzet && hocaOzet.G46_saglam_plan && hocaOzet.G46_saglam_plan.ilceler
      ? hocaOzet.G46_saglam_plan.ilceler[districtName]
      : null;
    var g47YolAuc = hocaOzet && hocaOzet.G47_uydu_hasar && hocaOzet.G47_uydu_hasar.deneme2_xview2_yol_auc
      ? hocaOzet.G47_uydu_hasar.deneme2_xview2_yol_auc.S1_koridor__kmaras_dogu_kor
      : null;

    var g38G41Note = "";
    if (g41Row40) {
      g38G41Note = " Ortak 40 M TL bütçede (G41, VARSAYIM) önerilen karışım " +
        fmtInt(g41Row40.ort_jen) + " jeneratör + " + fmtInt(g41Row40.ort_cow) + " COW (+%" +
        fmtDec(g41Row40.fark_ayri_50_50_pct, 1) + " vs ayrı 50/50).";
    } else {
      g38G41Note = " Gerçekçi kapasitede (G38/G41) asıl karar COW sayısı ve jeneratör–COW ortak bütçe karışımıdır.";
    }
    if (g38Dist && g38Dist["1700"]) {
      g38G41Note += " 1.700 kişi/COW bandında %50 için " + g38Dist["1700"].bilen + " COW gerekir.";
    }

    var g46G47Note = "";
    if (g46Dist && g46Dist.saglam != null) {
      g46G47Note = " Sağlam plan (G46, e0275_k8000) bu ilçede en kötü kaybı " + fmtDec(g46Dist.saglam, 2) + " puanda tutar.";
    }
    if (g47YolAuc != null) {
      g46G47Note += " Uydu sonrası yol kör testi (G47 K.Maraş doğu) AUC " + fmtDec(g47YolAuc, 2) + ".";
    }

    return [
      {
        id: "deprem",
        pill: "1. Deprem Seçimi",
        title: districtName + ": Deprem Senaryosu Seçilir",
        source: "55 Marmara Senaryosu (ASB14)",
        text:
          "Marmara fayında üretilen " + fmtInt(senaryolar.length) + " olası senaryo (" +
          "M" + fmtDec(minMag, 1) + "–" + fmtDec(maxMag, 1) + ", ASB14 yer hareketi denklemi) taranır. " +
          "Gösterilen örnek: " + scenLabel + "; ilçedeki " + fmtInt((meta.sayilar || {}).bina) +
          " GBA bina ayak izi içinde beklenen yıkılan bina tahmini " +
          fmtInt(pickedScen ? pickedScen.beklenen_yikilan_bina : null) + ".",
        kpis: [
          { lbl: "Senaryo sayısı", val: fmtInt(senaryolar.length) + " senaryo", sub: "M" + fmtDec(minMag, 1) + "–" + fmtDec(maxMag, 1) + " (ASB14)" },
          { lbl: "Seçili örnek PGA", val: fmtDec(pickedScen ? pickedScen.pga_medyan_ilce_g : null, 3) + " g", sub: pickedScen ? ("Senaryo #" + pickedScen.id + " · M" + fmtDec(pickedScen.M, 1)) : "—" },
          { lbl: "Yıkılan bina tahmini", val: fmtInt(pickedScen ? pickedScen.beklenen_yikilan_bina : null), sub: fmtInt((meta.sayilar || {}).bina) + " GBA bina ayak izi (olasılık)" }
        ],
        scen: "all",
        cowN: 10,
        layers: { planSebeke: false, planKapsama: false, yol: false, mahalle: false, aday: false, bina: false, sahaEnerji: false, g46Depo: false, ilkSokaklar: false },
        fitDistrict: true,
        clearSelection: true
      },
      {
        id: "sarsinti",
        pill: "2. Sarsıntı Haritası",
        title: "Sarsıntı ve Mahalle Hasar Dağılımı",
        source: "İBB 2019 Mahalle Envanteri",
        text:
          districtName + " genelinde " + fmtInt(mFeats.length) + " mahalle için lognormal bina kırılganlığı " +
          "(β = 0,6) İBB 2019 mahalle envanterine (" + fmtInt(totIbbBina) + " yapı) kalibre edilir. Medyan ilçe PGA aralığı " +
          fmtDec(minPga, 3) + "–" + fmtDec(maxPga, 3) + " g; en yüksek ağır+çok ağır hasar oranı " +
          (worstMahalle ? (/mahallesi$/i.test(worstMahalle) ? worstMahalle + " bölgesinde" : worstMahalle + " mahallesinde") : "—") +
          " (" + fmtPct(worstRatio, 1) + ").",
        kpis: [
          { lbl: "İlçe medyan PGA", val: fmtDec(minPga, 3) + "–" + fmtDec(maxPga, 3) + " g", sub: fmtInt(senaryolar.length) + " senaryo aralığı" },
          { lbl: "İBB 2019 ağır+çok ağır", val: fmtInt(totAgir) + " bina", sub: "İBB envanteri: " + fmtInt(totIbbBina) + " yapı (" + fmtPct(agirPay, 1) + ")" },
          { lbl: "En riskli mahalle", val: fmtPct(worstRatio, 1), sub: worstMahalle || "—" }
        ],
        scen: "all",
        cowN: 10,
        layers: { planSebeke: false, planKapsama: false, yol: false, mahalle: true, aday: false, bina: false, sahaEnerji: false, g46Depo: false, ilkSokaklar: false },
        fitDistrict: true,
        clearSelection: true
      },
      {
        id: "yol_elektrik",
        pill: "3. Yol & Elektrik",
        title: "Kapanan Yollar ve Elektriksiz SENTETİK Sahalar",
        source: "Monte Carlo Yol & Hazus Enerji",
        text:
          "Yıkılan binalar k·H (k = 0,75) enkaz saçar; açıklık 3,5 m altındaysa yol kapalı sayılır. " +
          "M7,6 senaryolarında " + fmtInt(totYol) + " yol parçasının " +
          (yFeats.length ? (fmtInt(yolRisk15) + " adedinde kapanma olasılığı ≥%15") : "önemli kesiminde enkaz riski görülür") + ". " +
          fmtInt(synSaha) + " SENTETİK sahanın (ankrajsız TM, Hazus ESSM) 6. saatte " + fmtPct(ank["6s"], 1) +
          "'i, 72. saatte " + fmtPct(ank["72s"], 1) + "'i elektriksiz kalır.",
        kpis: [
          { lbl: "Yol kapanma riski (M7,6)", val: yFeats.length ? (fmtInt(yolRisk15) + " parça ≥%15") : (fmtInt(totYol) + " parça"), sub: yFeats.length ? (fmtInt(yolRisk05) + " / " + fmtInt(totYol) + " parçada ≥%5 olasılık") : "k = 0,75 Monte Carlo" },
          { lbl: "Elektriksiz (6. / 72. sa)", val: fmtPct(ank["6s"], 1) + " → " + fmtPct(ank["72s"], 1), sub: "Hazus ESSM ankrajsız TM" },
          { lbl: "SENTETİK saha yükü", val: fmtInt(synSaha) + " saha", sub: "Fiziksel kayıp: " + fmtPct(ip27.saha_fiziksel_kayip_payi_ort, 1) + " (nüfus " + fmtInt(districtPop) + ")" }
        ],
        scen: "m76",
        cowN: 10,
        layers: { planSebeke: false, planKapsama: false, yol: true, mahalle: true, aday: false, bina: false, sahaEnerji: false, g46Depo: false, ilkSokaklar: false },
        fitDistrict: true,
        clearSelection: true
      },
      {
        id: "cow_plani",
        pill: "4. COW & Bütçe Planı",
        title: "İki Rejim ve Ortak Bütçe: Önce Enerji, Sonra Şebeke-Bilen COW",
        source: "Dış Örnek COW · G38/G41",
        text:
          (sbHz.ortalama != null
            ? ("Yaygın elektrik kesintisinde (Hazus ankrajsız TM, ort. " + fmtPct(hzPct, 1) + " kesinti) iki COW planı neredeyse eşitlenir (" +
              fmtPct(sbHz.ortalama, 1) + " vs " + fmtPct(noHz.ortalama, 1) + "); önce sabit jeneratör/akü gerekir. ")
            : "") +
          "Elektriğin büyük kısmı tutulduğunda (%27,5 kesinti, 1 km, 8.000 kişi [VARSAYIM]), şebeke kaybını bilen 10 COW planı medyan " +
          fmtInt(ip14e.kayip_nufus_medyan) + " kayıp nüfusun " + fmtPct(sbE.ortalama, 1) + "'ini, yalnız nüfus planı " +
          fmtPct(noE.ortalama, 1) + "'ini karşılar." + g38G41Note + " Örnek kamusal aday #" + firstCowSira + " " + firstCowName +
          " (erişim: " + fmtPct(firstCow.dayaniklilik, 1) +
          (cemInTop10 > 0 ? "; not: ilk 10'daki " + cemInTop10 + " OSM mezarlık alanı Canlı Motorda hariç tutulabilir" : "") + ").",
        kpis: [
          { lbl: "Yaygın kesinti (Hazus)", val: sbHz.ortalama != null ? (fmtPct(sbHz.ortalama, 1) + " / " + fmtPct(noHz.ortalama, 1)) : fmtInt(ip14e.kayip_nufus_medyan), sub: sbHz.ortalama != null ? ("Ort. kesinti " + fmtPct(hzPct, 1) + " → önce sabit enerji") : ("p90: " + fmtInt(ip14e.kayip_nufus_p90)) },
          { lbl: "Kısmi kesinti (e=%27,5)", val: fmtPct(sbE.ortalama, 1) + " vs " + fmtPct(noE.ortalama, 1), sub: g41Row40 ? ("G41 40 M TL: " + fmtInt(g41Row40.ort_jen) + "J+" + fmtInt(g41Row40.ort_cow) + "C [VARSAYIM]") : "Şebeke-bilen vs nüfus (8.000 tavan [VARSAYIM])" },
          { lbl: "Örnek nokta #" + firstCowSira, val: fmtPct(firstCow.dayaniklilik, 1), sub: firstCowName + " (erişim olasılığı)" }
        ],
        scen: "all",
        cowN: 10,
        layers: { planSebeke: true, planKapsama: false, yol: true, mahalle: true, aday: false, bina: false, sahaEnerji: false, g46Depo: false, ilkSokaklar: false },
        focusSira: firstCowSira
      },
      {
        id: "dogrulama",
        pill: "5. Doğrulama & Sağlamlık",
        title: "6 Şubat Adıyaman Dürüst Sınaması, Sağlam Plan ve Sınırlar",
        source: "Copernicus EMSR648 · G46/G47",
        text:
          dogBolgeLabel + " sınamasında 10/10 COW noktasına ulaşıldı; ancak dayanıklı ve saf kapsama aynı 10 noktayı seçti (" +
          fmtPct(dogDy10.kapsama, 1) + " toplam, " + fmtPct(dogDy10.hasarli_bina_kapsama, 1) + " hasarlı bina kapsaması) — " +
          "yani bu tek bölgede yöntem üstünlüğü ayrışmadı. Model yol kapanmasını gözlenenin altında tahmin etti (" +
          fmtPct(dog.model_kapanma_km_payi, 2) + " vs " + fmtPct(obsRoadClosure, 2) + "); bu bulgu k = 0,75 kalibrasyonuna girdi." +
          g46G47Note +
          " Sınırlar: sahalar SENTETİK, yol κ (uyum katsayısı) ≈ 0,2–0,3, telekom iletim ağı model dışı.",
        kpis: [
          { lbl: "Adıyaman erişim (aynı 10 nokta)", val: fmtPct(dogDy10.kapsama, 1) + " vs " + fmtPct(dogSf10.kapsama, 1), sub: "Dayanıklı = saf kapsama (üstünlük ayrışmadı)" },
          { lbl: "Yol kapanması (model vs gözlem)", val: fmtPct(dog.model_kapanma_km_payi, 2) + " vs " + fmtPct(obsRoadClosure, 2), sub: "EMSR parça gözlemi → k=0,75 kalibrasyonu" },
          { lbl: "72s eşd. kazanç (kap=1.000)", val: fmtInt(cow10pga.kazanc_esdeger_kisi_72s) + " eşdeğer kişi (10 COW)", sub: "10 jeneratör: " + fmtInt(jen10.kazanc_esdeger_kisi_72s) + " eşd. kişi [VARSAYIM]" }
        ],
        scen: "all",
        cowN: 10,
        layers: { planSebeke: true, planKapsama: false, yol: true, mahalle: true, aday: false, bina: false, sahaEnerji: false, g46Depo: false, ilkSokaklar: false },
        fitDistrict: true,
        clearSelection: true
      }
    ];
  }

  function DemoController(api) {
    this.api = api;
    this.active = false;
    this.playing = false;
    this.steps = [];
    this.stepIdx = 0;
    this.stepMs = 8000;
    this.tickTimer = null;
    this.stepStartedAt = 0;
    this.pausedElapsed = 0;
    this.savedState = null;
  }

  DemoController.prototype._el = function (id) {
    return typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null;
  };

  DemoController.prototype.start = function () {
    var core = this.api.getCore();
    if (!core) return false;
    var st = this.api.getState();

    this.savedState = {
      scen: st.scen,
      cowN: st.cowN,
      layers: this.api.getLayerFlags ? this.api.getLayerFlags() : null
    };

    var speedEl = this._el("demoSpeedSel");
    if (speedEl && speedEl.value && isFinite(Number(speedEl.value)) && Number(speedEl.value) >= 3000) {
      this.stepMs = Math.max(3000, Number(speedEl.value));
    }

    this.steps = buildDemoSteps(core, this.api.getYol(), {
      matchedScenarioId: st.matchedScenarioId,
      districtSlug: st.district
    });
    if (!this.steps.length) return false;

    this.active = true;
    this.playing = true;
    this.stepIdx = 0;
    this.pausedElapsed = 0;

    if (typeof document !== "undefined" && document.body && document.body.classList) {
      document.body.classList.add("demo-active");
    }
    var topBar = this._el("demoTopBar");
    var capCard = this._el("demoCaptionCard");
    if (topBar && topBar.classList) topBar.classList.remove("demo-hidden");
    if (capCard && capCard.classList) capCard.classList.remove("demo-hidden");

    var badge = this._el("demoDistrictBadge");
    if (badge) {
      badge.textContent = ((core.meta || {}).ad || st.district) + " · GBA k=0,75 · Sabit Hız (" + Math.round(this.stepMs / 1000) + " sn)";
    }

    this._renderPills();
    this.goTo(0);
    this._startTimer();

    if (this.api.map && typeof this.api.map.invalidateSize === "function") {
      var self = this;
      setTimeout(function () { self.api.map.invalidateSize(); }, 80);
    }
    return true;
  };

  DemoController.prototype.stop = function () {
    if (!this.active) return;
    this.active = false;
    this.playing = false;
    this._stopTimer();

    if (typeof document !== "undefined" && document.body && document.body.classList) {
      document.body.classList.remove("demo-active");
      if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
        try { document.exitFullscreen().catch(function () {}); } catch (_e) {}
      }
    }
    var topBar = this._el("demoTopBar");
    var capCard = this._el("demoCaptionCard");
    if (topBar && topBar.classList) topBar.classList.add("demo-hidden");
    if (capCard && capCard.classList) capCard.classList.add("demo-hidden");

    if (this.savedState) {
      if (this.savedState.layers) this.api.setLayerFlags(this.savedState.layers);
      this.api.setScen(this.savedState.scen);
      this.api.setCowN(this.savedState.cowN);
      this.savedState = null;
    }
    if (this.api.clearSelection) this.api.clearSelection();
    if (this.api.fitDistrict) this.api.fitDistrict([18, 18]);
    if (this.api.map && typeof this.api.map.invalidateSize === "function") {
      var self = this;
      setTimeout(function () { self.api.map.invalidateSize(); }, 80);
    }
  };

  DemoController.prototype.refreshCurrentStepData = function () {
    if (!this.active) return;
    var core = this.api.getCore();
    if (!core) return;
    var st = this.api.getState();
    this.steps = buildDemoSteps(core, this.api.getYol(), {
      matchedScenarioId: st.matchedScenarioId,
      districtSlug: st.district
    });
    this._renderStepUi(this.stepIdx);
  };

  DemoController.prototype._renderPills = function () {
    var wrap = this._el("demoStepPills");
    if (!wrap) return;
    var self = this;
    wrap.innerHTML = this.steps.map(function (st, idx) {
      var cls = "demo-step-pill" + (idx === self.stepIdx ? " active" : (idx < self.stepIdx ? " done" : ""));
      return '<button type="button" class="' + cls + '" data-demo-step="' + idx + '">' + esc(st.pill) + "</button>";
    }).join("");
    if (typeof wrap.querySelectorAll === "function") {
      wrap.querySelectorAll("[data-demo-step]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          self.goTo(Number(btn.getAttribute("data-demo-step")));
        });
      });
    }
  };

  DemoController.prototype._renderStepUi = function (idx) {
    var step = this.steps[idx];
    if (!step) return;

    var tag = this._el("demoStepTag");
    var src = this._el("demoSourceTag");
    var title = this._el("demoStepTitle");
    var text = this._el("demoStepText");
    var kpis = this._el("demoStepKpis");
    var fin = this._el("demoFinalActions");
    var ppBtn = this._el("btnDemoPlayPause");

    if (tag) tag.textContent = "ADIM " + (idx + 1) + " / " + this.steps.length;
    if (src) src.textContent = step.source || "";
    if (title) title.textContent = step.title || "";
    if (text) text.textContent = step.text || "";
    if (kpis) {
      kpis.innerHTML = (step.kpis || []).map(function (k) {
        return (
          '<div class="demo-kpi">' +
            '<div class="lbl">' + esc(k.lbl) + "</div>" +
            '<div class="val">' + esc(k.val) + "</div>" +
            '<div class="sub">' + esc(k.sub) + "</div>" +
          "</div>"
        );
      }).join("");
    }
    if (fin) {
      fin.style.display = idx === this.steps.length - 1 ? "flex" : "none";
    }
    if (ppBtn) {
      ppBtn.textContent = this.playing ? "⏸ Duraklat" : (this.stepIdx >= this.steps.length - 1 ? "▶ Tekrar" : "▶ Devam Et");
    }
    this._renderPills();
  };

  DemoController.prototype.goTo = function (idx) {
    if (!this.steps.length) return;
    var clamped = Math.max(0, Math.min(this.steps.length - 1, Number(idx) || 0));
    this.stepIdx = clamped;
    this.pausedElapsed = 0;
    this.stepStartedAt = Date.now();

    var step = this.steps[clamped];
    if (step.scen) this.api.setScen(step.scen);
    if (step.cowN != null) this.api.setCowN(step.cowN);
    if (step.layers) this.api.setLayerFlags(step.layers);
    if (step.clearSelection && this.api.clearSelection) this.api.clearSelection();
    if (step.focusSira != null && this.api.focusPlanPointBySira) {
      this.api.focusPlanPointBySira(step.focusSira);
    } else if (step.fitDistrict && this.api.fitDistrict) {
      this.api.fitDistrict([32, 32]);
    }

    this._renderStepUi(clamped);
    var fill = this._el("demoProgressFill");
    if (fill) fill.style.width = clamped === this.steps.length - 1 && !this.playing ? "100%" : "0%";
  };

  DemoController.prototype.next = function () {
    if (this.stepIdx < this.steps.length - 1) {
      this.goTo(this.stepIdx + 1);
    } else {
      this.pause();
      var fill = this._el("demoProgressFill");
      if (fill) fill.style.width = "100%";
    }
  };

  DemoController.prototype.prev = function () {
    this.goTo(Math.max(0, this.stepIdx - 1));
  };

  DemoController.prototype.pause = function () {
    if (!this.playing) return;
    this.playing = false;
    this.pausedElapsed = Date.now() - this.stepStartedAt;
    this._stopTimer();
    this._renderStepUi(this.stepIdx);
  };

  DemoController.prototype.resume = function () {
    if (!this.active) return;
    if (this.stepIdx >= this.steps.length - 1 && this.pausedElapsed >= this.stepMs - 100) {
      this.playing = true;
      this.goTo(0);
      this._startTimer();
      return;
    }
    this.playing = true;
    this.stepStartedAt = Date.now() - this.pausedElapsed;
    this._startTimer();
    this._renderStepUi(this.stepIdx);
  };

  DemoController.prototype.togglePlayPause = function () {
    if (this.playing) this.pause();
    else this.resume();
  };

  DemoController.prototype.setSpeedMs = function (ms) {
    if (!isFinite(Number(ms)) || Number(ms) < 2000) return;
    this.stepMs = Number(ms);
    var badge = this._el("demoDistrictBadge");
    var core = this.api.getCore();
    if (badge && core) {
      badge.textContent = ((core.meta || {}).ad || "") + " · GBA k=0,75 · Sabit Hız (" + Math.round(this.stepMs / 1000) + " sn)";
    }
    this.stepStartedAt = Date.now();
    this.pausedElapsed = 0;
  };

  DemoController.prototype._startTimer = function () {
    this._stopTimer();
    var self = this;
    if (typeof setInterval !== "function") return;
    this.stepStartedAt = Date.now() - this.pausedElapsed;
    this.tickTimer = setInterval(function () {
      if (!self.active || !self.playing) return;
      var elapsed = Date.now() - self.stepStartedAt;
      var pct = Math.min(100, Math.max(0, (elapsed / self.stepMs) * 100));
      var fill = self._el("demoProgressFill");
      if (fill) fill.style.width = pct.toFixed(1) + "%";
      if (elapsed >= self.stepMs) {
        if (self.stepIdx < self.steps.length - 1) {
          self.goTo(self.stepIdx + 1);
        } else {
          self.pausedElapsed = self.stepMs;
          self.playing = false;
          self._stopTimer();
          self._renderStepUi(self.stepIdx);
        }
      }
    }, 100);
  };

  DemoController.prototype._stopTimer = function () {
    if (this.tickTimer && typeof clearInterval === "function") {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  };

  function toggleBrowserFullscreen() {
    if (typeof document === "undefined") return;
    var rootEl = document.documentElement;
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      try { document.exitFullscreen().catch(function () {}); } catch (_e) {}
    } else if (rootEl && typeof rootEl.requestFullscreen === "function") {
      try { rootEl.requestFullscreen().catch(function () {}); } catch (_e) {}
    }
  }

  // ---- G14: Plan Çıktısı (CSV İndir + Yazdırılabilir Sayfa) ----
  function escapeCsvField(val) {
    var s = val == null ? "" : String(val);
    // Excel / LibreOffice formül enjeksiyonunu engelle (=, +, -, @, sekme, CR; saf negatif sayılar hariç)
    if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function findAdayByOsmId(core, osmId) {
    if (!core || !core.aday || osmId == null) return null;
    var feats = core.aday.features || [];
    for (var i = 0; i < feats.length; i++) {
      if ((feats[i].properties || {}).osm_id === osmId) return feats[i].properties;
    }
    return null;
  }

  function findRotaByOsmId(core, osmId) {
    if (!core || !core.rota || osmId == null) return null;
    var feats = core.rota.features || [];
    for (var i = 0; i < feats.length; i++) {
      if ((feats[i].properties || {}).osm_id === osmId) return feats[i];
    }
    return null;
  }

  function findPlanKapsamaByOsmId(core, osmId) {
    if (!core || !core.plan || osmId == null) return null;
    var feats = core.plan.features || [];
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

  function resolveScenarioContext(core, opts) {
    opts = opts || {};
    var senaryolar = (core && core.senaryolar) || [];
    if (opts.matchedScenarioId != null && senaryolar.length) {
      var sc = senaryolar.find(function (s) { return Number(s.id) === Number(opts.matchedScenarioId); });
      if (sc) {
        return {
          code: "senaryo" + sc.id,
          label: "Eşleşen Senaryo #" + sc.id + " (M" + fmtDec(sc.M, 1) + "; PGA " + fmtDec(sc.pga_medyan_ilce_g, 3) + " g)",
          detail: "R_jb: " + fmtDec(sc.rjb_ilce_km, 1) + " km · Merkez: " + fmtDec(sc.merkez_km, 0) +
            " km · Beklenen yıkılan bina tahmini: " + fmtInt(sc.beklenen_yikilan_bina) +
            " (COW sıralaması 55 senaryoya karşı dayanıklıdır)",
          matched: sc
        };
      }
    }
    if (opts.scen === "m76") {
      var m76Count = senaryolar.filter(function (s) { return Number(s.M) === 7.6; }).length || 11;
      return {
        code: "m76",
        label: "Yalnız M7,6 (" + m76Count + " senaryo)",
        detail: "Marmara fayında M7,6 alt kümesi için yol kapanma filtresi; COW seçimi 55 senaryo üzerinde dayanıklıdır",
        matched: null
      };
    }
    return {
      code: "tum55",
      label: "Tüm 55 Senaryo (M6,8–7,6)",
      detail: "ASB14 yer hareketi ve k = 0,75 GBA enkaz kapanması üzerinden 55-senaryo topluluğu",
      matched: null
    };
  }

  function buildCowPlanRows(core, opts) {
    opts = opts || {};
    if (!core || !core.plan_sebeke) return [];
    var meta = core.meta || {};
    var districtName = meta.ad || opts.districtSlug || "İstanbul";
    var cowN = opts.cowN == null ? 10 : Math.max(1, Math.min(10, Number(opts.cowN) || 10));
    var scenCtx = resolveScenarioContext(core, opts);

    var feats = (core.plan_sebeke.features || []).slice().sort(function (a, b) {
      return Number((a.properties || {}).sira || 0) - Number((b.properties || {}).sira || 0);
    }).slice(0, cowN);

    return feats.map(function (feat) {
      var p = feat.properties || {};
      var coords = (feat.geometry || {}).coordinates || [];
      var lon = coords.length >= 2 ? Number(coords[0]) : null;
      var lat = coords.length >= 2 ? Number(coords[1]) : null;

      var aday = findAdayByOsmId(core, p.osm_id);
      var rotaFeat = findRotaByOsmId(core, p.osm_id);
      var rp = rotaFeat ? (rotaFeat.properties || {}) : null;
      var planKaps = findPlanKapsamaByOsmId(core, p.osm_id);
      var yedekler = planKaps ? findYedeklerByPlanSira(core, (planKaps.properties || {}).sira) : [];

      var ad = placeLabel(p.ad, p.tur);
      var rawTur = p.tur || "";
      var tur = rawTur ? turLabel(rawTur) : "—";
      var dayFrac = p.dayaniklilik != null ? Number(p.dayaniklilik) : null;
      var dayPct = dayFrac != null ? fmtPct(dayFrac, 1) : "—";

      var isCemRow = /cemetery|grave_yard/i.test(String(rawTur)) || /mezarl/i.test(String(ad));
      var erisimDurumu;
      if (rp) {
        erisimDurumu = "Eşleşen ön-hesaplı güzergâh açık kalma olasılığı " + fmtPct(rp.rota_acik_oran, 1) +
          " (" + fmtInt(rp.uzunluk_m) + " m, ort. p_kapalı " + fmtPct(rp.ort_p_kapali, 2) + ")";
      } else {
        erisimDurumu = "Bu plan noktası için ön-hesaplı güzergâh yok — erişim olasılığı " + dayPct +
          " (1.100 Monte Carlo gerçekleşme tahmini)";
      }
      if (isCemRow) {
        erisimDurumu += " [UYARI: OSM mezarlık alanı, saha izni gerekir]";
      }

      var yedekStr = yedekler.length
        ? yedekler.map(function (yf) {
            var yp = yf.properties || {};
            return "Alt.Konum #" + yp.yedek_sira + " " + (yp.ad || turLabel(yp.tur) || "İsimsiz") + " (" + fmtInt(yp.mesafe_m) + " m)";
          }).join(" | ")
        : "Eşleşen alternatif konum yok";

      return {
        sira: Number(p.sira),
        ilce: districtName,
        senaryo: scenCtx.label,
        osm_id: p.osm_id,
        konum_adi: ad,
        alan_turu: tur,
        enlem_lat: lat != null && isFinite(lat) ? lat.toFixed(6) : "",
        boylam_lon: lon != null && isFinite(lon) ? lon.toFixed(6) : "",
        karsilanan_nufus_tahmin: p.ortalama_karsilanan_kisi != null ? Math.round(Number(p.ortalama_karsilanan_kisi)) : "",
        kapasite_tavan_varsayim: "8000 (VARSAYIM)",
        dayaniklilik_erisim_olasiligi: dayFrac != null && isFinite(dayFrac) ? dayFrac.toFixed(4) : "",
        dayaniklilik_yuzde: dayPct,
        erisim_yolu_durumu: erisimDurumu,
        ip07b_rota_acik_oran: rp && rp.rota_acik_oran != null ? Number(rp.rota_acik_oran).toFixed(4) : "",
        ip07b_rota_uzunluk_m: rp && rp.uzunluk_m != null ? Math.round(Number(rp.uzunluk_m)) : "",
        alan_m2: aday && aday.alan_m2 != null ? Math.round(Number(aday.alan_m2)) : "",
        guvenli_m2: aday && aday.guvenli_m2 != null ? Math.round(Number(aday.guvenli_m2)) : "",
        deniz_erisim: aday ? (aday.deniz_erisim ? "Evet" : "Hayır") : "",
        yedek_ozet: yedekStr,
        veri_etiketi: "SENTETİK şebeke kaybı vekili; olasılık tahmini (gba_k075, k=0,75; gerçek operatör saha verisi değildir)"
      };
    });
  }

  function buildExportFilename(slug, opts) {
    opts = opts || {};
    var cleanSlug = String(slug || "istanbul").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    var cowN = opts.cowN == null ? 10 : Math.max(1, Math.min(10, Number(opts.cowN) || 10));
    var scenTag = opts.matchedScenarioId != null
      ? ("senaryo" + Number(opts.matchedScenarioId))
      : (opts.scen === "m76" ? "m76" : "tum55");
    return "cow_plan_" + cleanSlug + "_" + scenTag + "_N" + cowN + "_sentetik_tahmin.csv";
  }

  function generatePlanCsv(core, opts) {
    var rows = buildCowPlanRows(core, opts);
    var headers = [
      "sira",
      "ilce",
      "senaryo",
      "osm_id",
      "konum_adi",
      "alan_turu",
      "enlem_lat",
      "boylam_lon",
      "karsilanan_nufus_tahmin",
      "kapasite_tavan_varsayim",
      "dayaniklilik_erisim_olasiligi",
      "erisim_yolu_durumu",
      "ip07b_rota_acik_oran",
      "ip07b_rota_uzunluk_m",
      "alan_m2",
      "guvenli_m2",
      "deniz_erisim",
      "yedek_ozet",
      "veri_etiketi"
    ];
    var lines = [headers.join(",")];
    rows.forEach(function (r) {
      lines.push(headers.map(function (h) {
        return escapeCsvField(r[h]);
      }).join(","));
    });
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function buildIlkSokaklarRows(core, sokak, opts) {
    opts = opts || {};
    if (!sokak || !Array.isArray(sokak.features)) return [];
    var meta = (core && core.meta) || {};
    var districtName = meta.ad || opts.districtSlug || "İstanbul";
    var kmLimit = opts.sokakKm == null ? 2.0 : Math.max(0.25, Math.min(20, Number(opts.sokakKm) || 2.0));

    var filtered = sokak.features.filter(function (f) {
      return Number((f.properties || {}).km_kumulatif) <= kmLimit + 1e-9;
    }).sort(function (a, b) {
      return Number((a.properties || {}).sira || 0) - Number((b.properties || {}).sira || 0);
    });

    return filtered.map(function (f) {
      var p = f.properties || {};
      var coords = (f.geometry || {}).coordinates || [];
      var mid = coords.length ? coords[Math.floor(coords.length / 2)] : [null, null];
      if (Array.isArray(mid) && Array.isArray(mid[0])) mid = mid[0];
      var lon = mid && mid[0] != null ? Number(mid[0]) : null;
      var lat = mid && mid[1] != null ? Number(mid[1]) : null;
      return {
        sira: Number(p.sira),
        ilce: districtName,
        butce_km: kmLimit.toFixed(2),
        tur: highwayLabel(p.tur),
        uzunluk_m: p.uzunluk_m != null ? Number(p.uzunluk_m).toFixed(1) : "",
        km_kumulatif: p.km_kumulatif != null ? Number(p.km_kumulatif).toFixed(3) : "",
        secilme_payi: p.secilme_payi != null ? Number(p.secilme_payi).toFixed(4) : "",
        enlem_lat: lat != null && isFinite(lat) ? lat.toFixed(6) : "",
        boylam_lon: lon != null && isFinite(lon) ? lon.toFixed(6) : "",
        ilce_ici: p.ilce_ici === false ? "Hayır" : "Evet",
        veri_etiketi: "SENTETİK enkaz/yol kapanma modeli (G8 ön plan); olasılık tahmini (gba_k075, k=0,75)"
      };
    });
  }

  function buildSokakExportFilename(slug, opts) {
    opts = opts || {};
    var cleanSlug = String(slug || "istanbul").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    var kmLimit = opts.sokakKm == null ? 2.0 : Math.max(0.25, Math.min(20, Number(opts.sokakKm) || 2.0));
    var kmTag = kmLimit.toFixed(2).replace(".", "_");
    return "ilk_sokaklar_" + cleanSlug + "_ilk" + kmTag + "km_sentetik_tahmin.csv";
  }

  function generateIlkSokaklarCsv(core, sokak, opts) {
    var rows = buildIlkSokaklarRows(core, sokak, opts);
    var headers = [
      "sira",
      "ilce",
      "butce_km",
      "tur",
      "uzunluk_m",
      "km_kumulatif",
      "secilme_payi",
      "enlem_lat",
      "boylam_lon",
      "ilce_ici",
      "veri_etiketi"
    ];
    var lines = [headers.join(",")];
    rows.forEach(function (r) {
      lines.push(headers.map(function (h) {
        return escapeCsvField(r[h]);
      }).join(","));
    });
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function buildIlkSokaklarPrintSection(core, sokak, opts) {
    if (!sokak || !Array.isArray(sokak.features)) return "";
    var kmLimit = opts.sokakKm == null ? 2.0 : Math.max(0.25, Math.min(20, Number(opts.sokakKm) || 2.0));
    var rows = buildIlkSokaklarRows(core, sokak, opts);
    var shown = rows.length > 80 ? rows.slice(0, 60) : rows;
    var ip34 = (core && core.ip34_ozet) || {};
    var od = ip34.ornek_disi || {};
    var onp = od.onplan || {};
    var sin = od.sinif || {};

    var trHtml = shown.map(function (r) {
      return (
        "<tr>" +
          "<td class=\"num\">#" + esc(r.sira) + "</td>" +
          "<td>" + esc(r.tur) + "</td>" +
          "<td class=\"num\">" + esc(r.uzunluk_m) + " m</td>" +
          "<td class=\"num\">" + esc(r.km_kumulatif) + " km</td>" +
          "<td class=\"num\">" + fmtPct(Number(r.secilme_payi), 1) + "</td>" +
          "<td class=\"mono\">" + esc(r.enlem_lat) + ", " + esc(r.boylam_lon) + "</td>" +
        "</tr>"
      );
    }).join("");

    var truncNote = rows.length > 80
      ? ("<tr><td colspan=\"6\" class=\"muted\">Yazdırma okunabilirliği için ilk " + esc(shown.length) +
         " / " + esc(rows.length) + " sokak gösterildi; tam liste için 'İlk Sokaklar CSV' çıktısını kullanınız.</td></tr>")
      : "";

    return (
      "<div style=\"margin-top:14px;border-top:2px solid #0f172a;padding-top:10px;\">" +
        "<div class=\"eyebrow\">BÖLÜM 2 · G8 ENKAZ KALDIRMA ÖN PLANI</div>" +
        "<h2 style=\"margin:2px 0 6px;font-size:15px;\">İlk Açılacak Sokaklar (İlk " + fmtDec(kmLimit, 2) +
          " km · " + fmtInt(rows.length) + " parça · tahmin)</h2>" +
        "<div class=\"meta-line\" style=\"margin-bottom:8px;\">" +
          "%99 bina erişimi medyan temizlik — Ön plan: <b>" + fmtDec(onp.bina_yuzde99_km_medyan, 2) +
          " km</b> (Ana caddeler önce: " + fmtDec(sin.bina_yuzde99_km_medyan, 1) + " km) · SENTETİK enkaz modeli (k = 0,75)." +
        "</div>" +
        "<table class=\"plan-table\">" +
          "<thead><tr>" +
            "<th class=\"num\">Sıra</th><th>Yol Türü</th><th class=\"num\">Uzunluk</th>" +
            "<th class=\"num\">Kümülatif km</th><th class=\"num\">Seçilme Payı</th><th>Orta Nokta (Lat, Lon)</th>" +
          "</tr></thead>" +
          "<tbody>" + trHtml + truncNote + "</tbody>" +
        "</table>" +
      "</div>"
    );
  }

  function buildPrintableBodyFragment(core, opts) {
    opts = opts || {};
    var rows = buildCowPlanRows(core, opts);
    var meta = (core && core.meta) || {};
    var districtName = meta.ad || opts.districtSlug || "İstanbul";
    var scenCtx = resolveScenarioContext(core, opts);
    var cowN = rows.length;
    var isR600 = opts.ip14Mode && String(opts.ip14Mode).indexOf("_r600") !== -1;
    var ip14Key = isR600 ? opts.ip14Mode : (opts.ip14Energy || opts.ip14Mode || "enerji0.275_r1000");
    var hazSonuc = ((core && core.ip14_enerji_hazus && core.ip14_enerji_hazus.sonuc) || {});
    var ip14Blk = hazSonuc[ip14Key] ||
      (((core && core.ip14_ozet && core.ip14_ozet.sonuc) || {})[ip14Key]) ||
      (((core && core.ip14_ozet && core.ip14_ozet.sonuc) || {})["enerji0.275_r1000"]) || {};
    var condText = (function () {
      if (ip14Key === "enerji0.0_r1000" || ip14Key === "enerji0.0_r600") return "elektrik kaybı = %0";
      if (ip14Key === "enerji0.1_r1000") return "elektrik kaybı = %10 [VARSAYIM]";
      if (ip14Key === "enerji0.275_r1000" || ip14Key === "enerji0.275_r600") return "elektrik kaybı = %27,5 [VARSAYIM]";
      if (ip14Key === "enerji0.5_r1000") return "elektrik kaybı = %50 [VARSAYIM]";
      if (ip14Key === "enerji0.75_r1000") return "elektrik kaybı = %75 [VARSAYIM]";
      if (ip14Key === "enerjihazus_essm_ankrajli_r1000") return "Hazus ankrajlı TM (" + fmtPct(((hazSonuc.p_enerji_hazus_essm_ankrajli_nufus_agirlikli || {}).ortalama), 1) + ")";
      if (ip14Key === "enerjihazus_r1000") return "Hazus ankrajsız TM (" + fmtPct(((hazSonuc.p_enerji_hazus_nufus_agirlikli || {}).ortalama), 1) + ")";
      return ip14Key;
    })();
    var dis10 = ((ip14Blk.dis_ornek_karsilanan_kayip_payi || {})[String(cowN >= 10 ? 10 : (cowN >= 5 ? 5 : 3))]) || {};
    var disKeyLabel = cowN >= 10 ? "10" : (cowN >= 5 ? "5" : "3");
    var ip27 = ((core && core.ip27_pga && core.ip27_pga.kap1000 && core.ip27_pga.kap1000.sonuc) || {});
    var ank = ip27.elektrik_pga_essm_ankrajsiz_tm_kesik_pay || {};
    var dog = (core && core.dogrulama) || {};
    var dogDy10 = ((dog.yontemler || {}).dayanikli || {})["10"] || {};

    var tableRowsHtml = rows.map(function (r) {
      return (
        "<tr>" +
          "<td class=\"num\"><strong>#" + esc(r.sira) + "</strong></td>" +
          "<td><strong>" + esc(r.konum_adi) + "</strong><br/><span class=\"muted\">" + esc(r.alan_turu) +
            " · OSM " + esc(r.osm_id) + "</span></td>" +
          "<td class=\"mono\">" + esc(r.enlem_lat) + ", " + esc(r.boylam_lon) + "</td>" +
          "<td class=\"num\">" + (r.alan_m2 !== "" ? fmtInt(r.alan_m2) + " m²<br/><span class=\"muted\">güv: " + fmtInt(r.guvenli_m2) + " m²</span>" : "—") + "</td>" +
          "<td class=\"num\"><strong>" + fmtInt(r.karsilanan_nufus_tahmin) + "</strong><br/><span class=\"muted\">tahmin (VARSAYIM 8.000)</span></td>" +
          "<td class=\"num\"><strong>" + esc(r.dayaniklilik_yuzde) + "</strong></td>" +
          "<td>" + esc(r.erisim_yolu_durumu) + (r.yedek_ozet !== "—" ? "<br/><span class=\"muted\">Yedek: " + esc(r.yedek_ozet) + "</span>" : "") + "</td>" +
        "</tr>"
      );
    }).join("");

    var totalServedSum = rows.reduce(function (acc, r) {
      return acc + (Number(r.karsilanan_nufus_tahmin) || 0);
    }, 0);

    return (
      "<div class=\"sheet\">" +
        "<header class=\"sheet-head\">" +
          "<div>" +
            "<div class=\"eyebrow\">AFET İLETİŞİM KDS · OPERASYONEL PROTOTİP ÇIKTISI (gba_k075)</div>" +
            "<h1>" + esc(districtName) + " — Deprem Öncesi COW Konuşlandırma Listesi (N = " + esc(cowN) + ")</h1>" +
            "<div class=\"meta-line\"><strong>Senaryo:</strong> " + esc(scenCtx.label) + " · " + esc(scenCtx.detail) + "</div>" +
          "</div>" +
          "<div class=\"stamp\">Varyant: <code>gba_k075</code><br/>k = 0,75 · GBA envanteri</div>" +
        "</header>" +
        "<div class=\"warn-banner\" role=\"note\">" +
          "<strong>Dürüstlük ve Veri Etiketi:</strong> Bu belge operasyonel araç prototipi çıktısıdır; gerçek operatör baz istasyonu verisi değildir. " +
          "Mevcut saha katmanı <strong>SENTETİK</strong> (nüfusa göre üretilmiş), bina yıkımı ve karşılanan nüfus değerleri " +
          "İBB 2019 senaryosuna kalibre <strong>olasılık tahminidir</strong>. Kapasite tavanı <strong>VARSAYIM</strong> (8.000 kişi), " +
          "yol kapanma katsayısı k = 0,75 (6 Şubat Adıyaman sınamasında κ ≈ 0,2–0,3); iletim/hub bağımlılığı modelde yoktur." +
        "</div>" +
        "<section class=\"kpi-strip\">" +
          "<div class=\"kpi\">" +
            "<div class=\"k\">İlçe Nüfusu ve SENTETİK Saha</div>" +
            "<div class=\"v\">" + fmtInt(ip27.nufus) + " kişi · " + fmtInt(ip27.sentetik_saha) + " saha</div>" +
            "<div class=\"s\">Fiziksel kayıp tahmini: " + fmtPct(ip27.saha_fiziksel_kayip_payi_ort, 1) + "</div>" +
          "</div>" +
          "<div class=\"kpi\">" +
            "<div class=\"k\">Hazus ESSM Elektriksiz Saha Payı</div>" +
            "<div class=\"v\">6. sa: " + fmtPct(ank["6s"], 1) + " → 72. sa: " + fmtPct(ank["72s"], 1) + "</div>" +
            "<div class=\"s\">Ankrajsız trafo merkezi varsayımı (ip27_pga)</div>" +
          "</div>" +
          "<div class=\"kpi\">" +
            "<div class=\"k\">Dış Örnek Payı (" + disKeyLabel + " COW, tahmin)</div>" +
            "<div class=\"v\">" + fmtPct((dis10.sebeke_kaybi_bilen || {}).ortalama, 1) + " vs " + fmtPct((dis10.nufus_odakli_ip13 || {}).ortalama, 1) + "</div>" +
            "<div class=\"s\">Koşul: " + esc(condText) + " · " + (isR600 ? "600 m" : "1 km") + " · Medyan kayıp: " + fmtInt(ip14Blk.kayip_nufus_medyan) + " kişi</div>" +
          "</div>" +
          "<div class=\"kpi\">" +
            "<div class=\"k\">6 Şubat Adıyaman Mühürlü Sınama</div>" +
            "<div class=\"v\">" + fmtPct(dogDy10.hasarli_bina_kapsama, 1) + " hasarlı bina</div>" +
            "<div class=\"s\">Toplam kapsama: " + fmtPct(dogDy10.kapsama, 1) + " (10 dayanıklı COW)</div>" +
          "</div>" +
        "</section>" +
        "<table class=\"plan-table\">" +
          "<thead><tr>" +
            "<th class=\"num\">Sıra</th>" +
            "<th>Konum Adı / Alan Türü</th>" +
            "<th>WGS84 Koordinat (Lat, Lon)</th>" +
            "<th class=\"num\">Alan (Güvenli)</th>" +
            "<th class=\"num\">Karşılanan Nüfus (Tahmin)</th>" +
            "<th class=\"num\">Erişim Olasılığı</th>" +
            "<th>Erişim Yolu Durumu ve Yedekler</th>" +
          "</tr></thead>" +
          "<tbody>" + tableRowsHtml + "</tbody>" +
          "<tfoot><tr>" +
            "<td colspan=\"4\"><strong>İlk " + esc(cowN) + " COW Noktası Toplam Satır Kapasitesi (örtüşmesiz nokta toplamı tahmini)</strong></td>" +
            "<td class=\"num\"><strong>" + fmtInt(totalServedSum) + "</strong></td>" +
            "<td colspan=\"2\" class=\"muted\">Gerçek saha örtüşmesi düşülerek hesaplanan kümülatif şebeke payı için üstteki ip14 özetine bakınız.</td>" +
          "</tr></tfoot>" +
        "</table>" +
        (opts.sokak ? buildIlkSokaklarPrintSection(core, opts.sokak, opts) : "") +
        "<footer class=\"sheet-foot\">" +
          "<strong>Kaynak dosyaları:</strong> plan_sebeke.geojson, aday.geojson, rota.geojson, yedek.geojson, senaryolar.json, ip14_ozet.json, ip14_ozet_enerji_hazus.json, ip27_ozet_pga_saha785_kap1000.json, dogrulama.json, ilk_sokaklar.geojson, ip34_ozet.json (" +
          esc(meta.out_klasor || "gba_k075") + "). " +
          "Yalnız SENTETİK ve olasılık tabanlı ön planlama çıktısıdır." +
        "</footer>" +
      "</div>"
    );
  }

  function generatePrintableHtml(core, opts) {
    opts = opts || {};
    var districtName = ((core && core.meta && core.meta.ad) || opts.districtSlug || "İstanbul");
    var bodyFrag = buildPrintableBodyFragment(core, opts);
    return (
      "<!DOCTYPE html>\n" +
      "<html lang=\"tr\">\n<head>\n" +
      "<meta charset=\"utf-8\"/>\n" +
      "<meta name=\"robots\" content=\"noindex, nofollow\"/>\n" +
      "<title>" + esc(districtName) + " — COW Plan Çıktısı (SENTETİK · tahmin)</title>\n" +
      "<style>\n" +
      "  @page { size: A4 landscape; margin: 11mm; }\n" +
      "  * { box-sizing: border-box; }\n" +
      "  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 14px; }\n" +
      "  .print-bar { max-width: 1120px; margin: 0 auto 10px; display: flex; justify-content: flex-end; gap: 8px; }\n" +
      "  .pbtn { border: 1px solid #334155; background: #0f172a; color: #fff; border-radius: 6px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; }\n" +
      "  .pbtn.sec { background: #fff; color: #0f172a; }\n" +
      "  .sheet { max-width: 1120px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; }\n" +
      "  .sheet-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }\n" +
      "  .eyebrow { font-size: 10px; font-weight: 800; letter-spacing: 0.06em; color: #0369a1; }\n" +
      "  h1 { margin: 2px 0 4px; font-size: 18px; }\n" +
      "  .meta-line { font-size: 11.5px; color: #334155; }\n" +
      "  .stamp { font-size: 11px; text-align: right; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 5px 8px; border-radius: 6px; white-space: nowrap; }\n" +
      "  .warn-banner { background: #fef3c7; border: 1px solid #f59e0b; border-left: 5px solid #d97706; border-radius: 6px; padding: 8px 10px; font-size: 11px; line-height: 1.42; color: #78350f; margin-bottom: 10px; }\n" +
      "  .kpi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }\n" +
      "  .kpi { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; }\n" +
      "  .kpi .k { font-size: 10px; color: #475569; font-weight: 700; }\n" +
      "  .kpi .v { font-size: 13px; font-weight: 800; color: #0f172a; margin: 2px 0; }\n" +
      "  .kpi .s { font-size: 10px; color: #475569; }\n" +
      "  .plan-table { width: 100%; border-collapse: collapse; font-size: 11px; }\n" +
      "  .plan-table th, .plan-table td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }\n" +
      "  .plan-table th { background: #e2e8f0; color: #0f172a; font-weight: 800; }\n" +
      "  .plan-table tbody tr:nth-child(even) { background: #f8fafc; }\n" +
      "  .plan-table tfoot td { background: #f1f5f9; font-size: 10.5px; }\n" +
      "  .num { text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }\n" +
      "  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; white-space: nowrap; }\n" +
      "  .muted { color: #475569; font-size: 10px; }\n" +
      "  .sheet-foot { margin-top: 9px; font-size: 10px; color: #475569; border-top: 1px solid #cbd5e1; padding-top: 6px; }\n" +
      "  @media print {\n" +
      "    body { background: #fff; padding: 0; }\n" +
      "    .no-print { display: none !important; }\n" +
      "    .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }\n" +
      "  }\n" +
      "</style>\n</head>\n<body>\n" +
      "<div class=\"print-bar no-print\">" +
        "<button type=\"button\" class=\"pbtn\" onclick=\"window.print()\">&#128424; Yazdır / PDF Olarak Kaydet</button>" +
        "<button type=\"button\" class=\"pbtn sec\" onclick=\"window.close()\">Kapat</button>" +
      "</div>\n" +
      bodyFrag + "\n" +
      "</body>\n</html>\n"
    );
  }

  function wireBrowserUi() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    var api = window.__ONPLAN_API;
    if (!api) return;

    var demo = new DemoController(api);
    window.__ONPLAN_DEMO = demo;

    var prevReady = window.__ONPLAN_ON_DATA_READY;
    var pendingAutoDemo = false;
    var customSpeedMs = null;
    try {
      var qs = new URLSearchParams((window.location || {}).search || "");
      if (qs.get("demo") === "1") pendingAutoDemo = true;
      var qHiz = qs.get("hiz");
      if (qHiz && isFinite(Number(qHiz)) && Number(qHiz) >= 3) {
        var secVal = Math.round(Number(qHiz));
        var msVal = String(secVal * 1000);
        customSpeedMs = secVal * 1000;
        var sel = document.getElementById("demoSpeedSel");
        if (sel) {
          var hasOpt = false;
          if (sel.options && sel.options.length) {
            for (var oi = 0; oi < sel.options.length; oi++) {
              if (String(sel.options[oi].value) === msVal) {
                hasOpt = true;
                break;
              }
            }
          }
          if (!hasOpt && typeof document.createElement === "function" && typeof sel.appendChild === "function") {
            var opt = document.createElement("option");
            opt.value = msVal;
            opt.textContent = secVal + " sn/adım (özel)";
            sel.appendChild(opt);
          }
          sel.value = msVal;
        }
      }
    } catch (_e) {}
    if (customSpeedMs) demo.stepMs = customSpeedMs;

    window.__ONPLAN_ON_DATA_READY = function (slug, kind) {
      if (typeof prevReady === "function") prevReady(slug, kind);
      if (kind === "core") {
        resetDistrictEngines(slug);
      }
      if (demo.active) {
        demo.refreshCurrentStepData();
      } else if (pendingAutoDemo && api.getCore() && (kind === "core" || kind === "yol" || api.getYol())) {
        // Yavaş 3G'de yol.js'i beklemeden core gelir gelmez demoyu başlat
        pendingAutoDemo = false;
        demo.start();
      }
    };

    // Küçük/mobil ekranda Harita Denetimlerini varsayılan daralt ki harita alanı geniş kalsın
    if (typeof window.innerWidth === "number" && window.innerWidth <= 768) {
      var mcBodyMob = document.getElementById("mcBody");
      var btnToggleMob = document.getElementById("btnToggleControls");
      if (mcBodyMob && mcBodyMob.classList && typeof mcBodyMob.classList.add === "function") {
        mcBodyMob.classList.add("collapsed");
      }
      if (btnToggleMob) btnToggleMob.innerHTML = "&#9656;";
    }

    // Eğer core senkron/erken yüklendiyse
    if (pendingAutoDemo && api.getCore()) {
      pendingAutoDemo = false;
      demo.start();
    }

    function onClick(id, fn) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    }

    function currentExportOpts() {
      var st = api.getState();
      return {
        districtSlug: st.district,
        scen: st.scen,
        matchedScenarioId: st.matchedScenarioId,
        cowN: st.cowN,
        sokakKm: st.sokakKm,
        ip14Mode: st.ip14Mode,
        ip14Energy: st.ip14Energy
      };
    }

    function triggerCsvDownload(csvText, filename) {
      if (typeof Blob === "function" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        var blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = filename;
        if (document.body && typeof document.body.appendChild === "function") {
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        } else {
          a.click();
        }
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
    }

    function downloadPlanCsv() {
      var core = api.getCore();
      if (!core) return;
      var opts = currentExportOpts();
      triggerCsvDownload(generatePlanCsv(core, opts), buildExportFilename(opts.districtSlug, opts));
    }

    function downloadIlkSokaklarCsv() {
      var core = api.getCore();
      if (!core) return;
      var opts = currentExportOpts();
      var readyP = typeof api.ensureSokakLoaded === "function"
        ? api.ensureSokakLoaded()
        : Promise.resolve(api.getSokak ? api.getSokak() : null);
      readyP.then(function (sokak) {
        if (!sokak) return;
        triggerCsvDownload(generateIlkSokaklarCsv(core, sokak, opts), buildSokakExportFilename(opts.districtSlug, opts));
      });
    }

    function closePrintFallback() {
      var modal = document.getElementById("printFallbackModal");
      if (modal) modal.hidden = true;
      if (document.body && document.body.classList) {
        document.body.classList.remove("print-fallback-open");
      }
    }

    function openPrintablePlan() {
      var core = api.getCore();
      if (!core) return;
      var opts = currentExportOpts();
      // Açılır pencere tarayıcı tarafından engellenmesin diye tıklama anında aç
      var win = typeof window.open === "function" ? window.open("", "_blank") : null;
      var readyP = typeof api.ensureSokakLoaded === "function"
        ? api.ensureSokakLoaded()
        : Promise.resolve(api.getSokak ? api.getSokak() : null);

      readyP.then(function (sokak) {
        var fullOpts = Object.assign({}, opts, { sokak: sokak });
        var htmlDoc = generatePrintableHtml(core, fullOpts);
        if (win && win.document) {
          win.document.open();
          win.document.write(htmlDoc);
          win.document.close();
          if (typeof win.focus === "function") win.focus();
          return;
        }
        // Açılır pencere engellenirse sayfa içi yazdırılabilir görünüm aç
        var modal = document.getElementById("printFallbackModal");
        var body = document.getElementById("printFallbackBody");
        if (modal && body) {
          if (demo.active) demo.stop();
          body.innerHTML = buildPrintableBodyFragment(core, fullOpts);
          modal.hidden = false;
          if (document.body && document.body.classList) {
            document.body.classList.add("print-fallback-open");
          }
          if (typeof window.print === "function") {
            setTimeout(function () { window.print(); }, 100);
          }
        }
      });
    }

    onClick("btnStartDemo", function () { demo.start(); });
    onClick("btnDemoPrev", function () { demo.prev(); });
    onClick("btnDemoNext", function () { demo.next(); });
    onClick("btnDemoPlayPause", function () { demo.togglePlayPause(); });
    onClick("btnDemoExit", function () { demo.stop(); });
    onClick("btnDemoFullscreen", toggleBrowserFullscreen);
    onClick("btnDemoReplay", function () {
      demo.playing = true;
      demo.goTo(0);
      demo._startTimer();
    });

    onClick("btnExportCsv", downloadPlanCsv);
    onClick("btnCardExportCsv", downloadPlanCsv);
    onClick("btnDemoCsv", downloadPlanCsv);
    onClick("btnExportSokakCsv", downloadIlkSokaklarCsv);
    onClick("btnPrintPlan", openPrintablePlan);
    onClick("btnCardPrintPlan", openPrintablePlan);
    onClick("btnDemoPrint", openPrintablePlan);
    onClick("btnFallbackDoPrint", function () {
      if (typeof window.print === "function") window.print();
    });
    onClick("btnFallbackClose", closePrintFallback);

    function escHtmlTool(s) {
      return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function fmtPctTool(v, d) {
      if (v === null || v === undefined || isNaN(v)) return "–";
      return "%" + (Number(v) * 100).toFixed(d != null ? d : 1).replace(".", ",");
    }

    function fmtIntTool(v) {
      if (v === null || v === undefined || isNaN(v)) return "–";
      return Math.round(Number(v)).toLocaleString("tr-TR");
    }

    var motorLoadPromises = {};
    function loadMotorScript(slug, kind) {
      var globalName = kind === "ip27" ? "__IST_MOTOR_IP27" : "__IST_MOTOR_IP14";
      var fileName = kind === "ip27" ? "motor_ip27.js" : "motor_ip14.js";
      var cacheKey = kind + ":" + slug;
      if (window[globalName] && window[globalName][slug]) {
        return Promise.resolve(window[globalName][slug]);
      }
      if (motorLoadPromises[cacheKey]) {
        return motorLoadPromises[cacheKey];
      }
      motorLoadPromises[cacheKey] = new Promise(function (resolve, reject) {
        var el = document.createElement("script");
        el.src = "data/istanbul/" + slug + "/" + fileName;
        el.async = true;
        el.onload = function () {
          var loaded = window[globalName] && window[globalName][slug];
          if (loaded) resolve(loaded);
          else reject(new Error(fileName + " yüklendi ancak veri bulunamadı (" + slug + ")."));
        };
        el.onerror = function () {
          delete motorLoadPromises[cacheKey];
          reject(new Error(fileName + " yüklenemedi (" + slug + ")."));
        };
        var host = document.head || document.body;
        if (host && typeof host.appendChild === "function") host.appendChild(el);
        else reject(new Error("Belge başlığı bulunamadı."));
      });
      return motorLoadPromises[cacheKey];
    }

    var livePlanLayer = (typeof L !== "undefined" && api.map && typeof L.layerGroup === "function")
      ? L.layerGroup().addTo(api.map)
      : null;
    var lastLiveResult = null;
    var lastLiveSlug = null;

    function clearLiveLayer() {
      if (livePlanLayer && typeof livePlanLayer.clearLayers === "function") {
        livePlanLayer.clearLayers();
      }
    }

    function drawLiveMarkers(res) {
      clearLiveLayer();
      if (!livePlanLayer || typeof L === "undefined") return;
      var chk = document.getElementById("chkLivePlanLayer");
      if (chk && !chk.checked) return;
      if (!res || !res.anaPlan) return;
      var coreNow = api.getCore();
      res.anaPlan.forEach(function (pt) {
        var ap = findAdayByOsmId(coreNow, pt.osm_id);
        var candLbl = ap ? placeLabel(ap.ad, ap.tur) : ("OSM " + pt.osm_id);
        var marker = L.circleMarker([pt.lat, pt.lon], {
          radius: 7,
          color: "#fef08a",
          weight: 2,
          fillColor: "#eab308",
          fillOpacity: 0.9,
        });
        marker.bindPopup(
          "<b>Canlı Motor COW #" + pt.sira + "</b> — " + escHtmlTool(candLbl) + " (SENTETİK aday)<br>" +
          "OSM ID: <code>" + escHtmlTool(pt.osm_id) + "</code><br>" +
          "Karşılanan kayıp (ort.): <b>" + fmtIntTool(pt.ortalama_karsilanan_kisi) + "</b> kişi<br>" +
          "Erişim dayanıklılığı: <b>" + fmtPctTool(pt.dayaniklilik, 1) + "</b><br>" +
          "<small>" + escHtmlTool(res.conditionText) + "</small>"
        );
        marker.addTo(livePlanLayer);
      });
    }

    function renderLiveIp14Result(slug, res) {
      lastLiveResult = res;
      lastLiveSlug = slug;
      var statusEl = document.getElementById("liveIp14Status");
      var boxEl = document.getElementById("liveIp14Result");
      var btnCsv = document.getElementById("btnExportLiveCsv");
      if (btnCsv) btnCsv.disabled = !(res && res.anaPlan && res.anaPlan.length);

      if (statusEl) {
        statusEl.textContent =
          districtNameTr(slug) + " · " + res.opts.nCow + " COW · " + fmtIntTool(res.opts.capacity) +
          " kişi kap. · " + res.opts.radiusM + " m yarıçap" +
          (res.excludedCount ? " · " + res.excludedCount + " mezarlık hariç" : "") +
          " (" + res.elapsed_ms + " ms, " + (res.nRealizations || 220) + " gerçekleşme · SENTETİK).";
      }
      if (!boxEl) return;

      var coreNow = api.getCore();
      var html =
        "<div class='condition-badge' style='margin-bottom:6px;'>" +
          "<b>Koşul:</b> " + escHtmlTool(res.conditionText) +
          " · Medyan kayıp nüfus: <b>" + fmtIntTool(res.kayip_nufus_medyan) + "</b>" +
        "</div>" +
        "<div class='kpi-row'>" +
          "<div class='kpi kpi--accent'><div class='kpi-k'>Şebeke kaybını bilen (canlı)</div>" +
            "<div class='kpi-v'>" + fmtPctTool(res.sebeke_kaybi_bilen.ortalama, 2) + "</div>" +
            "<div class='kpi-s'>Kötü %10 (batı/doğu kat ort.): " + fmtPctTool(res.sebeke_kaybi_bilen.kotu_p10, 2) + "</div></div>" +
          "<div class='kpi'><div class='kpi-k'>Yalnız nüfus odaklı (canlı)</div>" +
            "<div class='kpi-v'>" + fmtPctTool(res.nufus_odakli.ortalama, 2) + "</div>" +
            "<div class='kpi-s'>Fark: " + (res.fark_puan >= 0 ? "+" : "") + res.fark_puan.toFixed(2).replace(".", ",") + " puan</div></div>" +
        "</div>";

      if (res.anaPlan && res.anaPlan.length) {
        html += "<div class='table-scroll'><table class='data-table'><thead><tr>" +
          "<th>#</th><th>Aday Alan</th><th class='num'>Karş. kişi</th><th class='num'>Dayanıklılık</th><th>Koordinat</th>" +
          "</tr></thead><tbody>";
        res.anaPlan.forEach(function (p) {
          var ap = findAdayByOsmId(coreNow, p.osm_id);
          var lbl = ap ? placeLabel(ap.ad, ap.tur) : ("OSM " + p.osm_id);
          html += "<tr><td><b>" + p.sira + "</b></td><td>" + escHtmlTool(lbl) + "</td>" +
            "<td class='num'>" + fmtIntTool(p.ortalama_karsilanan_kisi) + "</td>" +
            "<td class='num'>" + fmtPctTool(p.dayaniklilik, 1) + "</td>" +
            "<td class='mono'>" + Number(p.lat).toFixed(5) + ", " + Number(p.lon).toFixed(5) + "</td></tr>";
        });
        html += "</tbody></table></div>";
      }
      boxEl.innerHTML = html;
      drawLiveMarkers(res);
    }

    var liveCowSlider = document.getElementById("liveCowN");
    var liveCowVal = document.getElementById("liveCowNVal");
    if (liveCowSlider && liveCowVal) {
      liveCowSlider.addEventListener("input", function () {
        liveCowVal.textContent = String(liveCowSlider.value);
      });
    }

    function resetDistrictEngines(newSlug) {
      if (lastLiveSlug && lastLiveSlug !== newSlug) {
        clearLiveLayer();
        lastLiveResult = null;
        lastLiveSlug = null;
        var lBox = document.getElementById("liveIp14Result");
        var lStatus = document.getElementById("liveIp14Status");
        var lCsv = document.getElementById("btnExportLiveCsv");
        if (lBox) lBox.innerHTML = "";
        if (lCsv) lCsv.disabled = true;
        if (lStatus) lStatus.textContent = "İlçe değişti (" + districtNameTr(newSlug) + "). Yeni ilçe için tarayıcıda yeniden hesaplayın.";
      }
      if (lastOpSlug && lastOpSlug !== newSlug) {
        clearOpLayer();
        lastOpResult = null;
        lastOpSlug = null;
        var oBox = document.getElementById("opResultBox");
        var oStatus = document.getElementById("opStatus");
        var oCsv = document.getElementById("btnExportOpCsv");
        if (oBox) oBox.innerHTML = "";
        if (oCsv) oCsv.disabled = true;
        if (oStatus) oStatus.textContent = "İlçe değişti (" + districtNameTr(newSlug) + "). Yeni ilçe için 72 saatlik hesabı tekrar çalıştırın.";
      }
    }

    function collectCemeteryOsmIds(core) {
      var out = [];
      if (!core || !core.aday || !Array.isArray(core.aday.features)) return out;
      core.aday.features.forEach(function (f) {
        var p = (f && f.properties) || {};
        if (/cemetery|grave_yard/i.test(String(p.tur || "")) || /mezarl/i.test(String(p.ad || ""))) {
          if (p.osm_id != null) out.push(p.osm_id);
        }
      });
      return out;
    }

    onClick("btnRunLiveIp14", function () {
      var st = api.getState();
      var slug = st.district || "bakirkoy";
      var btn = document.getElementById("btnRunLiveIp14");
      var statusEl = document.getElementById("liveIp14Status");
      var chkCem = document.getElementById("liveExcludeCemetery");
      var excludeCem = chkCem ? !!chkCem.checked : false;
      var excludedOsmIds = excludeCem ? collectCemeteryOsmIds(api.getCore()) : [];
      var opts = {
        nCow: Number((document.getElementById("liveCowN") || {}).value || 10),
        capacity: Number((document.getElementById("liveCapSel") || {}).value || 3500),
        radiusM: Number((document.getElementById("liveRadiusSel") || {}).value || 1000),
        energyMode: String((document.getElementById("liveEnergySel") || {}).value || "0.275"),
        excludedOsmIds: excludedOsmIds,
      };
      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = districtNameTr(slug) + " yerel hesap paketi yükleniyor ve tarayıcıda hesaplanıyor...";

      loadMotorScript(slug, "ip14").then(function (motor) {
        if (api.getState().district !== slug) return;
        if (typeof window.IP14Engine === "undefined") {
          throw new Error("IP14Engine yüklenemedi.");
        }
        var res = window.IP14Engine.solveLivePlan(motor, opts);
        if (api.getState().district !== slug) return;
        renderLiveIp14Result(slug, res);
      }).catch(function (err) {
        if (api.getState().district !== slug) return;
        if (statusEl) statusEl.textContent = "Hata: " + (err && err.message ? err.message : String(err));
      }).finally(function () {
        if (btn) btn.disabled = false;
      });
    });

    var chkLiveLayer = document.getElementById("chkLivePlanLayer");
    if (chkLiveLayer) {
      chkLiveLayer.addEventListener("change", function () {
        drawLiveMarkers(lastLiveResult);
      });
    }

    onClick("btnExportLiveCsv", function () {
      if (!lastLiveResult || !lastLiveResult.anaPlan) return;
      var lines = [
        ["sira", "ilce", "osm_id", "lat", "lon", "ortalama_karsilanan_kisi_tahmin", "erisim_dayaniklilik", "cow_sayisi", "kapasite_kisi_VARSAYIM", "yaricap_m", "enerji_kosulu", "etiket"].join(",")
      ];
      lastLiveResult.anaPlan.forEach(function (p) {
        lines.push([
          p.sira,
          escapeCsvField(lastLiveSlug),
          escapeCsvField(p.osm_id),
          Number(p.lat).toFixed(6),
          Number(p.lon).toFixed(6),
          p.ortalama_karsilanan_kisi,
          p.dayaniklilik.toFixed(4),
          lastLiveResult.opts.nCow,
          lastLiveResult.opts.capacity,
          lastLiveResult.opts.radiusM,
          escapeCsvField(lastLiveResult.conditionText),
          escapeCsvField("SENTETİK aday + VARSAYIM parametre (G24 canlı motor)"),
        ].join(","));
      });
      triggerCsvDownload(
        "\uFEFF" + lines.join("\r\n") + "\r\n",
        "canli_cow_plan_" + (lastLiveSlug || "ilce") + "_N" + lastLiveResult.opts.nCow + "_e" + lastLiveResult.opts.energyMode + ".csv"
      );
    });

    // G25: Operatör Modu (kendi saha CSV'ni yükle · ip27 72s hizmet & jeneratör sıralaması)
    var opLayer = (typeof L !== "undefined" && api.map && typeof L.layerGroup === "function")
      ? L.layerGroup().addTo(api.map)
      : null;
    var opCsvTextCache = null;
    var lastOpResult = null;
    var lastOpSlug = null;

    function clearOpLayer() {
      if (opLayer && typeof opLayer.clearLayers === "function") opLayer.clearLayers();
    }

    function drawOpMarkers(res) {
      clearOpLayer();
      if (!opLayer || typeof L === "undefined") return;
      var chk = document.getElementById("chkOpSitesLayer");
      if (chk && !chk.checked) return;
      if (!res || !res.allSitesRanked) return;
      res.allSitesRanked.forEach(function (s) {
        var isTop = !s.mevcut_jenerator && s.sira !== null && s.sira <= res.nGen;
        var color = s.mevcut_jenerator ? "#22c55e" : (isTop ? "#f59e0b" : "#94a3b8");
        var fill = s.mevcut_jenerator ? "#16a34a" : (isTop ? "#fbbf24" : "#64748b");
        var radius = isTop ? 7 : 4.5;
        var m = L.circleMarker([s.lat, s.lon], {
          radius: radius,
          color: color,
          weight: isTop ? 2 : 1,
          fillColor: fill,
          fillOpacity: isTop ? 0.92 : 0.72,
        });
        m.bindPopup(
          "<b>" + escHtmlTool(s.saha_id) + "</b>" +
          (s.mevcut_jenerator ? " (Mevcut jeneratör VAR)" : (isTop ? " · <b>Öncelik Sıra #" + s.sira + "</b>" : " · Sıra #" + s.sira)) +
          "<br>Tahmini nüfus yükü: <b>" + fmtIntTool(s.nufus) + "</b> kişi" +
          "<br>Akü süresi: <b>" + Number(s.aku_saat).toFixed(1).replace(".", ",") + " sa</b>" +
          "<br>Fiziksel sağlam olasılık: <b>" + fmtPctTool(s.fiziksel_saglam_pay, 1) + "</b>" +
          "<br>Yakıt erişim olasılığı: <b>" + fmtPctTool(s.yakit_erisim_pay, 1) + "</b>" +
          (s.mevcut_jenerator ? "" : "<br>72s eşdeğer kazanç: <b>+" + fmtIntTool(s.kazanc_esdeger_kisi_72s) + "</b> kişi")
        );
        m.addTo(opLayer);
      });
    }

    function renderOperatorResult(slug, res, warnings) {
      lastOpResult = res;
      lastOpSlug = slug;
      var statusEl = document.getElementById("opStatus");
      var boxEl = document.getElementById("opResultBox");
      var btnCsv = document.getElementById("btnExportOpCsv");
      if (btnCsv) btnCsv.disabled = !(res && res.allSitesRanked && res.allSitesRanked.length);

      var modeTag = res.modeInfo && res.modeInfo.isSyntheticSample
        ? "SENTETİK paket sahaları"
        : "Özel yüklenen CSV sahaları (en yakın TM / yol düğümü eşleşti)";
      var allWarnings = (warnings || []).concat(res.warnings || []);
      if (statusEl) {
        statusEl.textContent =
          districtNameTr(slug) + " · " + res.nSahalar + " saha (" + res.mevcutJeneratorSayisi + " mevcut jeneratörlü) · " +
          modeTag + " · " + res.elapsed_ms + " ms" +
          (allWarnings.length ? " | Uyarı: " + allWarnings.join(" · ") : "");
      }
      if (!boxEl) return;

      var gainPayi = res.yeni_hizmet_payi - res.mevcut_hizmet_payi;
      var dil = res.dilim_kazanc_esdeger_kisi || {};
      var html =
        "<div class='condition-badge' style='margin-bottom:6px;'>" +
          "<b>Elektrik koşulu:</b> " + escHtmlTool(res.conditionText) +
        "</div>" +
        "<div class='kpi-row'>" +
          "<div class='kpi'><div class='kpi-k'>Mevcut 72 sa hizmet payı</div>" +
            "<div class='kpi-v'>" + fmtPctTool(res.mevcut_hizmet_payi, 2) + "</div>" +
            "<div class='kpi-s'>Toplam kapsanan nüfus: " + fmtIntTool(res.toplamNufus) + "</div></div>" +
          "<div class='kpi kpi--accent'><div class='kpi-k'>+" + res.nGen + " jeneratör sonrası</div>" +
            "<div class='kpi-v'>" + fmtPctTool(res.yeni_hizmet_payi, 2) + "</div>" +
            "<div class='kpi-s'>Kazanç: +" + (gainPayi * 100).toFixed(2).replace(".", ",") + " puan (+" + fmtIntTool(res.kazanc_esdeger_kisi_72s) + " eşd. kişi)</div></div>" +
        "</div>" +
        "<div class='card-note' style='margin:4px 0 6px 0;'>" +
          "Dilim kazancı (eşdeğer kişi): <b>0–6 sa:</b> +" + fmtIntTool(dil["0-6s"]) +
          " · <b>6–24 sa:</b> +" + fmtIntTool(dil["6-24s"]) +
          " · <b>24–72 sa:</b> +" + fmtIntTool(dil["24-72s"]) +
        "</div>";

      if (res.topGenSites && res.topGenSites.length) {
        html += "<div class='table-caption'>Jeneratör konulacak öncelikli ilk " + res.topGenSites.length + " saha</div>" +
          "<div class='table-scroll'><table class='data-table'><thead><tr>" +
          "<th>#</th><th>Saha ID</th><th class='num'>Nüfus</th><th class='num'>Akü</th><th class='num'>Yakıt erişimi</th><th class='num'>72s kazanç (kişi)</th>" +
          "</tr></thead><tbody>";
        res.topGenSites.slice(0, 15).forEach(function (s) {
          html += "<tr><td><b>" + s.sira + "</b></td><td><code>" + escHtmlTool(s.saha_id) + "</code></td>" +
            "<td class='num'>" + fmtIntTool(s.nufus) + "</td>" +
            "<td class='num'>" + Number(s.aku_saat).toFixed(1).replace(".", ",") + " sa</td>" +
            "<td class='num'>" + fmtPctTool(s.yakit_erisim_pay, 1) + "</td>" +
            "<td class='num'>+" + fmtIntTool(s.kazanc_esdeger_kisi_72s) + "</td></tr>";
        });
        html += "</tbody></table></div>";
      } else {
        html += "<div class='card-note'>Tüm yüklenen sahalarda zaten jeneratör mevcut görünüyor.</div>";
      }
      boxEl.innerHTML = html;
      drawOpMarkers(res);
    }

    function runOperatorEvaluation(useSample) {
      var st = api.getState();
      var slug = st.district || "bakirkoy";
      var statusEl = document.getElementById("opStatus");
      var elecMode = String((document.getElementById("opElecMode") || {}).value || "elektrik_pga_essm_ankrajsiz_tm");
      var nGen = Number((document.getElementById("opGenN") || {}).value || 10);
      if (statusEl) statusEl.textContent = districtNameTr(slug) + " yerel 72 saatlik enerji paketi yükleniyor ve hesaplanıyor...";

      loadMotorScript(slug, "ip27").then(function (motor) {
        if (api.getState().district !== slug) return;
        if (typeof window.IP27Engine === "undefined") {
          throw new Error("IP27Engine yüklenemedi.");
        }
        var csvText = useSample || !opCsvTextCache ? window.IP27Engine.buildSampleOperatorCsv(motor) : opCsvTextCache;
        var parsed = window.IP27Engine.parseOperatorCsv(csvText);
        if (parsed.errors && parsed.errors.length) {
          throw new Error(parsed.errors[0]);
        }
        var res = window.IP27Engine.evaluateOperatorSites(motor, parsed.sites, {
          electricMode: elecMode,
          nGen: nGen,
        });
        if (api.getState().district !== slug) return;
        renderOperatorResult(slug, res, parsed.warnings);
      }).catch(function (err) {
        if (api.getState().district !== slug) return;
        if (statusEl) statusEl.textContent = "Hata: " + (err && err.message ? err.message : String(err));
      });
    }

    var opGenSlider = document.getElementById("opGenN");
    var opGenVal = document.getElementById("opGenNVal");
    if (opGenSlider && opGenVal) {
      opGenSlider.addEventListener("input", function () {
        opGenVal.textContent = String(opGenSlider.value);
      });
    }

    var opFileInput = document.getElementById("opCsvFile");
    if (opFileInput) {
      opFileInput.addEventListener("change", function (ev) {
        var file = ev.target && ev.target.files && ev.target.files[0];
        if (!file) return;
        var statusEl = document.getElementById("opStatus");
        if (typeof FileReader === "function") {
          var reader = new FileReader();
          reader.onload = function () {
            if (reader.result instanceof ArrayBuffer && window.IP27Engine && typeof window.IP27Engine.decodeCsvBytes === "function") {
              opCsvTextCache = window.IP27Engine.decodeCsvBytes(reader.result);
            } else {
              opCsvTextCache = String(reader.result || "");
            }
            if (statusEl) statusEl.textContent = "CSV yüklendi: " + file.name + " (" + file.size + " B). Hesaplamak için düğmeye basın.";
          };
          if (typeof reader.readAsArrayBuffer === "function") {
            reader.readAsArrayBuffer(file);
          } else {
            reader.readAsText(file, "utf-8");
          }
        }
      });
    }

    onClick("btnDownloadSampleCsv", function () {
      var slug = (api.getState().district) || "bakirkoy";
      loadMotorScript(slug, "ip27").then(function (motor) {
        if (api.getState().district !== slug) return;
        if (typeof window.IP27Engine === "undefined") {
          throw new Error("IP27Engine yüklenemedi.");
        }
        var csvText = "\uFEFF" + window.IP27Engine.buildSampleOperatorCsv(motor);
        triggerCsvDownload(csvText, "ornek_sentetik_sahalar_" + slug + ".csv");
      }).catch(function (err) {
        var statusEl = document.getElementById("opStatus");
        if (statusEl) statusEl.textContent = "Örnek CSV indirilemedi: " + (err && err.message ? err.message : String(err));
      });
    });

    onClick("btnRunSampleOperator", function () { runOperatorEvaluation(true); });
    onClick("btnRunOperator", function () { runOperatorEvaluation(false); });

    var chkOpLayer = document.getElementById("chkOpSitesLayer");
    if (chkOpLayer) {
      chkOpLayer.addEventListener("change", function () {
        drawOpMarkers(lastOpResult);
      });
    }

    onClick("btnExportOpCsv", function () {
      if (!lastOpResult || !lastOpResult.allSitesRanked) return;
      var lines = [
        ["oncelik_sira", "saha_id", "lat", "lon", "mevcut_jenerator", "aku_saat", "nufus_tahmin", "fiziksel_saglam_pay", "yakit_erisim_pay", "kazanc_kisi_saat", "kazanc_esdeger_kisi_72s", "elektrik_kosulu", "etiket"].join(",")
      ];
      lastOpResult.allSitesRanked.forEach(function (s) {
        lines.push([
          s.sira === null ? "MEVCUT_JEN" : s.sira,
          escapeCsvField(s.saha_id),
          Number(s.lat).toFixed(6),
          Number(s.lon).toFixed(6),
          s.mevcut_jenerator ? "var" : "yok",
          Number(s.aku_saat).toFixed(1),
          s.nufus,
          s.fiziksel_saglam_pay.toFixed(4),
          s.yakit_erisim_pay.toFixed(4),
          s.kazanc_kisi_saat,
          s.kazanc_esdeger_kisi_72s,
          escapeCsvField(lastOpResult.conditionText),
          escapeCsvField(lastOpResult.modeInfo.isSyntheticSample ? "SENTETİK + VARSAYIM (G25)" : "Kullanıcı CSV + ip27/Hazus VARSAYIM (G25)"),
        ].join(","));
      });
      triggerCsvDownload(
        "\uFEFF" + lines.join("\r\n") + "\r\n",
        "operator_jenerator_oncelik_" + (lastOpSlug || "ilce") + ".csv"
      );
    });

    var spdSel = document.getElementById("demoSpeedSel");
    if (spdSel) {
      spdSel.addEventListener("change", function (ev) {
        demo.setSpeedMs(Number(ev.target.value));
      });
    }

    if (typeof document.addEventListener === "function") {
      document.addEventListener("keydown", function (ev) {
        if (!demo.active) return;
        if (ev.key === "Escape") {
          demo.stop();
        } else if (ev.key === " ") {
          if (ev.preventDefault) ev.preventDefault();
          demo.togglePlayPause();
        } else if (ev.key === "ArrowRight") {
          demo.next();
        } else if (ev.key === "ArrowLeft") {
          demo.prev();
        } else if (ev.key === "f" || ev.key === "F") {
          toggleBrowserFullscreen();
        }
      });
    }
  }

  if (typeof window !== "undefined" && window.__ONPLAN_API) {
    wireBrowserUi();
  }

  return {
    pickDemoScenario: pickDemoScenario,
    buildDemoSteps: buildDemoSteps,
    DemoController: DemoController,
    escapeCsvField: escapeCsvField,
    buildCowPlanRows: buildCowPlanRows,
    buildExportFilename: buildExportFilename,
    generatePlanCsv: generatePlanCsv,
    buildIlkSokaklarRows: buildIlkSokaklarRows,
    buildSokakExportFilename: buildSokakExportFilename,
    generateIlkSokaklarCsv: generateIlkSokaklarCsv,
    generatePrintableHtml: generatePrintableHtml,
    wireBrowserUi: wireBrowserUi
  };
});
