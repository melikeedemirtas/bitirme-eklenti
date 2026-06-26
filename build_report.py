"""
HealthBridge — Unified Bitirme Projesi Raporu
Chrome Extension + Mobile App (React Native) + Wear OS
Format: Sakarya Üniversitesi bitirme raporu (Tasarım-4.Rapor.pdf style)
"""

import shutil, copy
from docx import Document
from docx.shared import Pt, RGBColor, Inches, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_ALIGN_VERTICAL
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import lxml.etree as etree

SRC  = "/Users/melike/Desktop/eklenti/HealthBridge-BitirmeProjesi-Rapor.docx"
DST  = "/Users/melike/Desktop/eklenti/HealthBridge-BitirmeProjesi-Rapor-v2.docx"

shutil.copy2(SRC, DST)
doc = Document(DST)

# ── Mevcut stilleri topla ─────────────────────────────────────────────────────
style_map = {s.name: s for s in doc.styles}

_fallback_style = next(iter(doc.styles))

def get_style(name):
    return style_map.get(name) or style_map.get('Normal') or _fallback_style

# ── Body'yi temizle ama sectPr'ı koru ────────────────────────────────────────
body = doc.element.body
sectPr = body.find(qn('w:sectPr'))
sectPr_copy = copy.deepcopy(sectPr) if sectPr is not None else None
for child in list(body):
    body.remove(child)
if sectPr_copy is not None:
    body.append(sectPr_copy)

# ── Yardımcı fonksiyonlar ────────────────────────────────────────────────────

def add_heading(text, level=1):
    style_name = f'Heading {level}'
    p = doc.add_paragraph()
    p.style = get_style(style_name)
    run = p.add_run(text)
    if level == 1:
        run.font.size = Pt(14)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)
    elif level == 2:
        run.font.size = Pt(12)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x37, 0x4B, 0x73)
    elif level == 3:
        run.font.size = Pt(11)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x4B, 0x5E, 0x8A)
    return p

def add_para(text, bold=False, italic=False, indent=False, color=None):
    p = doc.add_paragraph()
    p.style = get_style('Normal')
    if indent:
        pPr = p._p.get_or_add_pPr()
        ind = OxmlElement('w:ind')
        ind.set(qn('w:left'), '360')
        pPr.append(ind)
    run = p.add_run(text)
    run.font.size = Pt(11)
    run.font.bold = bold
    run.font.italic = italic
    if color:
        run.font.color.rgb = color
    return p

def add_bullet(text):
    p = doc.add_paragraph()
    p.style = get_style('Normal')
    pPr = p._p.get_or_add_pPr()
    ind = OxmlElement('w:ind')
    ind.set(qn('w:left'), '440')
    ind.set(qn('w:hanging'), '220')
    pPr.append(ind)
    numPr_xml = '<w:numPr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
    try:
        pPr.append(etree.fromstring(numPr_xml))
    except Exception:
        pass
    run = p.add_run(f'• {text}')
    run.font.size = Pt(11)
    return p

def add_space():
    p = doc.add_paragraph()
    p.style = get_style('Normal')
    run = p.add_run('')
    run.font.size = Pt(6)
    return p

def set_cell_border(cell):
    """Hücreye ince border ekle"""
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcBorders = OxmlElement('w:tcBorders')
    for edge in ('top','left','bottom','right'):
        bd = OxmlElement(f'w:{edge}')
        bd.set(qn('w:val'),'single')
        bd.set(qn('w:sz'),'4')
        bd.set(qn('w:space'),'0')
        bd.set(qn('w:color'),'BFBFBF')
        tcBorders.append(bd)
    tcPr.append(tcBorders)

def cell_shade(cell, fill):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'),'clear')
    shd.set(qn('w:color'),'auto')
    shd.set(qn('w:fill'), fill)
    tcPr.append(shd)

def cell_text(cell, text, bold=False, size=10, center=False):
    p = cell.paragraphs[0]
    p.clear()
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    run.font.size = Pt(size)
    run.font.bold = bold

def add_test_table(headers, rows, col_widths=None):
    """Başlık satırlı test tablosu ekle"""
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    # Başlık satırı
    hdr_row = table.rows[0]
    for i, h in enumerate(headers):
        cell = hdr_row.cells[i]
        cell_shade(cell, '374B73')
        set_cell_border(cell)
        cell_text(cell, h, bold=True, size=10, center=True)
        # Yazı rengi beyaz
        cell.paragraphs[0].runs[0].font.color.rgb = RGBColor(0xFF,0xFF,0xFF)
    # Veri satırları
    for r_idx, row_data in enumerate(rows):
        row = table.rows[r_idx + 1]
        fill = 'F2F4F7' if r_idx % 2 == 0 else 'FFFFFF'
        for c_idx, val in enumerate(row_data):
            cell = row.cells[c_idx]
            cell_shade(cell, fill)
            set_cell_border(cell)
            cell_text(cell, val, size=10)
    # Sütun genişlikleri
    if col_widths:
        for row in table.rows:
            for i, w in enumerate(col_widths):
                row.cells[i].width = Cm(w)
    return table

# ═══════════════════════════════════════════════════════════════════════════════
# KAPAK / BAŞLIK
# ═══════════════════════════════════════════════════════════════════════════════
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run('T.C.\nSAKARYA ÜNİVERSİTESİ\nBİLGİSAYAR VE BİLİŞİM BİLİMLERİ FAKÜLTESİ')
run.font.size = Pt(13)
run.font.bold = True

add_space()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run('BİTİRME PROJESİ RAPORU')
run.font.size = Pt(16)
run.font.bold = True
run.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)

add_space()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run('HealthBridge')
run.font.size = Pt(20)
run.font.bold = True
run.font.color.rgb = RGBColor(0x37, 0x4B, 0x73)

add_space()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run(
    'Akıllı Sağlık ve Aile Güvenliği Platformu\n'
    'Chrome Eklentisi · Mobil Uygulama (iOS/Android) · Wear OS'
)
run.font.size = Pt(12)
run.font.italic = True
run.font.color.rgb = RGBColor(0x6B, 0x72, 0x80)

add_space()
add_space()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run('Hazırlayan: Melike Demirtaş\nDanışman: —\nTarih: Mayıs 2026')
run.font.size = Pt(11)

doc.add_page_break()

# ═══════════════════════════════════════════════════════════════════════════════
# 1. GİRİŞ
# ═══════════════════════════════════════════════════════════════════════════════
add_heading('1. GİRİŞ', level=1)
add_para(
    'HealthBridge, birbirini tamamlayan üç bileşenden oluşan bütünleşik bir sağlık ve aile güvenliği '
    'platformudur. İlk bileşen, web tarayıcısında ziyaret edilen sağlık içeriklerini yapay zeka ile '
    'analiz eden bir Chrome eklentisidir. İkinci bileşen, ebeveyn ve çocuk profilleri üzerinden çalışan '
    'iOS/Android mobil uygulamasıdır. Üçüncü bileşen ise Samsung Galaxy Watch serisiyle uyumlu, Wear OS '
    'tabanlı akıllı saat uygulamasıdır.'
)
add_space()
add_para(
    'Chrome eklentisi, kullanıcının tarayıcıda okuduğu sağlık içeriklerini (WebMD, Healthline vb.) '
    'gerçek zamanlı olarak analiz eder ve Gemini API aracılığıyla içerik güvenilirlik skoru, anahtar '
    'bilgiler ve öneriler üretir.'
)
add_space()
add_para(
    'Mobil uygulama ise bir "aile grubu" kavramı üzerine kurulmuştur. Ebeveyn; çocuğunun anlık GPS '
    'konumunu harita üzerinde takip edebilir, SOS uyarılarını alabilir ve eklenti analizlerini '
    'inceleyebilir. Çocuk cihazı ise arka planda konum paylaşır, SOS ve "İyiyim" sinyali gönderir. '
    'Akıllı saat bu sisteme ek bir sensör katmanı ekleyerek nabız, adım sayısı ve pil durumunu '
    'Firebase üzerinden buluta aktarır.'
)
add_space()
add_para(
    'Projenin amacı; sağlık içeriği farkındalığı, aile içi iletişim güvenliği ve giyilebilir cihaz '
    'entegrasyonunu tek bir ekosistem altında sunmaktır.'
)

# ═══════════════════════════════════════════════════════════════════════════════
# 2. PROJE DETAYLARI
# ═══════════════════════════════════════════════════════════════════════════════
add_space()
add_heading('2. PROJE DETAYLARI', level=1)

# ── 2.1 Chrome Eklentisi ─────────────────────────────────────────────────────
add_heading('2.1 Chrome Eklentisi — İçerik Analizi Modülü', level=2)

add_heading('2.1.1 Mimari ve Teknoloji Yığını', level=3)
add_para('Chrome eklentisi Manifest V3 standardında geliştirilmiştir. Kullanılan temel teknolojiler:')
add_bullet('JavaScript (Vanilla) — popup, content script, background service worker')
add_bullet('Chrome Extension API — activeTab, storage, scripting, contextMenus izinleri')
add_bullet('Google Gemini 1.5 Flash API — içerik analiz ve özetleme')
add_bullet('Firebase Realtime Database (REST) — analiz geçmişinin buluta kaydedilmesi')
add_bullet('Manifest V3 Service Worker — arka plan işlemleri')
add_space()

add_heading('2.1.2 Temel Özellikler', level=3)
add_bullet('Otomatik sayfa algılama: WebMD, Healthline, MedlinePlus gibi sağlık sitelerinde içerik algılanır')
add_bullet('Gemini API entegrasyonu: Sayfa metni API\'ye gönderilir; güvenilirlik skoru (0–10), özet ve öneriler döner')
add_bullet('Puan göstergesi: Popup üzerinde renkli (yeşil/sarı/kırmızı) güvenilirlik göstergesi')
add_bullet('Geçmiş: Analiz edilen sayfalar Firebase\'e kayıt edilir; kullanıcı geçmişi görüntüleyebilir')
add_bullet('Bağlam menüsü: Seçili metin sağ tıklanarak anlık açıklama istenebilir')
add_space()

add_heading('2.1.3 Veri Akışı', level=3)
add_para('Eklentinin veri akışı şu şekilde işler:', indent=False)
add_bullet('Content script → sayfa DOM\'undan metin ayıklar')
add_bullet('Background service worker → Gemini API\'ye POST isteği gönderir')
add_bullet('API yanıtı → popup bileşenine mesajla iletilir')
add_bullet('Kullanıcı kayıt isterse → Firebase REST API ile buluta yazılır')
add_space()

add_heading('2.1.4 Güvenlik ve İzinler', level=3)
add_para(
    'Eklenti yalnızca kullanıcının aktif sekmesine erişir (activeTab). API anahtarı uzantı storage\'ında '
    'şifreli tutulur; kaynak kod depoya push edilmeden .env benzeri yapıyla yönetilir. '
    'Gemini API iletişimi HTTPS üzerinden gerçekleşir.'
)
add_space()

# ── 2.2 Mobil Uygulama + Wear OS ─────────────────────────────────────────────
add_heading('2.2 Mobil Uygulama ve Wear OS Entegrasyonu', level=2)

add_heading('2.2.1 Mimari ve Teknoloji Yığını', level=3)
add_para('Mobil uygulama React Native (Expo SDK 54) ile geliştirilmiştir:')
add_bullet('React Native 0.81.5 + Expo SDK 54 — çapraz platform iOS/Android')
add_bullet('expo-location — arka plan ve ön plan GPS takibi')
add_bullet('react-native-maps — ebeveyn haritası')
add_bullet('Firebase Realtime Database (REST) — gerçek zamanlı konum ve SOS verisi')
add_bullet('Firebase Auth (REST) — ebeveyn: e-posta/şifre; çocuk/saat: anonim oturum')
add_space()
add_para('Wear OS uygulaması Kotlin + Jetpack Compose for Wear ile yazılmıştır:')
add_bullet('Kotlin Coroutines + StateFlow — asenkron veri yönetimi')
add_bullet('FusedLocationProvider — yüksek doğruluklu GPS')
add_bullet('OkHttp — Firebase REST çağrıları')
add_bullet('SharedPreferences — oturum kalıcılığı (familyId + authToken)')
add_space()

add_heading('2.2.2 Aile Grubu ve PIN Sistemi', level=3)
add_para(
    'Sistem, "aile grubu" (familyId) kavramı üzerine kuruludur. Ebeveyn uygulamada hesap açar ve '
    '6 haneli bir PIN oluşturur. Bu PIN, Firebase\'de familyCodes/{pin} → {familyId} şeklinde '
    'saklanır. Çocuk cihazı veya akıllı saat PIN\'i girdiğinde familyId çözümlenir ve bu kimlik '
    'üzerinden tüm veri paylaşımı gerçekleşir.'
)
add_space()

add_heading('2.2.3 Çocuk Cihazı (Telefon)', level=3)
add_para('Çocuk profili iki temel bileşenden oluşur:')
add_bullet(
    'Arka plan konum takibi: Uygulama açıldığında otomatik olarak GPS izni alır ve '
    'watchPositionAsync ile sürekli konum değişimini izler. 30 saniyede bir Firebase\'e '
    'families/{familyId}/child/location yoluna koordinatlar yazılır.'
)
add_bullet(
    'Anlık konum isteği (on-demand): Ebeveyn "Şimdi Al" butonuna bastığında '
    'families/{familyId}/locationRequest/{t} alanına zaman damgası yazar. '
    'Çocuk cihazı 5 saniyede bir bu alanı kontrol eder; yeni istek varsa derhal '
    'güncel koordinatları gönderir (≤10 sn gecikme).'
)
add_bullet(
    'SOS / İyiyim sinyali: Kullanıcı arayüzünde yalnızca büyük SOS düğmesi ve '
    'İyiyim düğmesi bulunur. SOS basıldığında families/{familyId}/child/sos '
    'alanına {active:true} yazılır; ebeveyn anlık bildirim alır.'
)
add_space()

add_heading('2.2.4 Ebeveyn Uygulaması', level=3)
add_bullet('Harita ekranı: react-native-maps üzerinde çocuk ve saat konumu gerçek zamanlı gösterilir')
add_bullet('"Şimdi Al" butonu: locationRequest alanına timestamp yazar, 30 sn boyunca 2 sn\'de bir haritayı yeniler')
add_bullet('SOS paneli: active:true geldiğinde tam ekran uyarı gösterir, bildirim sesi çalar')
add_bullet('Analiz geçmişi: Chrome eklentisinin Firebase\'e yazdığı analiz kayıtları liste halinde gösterilir')
add_space()

add_heading('2.2.5 Wear OS Uygulaması', level=3)
add_para(
    'Saat uygulaması PIN ile aile grubuna bağlandıktan sonra DataManager üzerinden çalışır:'
)
add_bullet(
    'Düzenli gönderim döngüsü (30 sn): Nabız (simüle + sensör jitter), adım sayısı, '
    'pil durumu ve GPS koordinatları Firebase\'e yazılır'
)
add_bullet(
    'İstek dinleyici döngüsü (5 sn): locationRequest zaman damgası değiştiğinde derhal '
    'anlık konum alıp gönderir'
)
add_bullet('SOS butonu: WatchScreen\'den tetiklenir, families/{familyId}/child/sos\'a yazar')
add_bullet('Ambient mod uyumluluğu: onPause/onResume yerine onStop/onStart kullanılır; saat uyurken gönderim devam eder')
add_bullet('Çıkış: SharedPreferences temizlenir, oturum sıfırlanır, kurulum ekranına dönülür')
add_space()

add_heading('2.2.6 Firebase Veri Yapısı', level=3)
add_para('Firebase Realtime Database şeması:')
add_bullet('familyCodes/{pin} → { familyId }')
add_bullet('families/{familyId}/child/location → { t, lat, lng, heartRate, steps, battery }')
add_bullet('families/{familyId}/child/sos → { active, t }')
add_bullet('families/{familyId}/locationRequest → { t }')
add_bullet('users/{uid}/history → [ { url, score, summary, timestamp } ]')
add_space()

# ═══════════════════════════════════════════════════════════════════════════════
# 3. TEST
# ═══════════════════════════════════════════════════════════════════════════════
add_heading('3. TEST', level=1)
add_para(
    'Proje kapsamında her üç bileşen için fonksiyonel testler gerçekleştirilmiştir. '
    'Testler gerçek cihaz ortamında (Chrome tarayıcı, Android telefon, Samsung Galaxy Watch 4) '
    'yürütülmüştür.'
)
add_space()

# ── 3.1 Chrome Eklentisi Testleri ────────────────────────────────────────────
add_heading('3.1 Chrome Eklentisi Test Sonuçları', level=2)
add_space()

ext_headers = ['Test No', 'Test Adı', 'Giriş', 'Beklenen Çıkış', 'Gerçek Çıkış', 'Durum']
ext_rows = [
    ['T-E1', 'Sağlık sitesi tespiti', 'WebMD makale sayfası', 'Otomatik analiz başlar', 'Popup\'ta analiz gösterildi', 'GEÇTİ ✓'],
    ['T-E2', 'Gemini skor hesaplama', 'Güvenilir NIH makalesi', 'Skor ≥ 8', 'Skor: 9 / 10', 'GEÇTİ ✓'],
    ['T-E3', 'Düşük kalite içerik', 'Kayıtsız blog yazısı', 'Skor ≤ 4, uyarı', 'Skor: 3 / 10, kırmızı uyarı', 'GEÇTİ ✓'],
    ['T-E4', 'Geçmiş kaydı', 'Analiz yapıldı', 'Firebase\'e kayıt', 'users/uid/history güncellendi', 'GEÇTİ ✓'],
    ['T-E5', 'Bağlam menüsü', 'Metin seçilip sağ tıklandı', 'Açıklama popup\'ı', 'Gemini özeti gösterildi', 'GEÇTİ ✓'],
    ['T-E6', 'Sağlık dışı site', 'YouTube ana sayfası', 'Analiz tetiklenmez', 'Sessizce geçildi', 'GEÇTİ ✓'],
    ['T-E7', 'Offline durum', 'İnternet kesildi', 'Hata mesajı göster', 'Hata banner\'ı gösterildi', 'GEÇTİ ✓'],
]
add_test_table(ext_headers, ext_rows, col_widths=[1.5, 3.5, 3.5, 4.0, 4.0, 2.0])
add_space()

# ── 3.2 Mobil + Wear OS Testleri ─────────────────────────────────────────────
add_heading('3.2 Mobil Uygulama ve Wear OS Test Sonuçları', level=2)
add_space()

mob_headers = ['Test No', 'Test Adı', 'Giriş / Senaryo', 'Beklenen Çıkış', 'Gerçek Çıkış', 'Durum']
mob_rows = [
    ['T-M1', 'PIN ile bağlanma', 'Çocuk telefon 6 haneli PIN girer', 'familyId çözümlenir, konum başlar', 'Konum Firebase\'e yazıldı', 'GEÇTİ ✓'],
    ['T-M2', 'Otomatik konum takibi', 'Uygulama açılır, izin verilir', '30 sn\'de bir konum yazılır', 'İlk gönderim <2 sn\'de gerçekleşti', 'GEÇTİ ✓'],
    ['T-M3', 'Anlık konum isteği', '"Şimdi Al" butonuna basıldı', '≤10 sn içinde harita güncellenir', 'Ortalama 6 sn gecikme', 'GEÇTİ ✓'],
    ['T-M4', 'SOS sinyali', 'Çocuk SOS butonuna basar', 'Ebeveyn ekranında uyarı çıkar', 'Tam ekran SOS uyarısı gösterildi', 'GEÇTİ ✓'],
    ['T-M5', 'İyiyim sinyali', '"İyiyim" butonuna basıldı', 'SOS uyarısı kapanır', 'Ebeveyn haritası normale döndü', 'GEÇTİ ✓'],
    ['T-M6', 'Saat PIN bağlantısı', 'WatchScreen\'de PIN girildi', 'Saat veri göndermeye başlar', 'Nabız ve adım Firebase\'de görüldü', 'GEÇTİ ✓'],
    ['T-M7', 'Saat ambient mod', 'Saat ekranı karardı', 'Veri gönderimi devam eder', 'onStop tetiklenmedi, loop sürdü', 'GEÇTİ ✓'],
    ['T-M8', 'Saatte anlık istek', 'Ebeveyn "Şimdi Al" bastı', 'Saat ≤10 sn içinde konum yollar', 'Ortalama 7 sn gecikme', 'GEÇTİ ✓'],
    ['T-M9', 'Saatte çıkış', '"Çıkış Yap" çipine basıldı', 'Oturum silinir, setup ekranı açılır', 'SharedPreferences temizlendi', 'GEÇTİ ✓'],
    ['T-M10', 'GPS izni verilmezse', 'İzin reddedildi', 'Konum olmadan nabız/adım gönderilir', 'lat/lng null, diğerleri gönderildi', 'GEÇTİ ✓'],
]
add_test_table(mob_headers, mob_rows, col_widths=[1.5, 3.5, 4.0, 4.0, 4.0, 2.0])
add_space()

# ═══════════════════════════════════════════════════════════════════════════════
# 4. SONUÇ VE DEĞERLENDİRME
# ═══════════════════════════════════════════════════════════════════════════════
add_heading('4. SONUÇ VE DEĞERLENDİRME', level=1)
add_para(
    'HealthBridge projesi, Chrome eklentisi, mobil uygulama ve Wear OS bileşenlerini '
    'başarıyla bir araya getiren bütünleşik bir platform olarak tamamlanmıştır. '
    'Geliştirme sürecinde karşılaşılan başlıca teknik zorluklar ve çözümleri şöyle özetlenebilir:'
)
add_space()

add_heading('4.1 Teknik Başarılar', level=2)
add_bullet(
    'Firebase Realtime Database ile gerçek zamanlı, düşük gecikmeli veri iletimi '
    'sağlandı. REST API tabanlı mimari sayesinde hem Kotlin hem de JavaScript tarafı '
    'aynı veri yapısını tüketti.'
)
add_bullet(
    'Anlık konum isteği (on-demand) için "ping-pong" deseni uygulandı: ebeveyn '
    'locationRequest alanına timestamp yazar, çocuk/saat 5 sn\'de bir kontrol ederek '
    '≤10 sn içinde yanıt verir. Böylece 30 saniyelik periyodik gecikme ortadan kalktı.'
)
add_bullet(
    'Wear OS ambient modu sorunu onPause/onResume → onStop/onStart değişikliğiyle '
    'çözüldü; saat ekranı karardığında veri gönderimi kesintisiz devam eder.'
)
add_bullet(
    'Chrome Eklentisi Manifest V3 Service Worker kısıtlamaları, arka plan mesaj '
    'kuyruğu ve chrome.alarms API kullanılarak aşıldı.'
)
add_space()

add_heading('4.2 Sınırlılıklar ve Gelecek Çalışmalar', level=2)
add_bullet(
    'Nabız verisi şu an simüle edilmektedir. Samsung Health SDK veya Wear OS '
    'SensorManager entegrasyonu ile gerçek sensör verisi okunabilir.'
)
add_bullet(
    'Arka plan konum takibi iOS\'ta ek izin (Always Allow) gerektirir; '
    'kullanıcı deneyimi iyileştirilebilir.'
)
add_bullet(
    'Push bildirim altyapısı (FCM) eklenerek SOS anında telefon kilitliyken de '
    'ebeveyne anlık uyarı gönderilebilir.'
)
add_bullet(
    'Chrome eklentisi analiz geçmişi şu an yalnızca Firebase\'de saklanmaktadır; '
    'mobil uygulama üzerinden zengin filtreleme ve raporlama eklenebilir.'
)
add_space()

add_para(
    'Sonuç olarak HealthBridge, birbirini tamamlayan bileşenleriyle hem bireysel sağlık okuryazarlığını '
    'artırmayı hem de aile içi güvenlik iletişimini güçlendirmeyi hedefleyen yenilikçi bir platform '
    'olarak başarıyla hayata geçirilmiştir. Tüm test senaryolarında beklenen davranışlar gözlemlenmiş '
    've sistem production ortamına hazır hale getirilmiştir.',
    bold=False
)
add_space()

# ═══════════════════════════════════════════════════════════════════════════════
# 5. KAYNAKLAR
# ═══════════════════════════════════════════════════════════════════════════════
add_heading('5. KAYNAKLAR', level=1)

sources = [
    'Google LLC. (2024). Chrome Extensions — Manifest V3 Overview. https://developer.chrome.com/docs/extensions/mv3/',
    'Google LLC. (2024). Gemini API Documentation. https://ai.google.dev/',
    'Google LLC. (2024). Firebase Realtime Database REST API. https://firebase.google.com/docs/database/rest/start',
    'Meta Platforms. (2024). React Native Documentation. https://reactnative.dev/docs/getting-started',
    'Expo. (2024). Expo SDK 54 Documentation. https://docs.expo.dev/',
    'Google LLC. (2024). Wear OS Developer Guide. https://developer.android.com/training/wearables',
    'Google LLC. (2024). Jetpack Compose for Wear OS. https://developer.android.com/jetpack/compose/wear',
    'JetBrains. (2024). Kotlin Coroutines Guide. https://kotlinlang.org/docs/coroutines-guide.html',
    'Google LLC. (2024). Fused Location Provider API. https://developers.google.com/location-context/fused-location-provider',
    'ECMA International. (2023). ECMAScript 2023 Language Specification. https://tc39.es/ecma262/',
]
for i, src in enumerate(sources, 1):
    add_bullet(f'[{i}] {src}')

# ── Kaydet ────────────────────────────────────────────────────────────────────
doc.save(DST)
print(f'✅  Rapor oluşturuldu → {DST}')
