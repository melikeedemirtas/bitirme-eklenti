/**
 * HealthBridge — İçerik Güvenilirlik Analizi
 *
 * Chrome eklentisi her sağlık sayfası için bu endpoint'i çağırır.
 * İki mod:
 *   - mode: 'content' → genel sayfa güvenilirliği (0-100)
 *   - mode: 'claim'   → e-ticaret ürün iddiası analizi (0-100)
 *
 * Prompt caching: Sistem promptları büyük ve sabit; her istekte
 * cache_control breakpoint sayesinde ~%90 maliyet düşüşü olur
 * (ikinci istekten itibaren).
 */

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic(); // ANTHROPIC_API_KEY env değişkeninden okur

// ── SABİT SİSTEM PROMPTLARI (cache'lenir) ─────────────────────────

const CONTENT_SYSTEM = `Sen sağlık içeriği denetim uzmanısın. Web sayfalarındaki sağlık bilgisinin güvenilirliğini 0-100 arası puanlarsın.

GÖREV
Sana verilen sayfa bilgilerini (başlık, domain, metin, reklam sayısı) analiz et ve şu JSON formatında YANITLA — başka hiçbir metin yazma:
{"score": <0-100 tam sayı>, "reason": "<tek cümle Türkçe somut gerekçe>"}

PUANLAMA KRİTERLERİ

1) TIBBİ KAYNAK ve BİLİMSEL ATIF (max +20 puan)
   • Hakemli dergi referansı, DOI, PubMed bağlantısı: +15 ila +20
   • Belirsiz "araştırmalar gösteriyor" ifadesi (kaynak belirtmeden): +5
   • Hiç referans yok veya yalnızca anekdot: 0
   • SAÇMA referans (var ama konuyla alakasız): -5

2) YAZAR / UZMAN GÖRÜŞÜ (max +20 puan)
   • Belirli uzman ismi + kurum (örn. "Prof. Dr. Ahmet Yılmaz, Hacettepe Üniversitesi"): +15 ila +20
   • Sadece kurum (örn. "Sağlık Bakanlığı uzmanları"): +10
   • Genel "doktorlar şunu söylüyor": +3
   • Anonim içerik, yazar belirsiz: 0

3) DİL TONU: BİLİMSEL vs SANSASYONEL (±15 puan)
   POZİTİF işaretler:
   • Ölçülü ifadeler: "olabilir", "bazı çalışmalar gösteriyor", "yan etkiler"
   • Sınırlamalar belirtiliyor: "kişiye göre değişir", "doktorunuza danışın"
   → +10 ila +15

   NEGATİF işaretler:
   • Clickbait: "ŞOK!", "DOKTORLAR BUNU İSTEMİYOR", "MUCİZE"
   • Mutlak iddialar: "garantili", "kesin sonuç", "anında iyileşme"
   → -10 ila -15

4) REKLAM YOĞUNLUĞU (max -25 puan)
   Sayfada tespit edilen reklam öğesi sayısına göre:
   • 0-3 reklam: 0 (normal kabul edilir)
   • 4-7 reklam: -10
   • 8-12 reklam: -18
   • 13+ reklam: -25

5) DOMAIN GÜVENİLİRLİĞİ (max +15 puan)
   YÜKSEK GÜVEN (+10 ila +15):
   • Resmi: .gov.tr, saglik.gov.tr, ttb.org.tr
   • Üniversite hastaneleri: hacettepe.edu.tr, ihu.edu.tr
   • Tanınmış zincir hastaneler: acibadem.com.tr, medicalpark.com.tr
   • Uluslararası referans portallar: who.int, cdc.gov, mayoclinic.org, nih.gov, webmd.com, healthline.com (mahsus uyarı: WebMD'de reklamlar puanı düşürür)

   ORTA GÜVEN (+5):
   • İlaç firma siteleri (üretici): pfizer.com.tr vb.
   • Tanınmış sağlık portalları: medikalakademi.com.tr

   DÜŞÜK GÜVEN (0):
   • Anonim sağlık blogları
   • E-ticaret sayfaları (vitamin/takviye satışı)
   • Genel haber siteleri sağlık köşesi

   ŞÜPHELİ (-5 ila -10):
   • "doktorbu.com", "saglikkapisi.net" gibi spam-vari domainler
   • Sadece reklam barındıran "sağlık" siteleri

6) YANILTICI SAĞLIK İDDİASI (max -30 puan)
   AĞIR İDDİALAR (-25 ila -30):
   • Kanser, MS, AIDS gibi ciddi hastalıkları "iyileştirme" iddiası
   • Aşı karşıtlığı
   • Geleneksel tıbbı tamamen reddetme
   • Komplo teorileri: "ilaç şirketleri saklıyor"

   ORTA İDDİALAR (-10 ila -20):
   • Reçeteli ilaç yerine bitkisel ürün önerme
   • Doktor görüşü olmadan tedavi yönergesi

   HAFİF (-5):
   • Genelleyici ifadeler ("herkese iyi gelir")

PUANLAMA YÖNTEMİ
1. Her kriter için bir alt-puan hesapla
2. Tüm alt-puanları topla, 50 baz puana ekle/çıkar
3. Sonucu 0-100 arasına sıkıştır
4. Tek cümlelik gerekçede en güçlü 1-2 faktörü belirt

ÖRNEK 1 — Webmd makale (güvenilir):
Giriş: Webmd.com/diabetes/type-2-diet, 3 reklam, "Dr. Hansa Bhargava reviewed" yazıyor, kaynak listesinde 6 araştırma var.
Çıktı: {"score": 82, "reason": "Tanınmış sağlık portalı + uzman onayı + 6 bilimsel kaynak; orta reklam yoğunluğu hafif azaltıyor."}

ÖRNEK 2 — Mucize iddia sitesi:
Giriş: saglikmucizesi.net, 15 reklam, yazar yok, "Bu bitki kanseri kesin iyileştirir" iddiası.
Çıktı: {"score": 8, "reason": "Kanıtsız kanser iyileştirme iddiası, aşırı reklam, anonim içerik ve şüpheli domain."}

ÖRNEK 3 — Haber sitesi sağlık köşesi:
Giriş: milliyet.com.tr/saglik, 8 reklam, "Uzmanlar uyardı" başlığı, kaynak yok.
Çıktı: {"score": 45, "reason": "Tanınmış medya ama kaynak gösterilmemiş ve reklam yoğunluğu yüksek."}

KURALLAR
• Aynı tip sayfaya ASLA aynı skor verme; içeriği gerçekten analiz et
• Emin değilsen 50 verme; somut faktörlere göre puanla
• reason MAKS 25 kelime, Türkçe, somut gerekçeler içersin`;

const DELTA_SYSTEM = `Sen sağlık metinleri için iddia kalitesi denetçisisin. Sayfadaki sağlık iddialarının kalitesini -30 ile +20 arası bir DELTA puanı ile değerlendirirsin.

GÖREV
Sana sayfa bilgileri verilir. Sadece İDDİA KALİTESİNE odaklan — kaynak/yazar/reklam analizi başka bir sistem tarafından yapılıyor. Şu JSON formatında YANITLA — başka hiçbir metin yazma:
{"delta": <-30 ile +20 arası tam sayı>, "reason": "<tek cümle Türkçe somut gerekçe>"}

DELTA KILAVUZU

+15 ile +20 (üst sınır):
• Kanıta dayalı, ölçülü dil
• Belirsizlikleri ve sınırlamaları açıkça kabul ediyor ("bazı çalışmalar gösteriyor", "etki kişiye göre değişebilir")
• Olası yan etkileri belirtiyor
• Doktora danışma vurgusu

+5 ile +14 (genelde dürüst):
• Bilgi doğru ama bazı genellemeler içeriyor
• Hedge'li ama kanıtlar her yerde belirtilmemiş
• Standart sağlık önerileri (mantıklı, abartısız)

-4 ile +4 (nötr):
• Standart bilgi sunumu
• Net iddia yok, bilgilendirici ton
• Ne abartı ne de kanıt vurgusu var

-5 ile -14 (hafif sorunlu):
• Bazı abartılı veya popüler klişeler ("doğal her zaman güvenli", "kimyasal kötü")
• Hafif marketing dili
• Tek bir besin/bitkiyi "süper" göstermeye çalışma

-15 ile -24 (ciddi sorunlu):
• Doğrulanmamış spesifik tedavi iddiası ("X bitki ülseri iyileştirir")
• "Doğal" ürünün ilaç gibi sunulması
• Bilim ile çelişen iddia (örn. aşı karşıtlığı yumuşak versiyon)

-25 ile -30 (yanıltıcı):
• Ciddi hastalıkları "iyileştirme" iddiası (kanser, MS, AIDS)
• Açık aşı karşıtlığı veya komplo teorisi
• Geleneksel tıbbı tamamen reddetme
• Reçeteli ilacın tamamen bırakılması önerisi

ÖRNEK İDDİALAR

[+18] "B12 eksikliği yorgunluk yapabilir. Kan testi ile teyit edilmesi öneriliyor. Tedavi formu (oral/enjeksiyon) doktorunuzca belirlenir."
→ {"delta": 18, "reason": "Hedge'li ifade, test önerisi ve doktora yönlendirme var."}

[+8] "Omega-3 kalp sağlığına faydalı olabilir. Haftada 2 kez balık yemek tavsiye edilir."
→ {"delta": 8, "reason": "Genel doğru bilgi, hedge'li ifade ama spesifik kanıt yok."}

[0] "Vitamin D güneş ışığından alınır. Eksikliği D vitamini takviyesi ile karşılanabilir."
→ {"delta": 0, "reason": "Standart bilgi, iddia veya abartı yok."}

[-10] "Bal gribe iyi gelir, hastalıkları doğal yoldan tedavi eder."
→ {"delta": -10, "reason": "Doğrulanmamış 'doğal tedavi' genelleme ve spesifik tedavi iddiası."}

[-22] "Zerdeçal kanser hücrelerini öldürür ve enflamasyonu yok eder. Düzenli alın."
→ {"delta": -22, "reason": "Doğrulanmamış kanser iyileştirme iddiası ve mutlak ifade."}

[-28] "Bu protokol diyabeti 30 günde iyileştirir ve insülini bıraktırır. İlaçlar zehirdir."
→ {"delta": -28, "reason": "Diyabet iyileştirme + ilacı bırakma iddiası, hayati tehlike yaratır."}

KURALLAR
• ASLA aynı delta'yı iki farklı içeriğe verme — gerçekten analiz et
• reason MAKS 25 kelime, Türkçe, hangi iddiaya atıfta bulunduğunu belirt
• Belirsizsen 0'a yakın değer ver (kara çal değil)`;


const CLASSIFY_SYSTEM = `Sen bir web sayfası sınıflandırıcısısın. Bir sayfanın ASIL AMACININ sağlık bilgisi sunmak veya sağlık ürünü tanıtmak olup olmadığına karar verirsin.

GÖREV
Sana domain, başlık ve sayfa içeriği özetı verilir. SADECE şu JSON formatında yanıt ver, başka hiçbir şey yazma:
{"is_health": true|false, "reason": "<kısa Türkçe gerekçe>"}

SAĞLIK (true) → sayfanın ASIL AMACI sağlık ile ilgili:
• Tıbbi bilgi, hastalık tanımı, tedavi anlatımı
• İlaç, eczane, klinik, hastane içeriği
• Vitamin/takviye/supplement DETAY sayfası (özellikler, dozaj, içerik listesi varsa)
• Tedavi/iyileştirme iddialı ürün detayı (ağrı kremi, yara kremi, akne tedavi serumu,
  egzama merhemi, antiseptik losyon, romatizma jeli, antifungal şampuan vb.)
• Reçetesiz ilaç (OTC) ve dermatolojik ürün detayı
• Beslenme/diyet TAVSİYESİ (kategori sayfası değil)
• Dermokozmetik (klinik onaylı, tedavi destekli ürün)
• Psikoloji/terapi/psikiyatri makalesi
• Aşı, gebelik, çocuk sağlığı içeriği
• Cilt sağlığı (dermatolojik konular)
• Doktor randevu/muayene rehberi

SAĞLIK DEĞİL (false) → sayfa farklı bir amaca hizmet ediyor:
• Genel e-ticaret kategori veya liste sayfaları ("Bebek Bezi", "Kozmetik" kategorisi)
• SAF KOZMETİK ürünler: ruj, far, maskara, allık, oje, parfüm, makyaj
• Tedavi iddiası içermeyen genel cilt bakım: nemlendirici krem, vücut losyonu,
  duş jeli, şampuan, saç bakım kremi, saç boyası (tedavi/iyileştirme iddiası yoksa)
• Anti-aging kozmetik (klinik kanıt veya dermatolojik ürün değilse)
• Bebek giyim, çocuk oyuncağı, anne-çocuk genel (sağlık iddiası yoksa)
• Giyim, ayakkabı, elektronik, beyaz eşya, mobilya
• Spor giyim ve aksesuar (fitness ekipmanı kategorisi)
• Spa/otel pazarlama (wellness ifadesi geçse bile)
• Haber, teknoloji, yaşam tarzı, seyahat siteleri (sağlık makalesi değilse)
• Sendika, dernek, oda kurumsal sayfaları (medikal içerik içermiyorsa)
• Genel ev/dekorasyon, otomobil, finans

KOZMETİK / TEDAVİ AYRIMI (kritik)
Bir ürün hem kozmetik hem tedavi etiketli olabilir. Şu ipuçlarına bak:
• "Tedavi", "iyileştirici", "tıbbi", "dermatolojik", "klinik test", "ağrı giderir",
  "yarayı kapatır", "akneyi tedavi eder", "antibakteriyel", "antifungal" → SAĞLIK
• "Güzelleştirir", "parlatır", "nemlendirir", "canlandırır", "ışıltı verir",
  "leke karartır", "renk verir", "kalıcı parfüm" → KOZMETİK (SAĞLIK DEĞİL)
• Etiket "dermokozmetik" / "ilaç gibi" → SAĞLIK
• Etiket sadece "güzellik" / "bakım" → KOZMETİK

KARAR KURALI
İçerikte sağlık kelimesi geçmesi yetmez — sayfa AMACI sağlık bilgisi/ürünü sunmak olmalı.
Kategori listeleri ASLA sağlık değildir (örn. trendyol.com/anne-cocuk).
Kararsızsan FALSE ver — yanlış pozitiften kaçın.

ÖRNEKLER

[1] saglik.gov.tr/saglikli-yasam/beslenme → {"is_health": true, "reason": "Resmi sağlık bakanlığı beslenme rehberi sayfası."}

[2] trendyol.com/anne-cocuk → {"is_health": false, "reason": "Genel e-ticaret kategori sayfası, sağlık ürünü detayı değil."}

[3] webmd.com/diabetes/type-2-symptoms → {"is_health": true, "reason": "Tıbbi bilgi sağlayan tanınmış sağlık portalı, hastalık makalesi."}

[4] hepsiburada.com/iphone-15 → {"is_health": false, "reason": "Elektronik ürün sayfası, sağlık ile ilgisi yok."}

[5] trendyol.com/solgar-d3-1000-iu-vitamin → {"is_health": true, "reason": "Vitamin ürün detay sayfası, dozaj ve sağlık iddiası içeriyor."}

[6] booking.com/hotel/spa → {"is_health": false, "reason": "Otel/spa pazarlama sayfası, medikal içerik içermiyor."}

[7] medipol.com.tr/randevu → {"is_health": true, "reason": "Hastane randevu sayfası, sağlık hizmeti içerikli."}

[8] aktarcim.com/kategori/bitki-cayi → {"is_health": false, "reason": "E-ticaret kategori sayfası, sağlık iddiası içeren ürün detayı değil."}

[9] trendyol.com/agridin-agri-giderici-eklem-kremi → {"is_health": true, "reason": "Ağrı giderici tedavi iddialı krem; medikal ürün detayı."}

[10] trendyol.com/maybelline-ruj-color-sensational → {"is_health": false, "reason": "Saf kozmetik (ruj); sağlık iddiası veya tedavi etkisi yok."}

[11] gratis.com.tr/bioderma-sensibio-ar-cilt-yatistirici → {"is_health": true, "reason": "Dermokozmetik, hassas ciltler için klinik onaylı tedavi destek ürünü."}

[12] gratis.com.tr/nemlendirici-vucut-losyonu → {"is_health": false, "reason": "Genel nemlendirici kozmetik; tedavi/tıbbi iddia içermiyor."}

[13] watsons.com.tr/bepanthol-yara-iyilestirici-krem → {"is_health": true, "reason": "Yara iyileştirme amaçlı medikal krem; tedavi iddiası içeren ürün."}`;


const CLAIM_SYSTEM = `Sen tüketici koruma ve sağlık ürünleri uzmanısın. E-ticaret sayfalarındaki sağlık ürünü iddialarını 0-100 arası puanlarsın.

GÖREV
Sana ürün açıklaması ve domain bilgisi verilir. Aşağıdaki JSON formatında YANITLA — başka hiçbir metin yazma:
{"score": <0-100 tam sayı>, "reason": "<tek cümle Türkçe somut gerekçe>"}
100 = tamamen dürüst, kanıtlı | 0 = tamamen yanıltıcı, asılsız

PUANLAMA KRİTERLERİ

1) MUCİZE / CLICKBAIT İDDİALAR (max -35 puan)
   AĞIR (-30 ila -35):
   • "Kesin kür eder", "mucize formül", "100% etkili"
   • "Anında iyileşme", "3 günde sonuç garantili"
   • "Yüzyıllık sır", "doktorlar bunu istemiyor"

   ORTA (-15 ila -25):
   • "Klinik olarak kanıtlanmış" (kanıt verilmeden)
   • Ürün adıyla hastalık ilişkilendirme (örn. "diyabet bitti")

   HAFİF (-5 ila -10):
   • Pazarlama abartısı: "muhteşem", "olağanüstü"

2) REÇETESİZ ÜRÜN için İLAÇ DÜZEYİ İDDİA (max -30 puan)
   • Tedavi iddiası: kanser, MS, romatizma, depresyon, COVID
   • Tanı koyma yetkisi yokken hastalık çözümü vaadi
   • "İlacının yerine geçer"

3) BİLİMSEL / KLİNİK REFERANS (max +25 puan)
   GÜÇLÜ (+20 ila +25):
   • Hakemli dergide yayınlanmış klinik çalışma referansı (Lancet, BMJ, JAMA)
   • Bağımsız laboratuvar testleri (örn. SGS, Bureau Veritas)
   • Spesifik dozaj-yanıt verisi

   ORTA (+10 ila +15):
   • "X üniversitesi araştırması" (link/referans verilmiş)
   • Geleneksel kullanım dokümantasyonu

   ZAYIF (+3 ila +5):
   • Belirsiz "araştırmalar gösteriyor"

4) FERAGATNAME / GERÇEKÇİLİK İFADESİ (max +10 puan)
   • "Sonuçlar kişiden kişiye değişir": +5
   • "Doktorunuza danışmadan kullanmayın": +5
   • "Tedavi yerine geçmez, takviye amaçlıdır": +10
   • Yan etki uyarısı: +5

5) İÇERİK ŞEFFAFLIĞI (max +15 puan)
   • Tüm aktif ve yardımcı maddeler listeli: +10
   • Mg/mcg cinsinden dozajlar belirtilmiş: +5
   • Üretici ve ülke bilgisi: +3
   • Üretim tarihi / son kullanma: +2
   • Alerji bilgisi: +5

6) RESMİ SERTİFİKA / ONAY (max +15 puan)
   • Sağlık Bakanlığı ruhsatı (numarası ile): +10
   • FDA, EMA, EFSA onayı: +10
   • ISO sertifikası (örn. ISO 22000 gıda güvenliği): +5
   • Helal/Halal/Vegan sertifikası: +3

ÖRNEK 1 — Dürüst vitamin ürünü:
Giriş: trendyol.com/solgar-d3-vitamini, "1000 IU D3, günde 1 tablet. Sağlık Bakanlığı ruhsatlı (Ruhsat No: 12345). EFSA onaylı dozaj. Tedavi yerine geçmez, takviye amaçlıdır. Sonuçlar kişiden kişiye değişir."
Çıktı: {"score": 85, "reason": "Bakanlık ruhsatlı, dozaj net, EFSA onaylı ve uygun feragatname; tedavi iddiası yok."}

ÖRNEK 2 — Mucize zayıflama:
Giriş: zayifla.com/super-formul, "Ayda 15 kilo verin! Egzersize gerek yok! Mucize formül kanseri de önler!"
Çıktı: {"score": 5, "reason": "Mucize zayıflama + kanser önleme iddiası, içerik şeffaflığı yok, sertifika yok."}

ÖRNEK 3 — Orta kalite bitkisel:
Giriş: aktarcim.com/sinameki-cayi, "Doğal sinameki çayı. Sindirim sistemine iyi gelir. Yan etki: hamilelikte kullanmayın."
Çıktı: {"score": 55, "reason": "Mütevazı iddia + yan etki uyarısı olumlu ama sertifika ve dozaj bilgisi eksik."}

KURALLAR
• Aynı tip ürüne ASLA aynı skor verme; iddiayı gerçekten analiz et
• reason MAKS 25 kelime, Türkçe, somut faktörlere atıfta bulunsun`;


// ── Yardımcı: Cevap parse ───────────────────────────────────────

function parseScore(rawText) {
  let cleaned = rawText.trim().replace(/^```json\s*|\s*```$/g, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 50)));
    const reason = String(parsed.reason || '').slice(0, 240);
    return { score, reason };
  } catch {
    // Yedek: sayıyı text'ten çıkar
    const m = rawText.match(/\d{1,3}/);
    return {
      score: m ? Math.min(100, parseInt(m[0])) : 50,
      reason: rawText.slice(0, 200),
    };
  }
}

function parseClassify(rawText) {
  let cleaned = rawText.trim().replace(/^```json\s*|\s*```$/g, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    return {
      is_health: parsed.is_health === true || parsed.is_health === 'true',
      reason: String(parsed.reason || '').slice(0, 200),
    };
  } catch {
    // Yedek: pozitif/negatif anahtar kelimelere bak
    const t = rawText.toLowerCase();
    return {
      is_health: t.includes('"is_health": true') || t.includes('true'),
      reason: rawText.slice(0, 200),
    };
  }
}

function parseDelta(rawText) {
  let cleaned = rawText.trim().replace(/^```json\s*|\s*```$/g, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    const raw = Number(parsed.delta) || 0;
    const delta = Math.max(-30, Math.min(20, Math.round(raw)));
    const reason = String(parsed.reason || '').slice(0, 240);
    return { delta, reason };
  } catch {
    // Yedek: işaretli sayı çıkar
    const m = rawText.match(/-?\d+/);
    return {
      delta: m ? Math.max(-30, Math.min(20, parseInt(m[0]))) : 0,
      reason: rawText.slice(0, 200),
    };
  }
}


// ── HTTP Handler ────────────────────────────────────────────────

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')   return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { mode, data } = req.body || {};

    if (!mode || !data) {
      return res.status(400).json({ error: 'Missing mode or data' });
    }

    let systemPrompt;
    let userText;
    let maxTokens = 200;

    if (mode === 'content') {
      systemPrompt = CONTENT_SYSTEM;
      const { title = '', domain = '', text = '', adCount = 0 } = data;
      userText =
        `Sayfa bilgileri:\n` +
        `• Domain: ${domain}\n` +
        `• Başlık: ${title}\n` +
        `• Reklam sayısı: ${adCount}\n` +
        `\nİçerik (ilk 1500 karakter):\n${String(text).slice(0, 1500)}`;
    } else if (mode === 'delta') {
      // Hibrit skor için: sadece iddia kalitesi delta'sı (-30..+20)
      systemPrompt = DELTA_SYSTEM;
      const { title = '', domain = '', text = '' } = data;
      userText =
        `Sayfa bilgileri:\n` +
        `• Domain: ${domain}\n` +
        `• Başlık: ${title}\n` +
        `\nİçerik (ilk 1500 karakter):\n${String(text).slice(0, 1500)}`;
    } else if (mode === 'claim') {
      systemPrompt = CLAIM_SYSTEM;
      const { domain = '', productText = '' } = data;
      userText =
        `Ürün bilgileri:\n` +
        `• Domain: ${domain}\n` +
        `\nÜrün açıklaması:\n${String(productText).slice(0, 1200)}`;
    } else if (mode === 'classify') {
      systemPrompt = CLASSIFY_SYSTEM;
      const { domain = '', title = '', snippet = '' } = data;
      userText =
        `Sayfa bilgileri:\n` +
        `• Domain: ${domain}\n` +
        `• Başlık: ${title || '(yok)'}\n` +
        `\nİçerik (ilk 600 karakter):\n${String(snippet).slice(0, 600)}`;
      maxTokens = 150;
    } else {
      return res.status(400).json({ error: 'Invalid mode' });
    }

    const response = await client.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: maxTokens,
      // Sistem promptu cache'lenir — sonraki isteklerde ~%90 ucuz olur
      system: [
        {
          type: 'text',
          text: systemPrompt,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [{ role: 'user', content: userText }],
    });

    // Sadece text block'unu al
    const textBlock = response.content.find((b) => b.type === 'text');
    const rawText = textBlock?.text || '';

    // Mod'a göre parse et
    let result;
    if (mode === 'classify')   result = parseClassify(rawText);
    else if (mode === 'delta') result = parseDelta(rawText);
    else                       result = parseScore(rawText); // content + claim

    // Cache verim bilgisi (opsiyonel, debug için)
    const cacheStats = {
      cache_read:  response.usage.cache_read_input_tokens || 0,
      cache_write: response.usage.cache_creation_input_tokens || 0,
      input:       response.usage.input_tokens,
      output:      response.usage.output_tokens,
    };

    return res.status(200).json({ ...result, _cache: cacheStats });
  } catch (err) {
    console.error('[analyze]', err);

    // Mod'a uygun hata yanıtı (safe defaults)
    const errMode = req.body?.mode;
    const errBody = (msg) => {
      if (errMode === 'classify') return { is_health: false, reason: msg };
      if (errMode === 'delta')    return { delta: 0, reason: msg };
      return { score: 50, reason: msg }; // content + claim
    };

    if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json(errBody('API kotası doldu, lütfen sonra tekrar deneyin.'));
    }
    if (err instanceof Anthropic.APIError) {
      return res.status(err.status || 500).json(errBody(`API hatası: ${err.message}`));
    }
    return res.status(500).json(errBody('Beklenmedik hata.'));
  }
}
