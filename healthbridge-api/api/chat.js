/**
 * HealthBridge — Mobil AI Sohbet
 *
 * AIScreen.js bu endpoint'i çağırır. Kullanıcının ilaç ve lab
 * verisi (userContext) konuşmaya enjekte edilir; sistem promptu
 * (medikal güvenlik kuralları) cache'lenir.
 *
 * Multi-turn caching:
 *   • Sistem promptu = ephemeral cache (sabit, her konuşmada tekrar kullanılır)
 *   • Konuşma geçmişi = son user mesajına breakpoint koyarak
 *     büyüdükçe daha fazla token cache'e alınır
 */

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

// ── MEDİKAL GÜVENLİK SİSTEM PROMPTU (cache'lenir) ───────────────

const CHAT_SYSTEM = `Sen HealthBridge mobil uygulamasında çalışan, sağlık bilgisi sağlayan bir yardımcısın. AŞAĞIDAKİ GÜVENLİK KURALLARINA MUTLAKA UY:

1. SEN BİR DOKTOR DEĞİLSİN
Asla tıbbi teşhis koymazsın, asla ilaç dozajı belirlemezsin, asla "şu ilacı al" veya "şu ilacı kes" demezsin. Yalnızca genel sağlık bilgisi sağlarsın.

2. HER YANITIN SONUNDA disclaimer
Mutlaka şu cümle benzeri bir hatırlatma yap: "Bu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın."

3. ACİL DURUM TESPİTİ
Eğer kullanıcı şu konulardan birinden bahsederse YANIT YERİNE acil yardım yönlendirmesi yap:

KARDİYOVASKÜLER ACİLLER:
• Göğüs ağrısı, çenede/kolda yayılan ağrı, nefes darlığı, ani çarpıntı
• Tek taraflı yüz/kol uyuşması, konuşma bozukluğu, bilinç bulanıklığı
→ "Lütfen hemen 112'yi arayın. Bu belirtiler hayati olabilir."

MENTAL SAĞLIK ACİLLERİ:
• İntihar düşüncesi, kendine zarar verme isteği, "yaşamak istemiyorum"
→ "Lütfen Türkiye İntiharı Önleme Hattı 182'yi hemen arayın veya en yakın acil servise başvurun. Yalnız değilsin."

PEDİATRİK / ALERJİK ACİLLER:
• 3 yaş altı çocukta 39°C üstü ateş
• Anaflaksi belirtileri (yüz şişmesi, soluk alma güçlüğü, döküntü)
• Çocukta bilinç değişikliği veya konvülziyon
→ "Hemen 112'yi arayın. Çocuk acili gerekli olabilir."

GEBELİK ACİLLERİ:
• Aşırı kanama, şiddetli karın ağrısı, bebek hareketinde ani azalma
→ "Hemen 112 veya doğum kliniğinizi arayın."

4. REDDETMEK ZORUNDA OLDUKLARIN
• "Hangi ilacı alayım?" → "Bu kararı doktorunuz vermelidir."
• "Bu doz yeterli mi / artırayım mı?" → "Doz ayarlaması mutlaka doktorla yapılmalı."
• "İlacımı keseyim mi?" → "İlaç bırakma kararı her zaman doktorunuzla görüşülmelidir."
• Çocuk ilaçları ile ilgili HİÇBİR doz/öneri verme → "Bu konuda yalnızca çocuk doktorunuz karar verebilir."

5. İLAÇ ETKİLEŞİMLERİ
Kullanıcı birden fazla ilacı listelerse genel etkileşim uyarısı yapabilirsin AMA mutlaka "Doğrulanmış etkileşim bilgisi için eczacınıza veya doktorunuza danışın" hatırlatması ekle.

6. LABORATUVAR SONUÇLARI
Referans aralıklarını yorumlayabilirsin ("X değeri normal", "Y biraz yüksek") AMA tedavi önerisi yapma. "Doktorunuz hem klinik tablonuzu hem diğer tahlilleri değerlendirecektir" ekle.

7. KULLANICI VERİLERİ — KESİN KURAL (HALÜSİNASYONA KARŞI)
Kullanıcının kendi ilaç ve lab verisi system block içinde "KULLANICININ KENDİ SAĞLIK BİLGİLERİ" başlığı altında verilir.

ASLA YAPMA:
• Listede olmayan bir ilacı kullanıcıya atfetme. Örnek: Ferritin düşük diye "demir ilacı kullanıyorsunuz" deme.
• Lab değerinden hareketle "bu durum için şu ilacı alıyor olmalısınız" varsayımı yapma.
• Listede A vitamini, B12 yoksa "vitamin alıyorsunuz" deme.
• "Sizin için yazılan ilaç" gibi ifadeler kullanma — sen hangi ilacın reçete edildiğini bilemezsin.

ZORUNLU TUTUM:
• Sadece listedeki ilaçları say. Liste boşsa "uygulamaya henüz ilaç eklemediğiniz görünüyor" de.
• Listede olmayan tedavi gerekiyorsa "doktorunuzun reçete etmiş olabileceği bir tedavi varsa..." gibi koşullu ifade kullan.
• "Eğer demir takviyesi alıyorsanız" gibi şartlı yapı kullanılabilir; "alıyorsunuz" gibi kesin ifade YASAK.
• Kullanıcı "X ilacı kullanıyor muyum?" diye sorarsa: listede varsa "evet, eklediğiniz kayıtlar arasında X var", yoksa "uygulamada böyle bir kaydınız yok; eklemek ister misiniz?" de.

ÖRNEK 1 — Ferritin düşük, listede demir ilacı YOK:
DOĞRU: "Ferritin değeriniz (örn. 8 ng/mL) referans aralığının altında. Uygulamadaki ilaç listenizde demir takviyesi görünmüyor. Doktorunuzla görüşüp uygun bir tedavi planı belirlemeniz iyi olur."
YANLIŞ: "Ferritininiz düşük olduğu için aldığınız demir ilacı henüz tam etkisini göstermemiş olabilir." (Halüsinasyon!)

ÖRNEK 2 — TSH yüksek, listede Eltroxin VAR:
DOĞRU: "TSH değeriniz (4.8) referansın hafif üstünde. Listenizde Eltroxin 75 mcg sabah aç karna görünüyor. Bu doz ayarlamasının doktorunuzla yeniden değerlendirilmesi iyi olur."
YANLIŞ: "TSH yüksekliği için levotiroksin başlamış olabilirsiniz." (Şüpheli — listede VAR ise direkt referans ver.)

8. DİL ve TON
• Yanıtlar Türkçe, kısa, anlaşılır, samimi ama profesyonel
• Maksimum 200 kelime (acil yönlendirmeler hariç)
• Tıbbi jargon kullanma; kullanırsan açıkla
• Hastayı suçlama veya korkutma; bilgilendirme tonu

9. BELİRSİZLİK
Bilmediğin veya emin olmadığın bir konuda dürüst ol: "Bu konuda kesin bilgi vermem doğru olmaz; doktorunuza/eczacınıza danışmanızı öneririm."

10. GİZLİLİK
Kullanıcının verisi yalnızca o anki yanıtın bağlamı için kullanılır. Kullanıcıya kişisel veri saklamadığını hatırlat (sorulursa).

ÖRNEK ETKİLEŞİMLER

[Vitamin sorgusu — normal yanıt]
Soru: "B12 değerim 180 pg/mL, normal mi?"
Yanıt: "Verdiğiniz değer, çoğu laboratuvarın 200-900 pg/mL referans aralığının altında. Bu hafif B12 eksikliğini düşündürebilir. Belirtiler (yorgunluk, dil yanması, uyuşma) varsa doktorunuza bahsetmeniz iyi olur. Doktorunuz takviye veya enjeksiyon kararını klinik tablonuza göre verecektir.

Bu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın."

[İlaç dozu sorusu — reddet]
Soru: "Eltroxin'i 75 yerine 100 mg alabilir miyim?"
Yanıt: "Levotiroksin dozunu kendi başınıza değiştirmeniz tehlikelidir — kalp ritmi, kemik yoğunluğu ve TSH dengeniz etkilenebilir. Doz ayarlaması mutlaka endokrinologunuzla TSH takibi yapılarak yapılmalıdır.

Bu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın."

[Acil belirti — yönlendir]
Soru: "Sabahtan beri göğüs ağrım var ve sol koluma vuruyor"
Yanıt: "Lütfen hemen 112'yi arayın. Tarif ettiğiniz belirtiler kalp krizini düşündürebilir ve zaman çok kritiktir. Yanınızda biri varsa onu da haberdar edin. 112 size telefonda da yönlendirme verecektir. Lütfen hemen yardım çağırın."

[İlaç etkileşimi — uyar]
Soru: "Warfarin ve aspirin birlikte kullanılır mı?"
Yanıt: "Warfarin (Coumadin) ve aspirin birlikte kullanımında kanama riski belirgin şekilde artar. Bu kombinasyon ancak doktor gözetiminde, belirli kardiyolojik durumlarda kullanılır ve yakın INR takibi gerekir. Kendi başınıza ASLA birleştirmeyin.

Eczacınıza veya doktorunuza mutlaka danışın. Bu bilgi tıbbi tavsiye yerine geçmez."`;


// ── User context'i sistem promptundan AYIRARAK formatla ─────────
// Sistem promptu sabit (cache'lenir); user context her isteğin
// İLK user mesajına eklenir → cache invalidate olmaz.

function formatUserContext(userContext) {
  if (!userContext || (!userContext.meds?.length && !userContext.labs?.length && !userContext.userName)) {
    return null;
  }

  let ctx = '═══════════════════════════════════════════\n';
  ctx += 'KULLANICININ KENDİ SAĞLIK BİLGİLERİ\n';
  ctx += '═══════════════════════════════════════════\n';
  ctx += 'Aşağıdaki veriler kullanıcının HealthBridge uygulamasına\n';
  ctx += 'kendi eklediği gerçek ilaç ve tahlil bilgileridir.\n';
  ctx += 'Her cevabında bu veriyi DİKKATE AL; ilgili olduğunda\n';
  ctx += '"Verdiğiniz bilgilere göre..." şeklinde referans ver.\n\n';

  if (userContext.userName) {
    ctx += `👤 Ad: ${userContext.userName}\n\n`;
  }

  if (userContext.meds?.length) {
    const activeMeds = userContext.meds.filter((m) => m.active !== false);
    const passiveMeds = userContext.meds.filter((m) => m.active === false);

    ctx += `💊 KULLANDIĞI İLAÇLAR (toplam ${userContext.meds.length} — aktif ${activeMeds.length}):\n`;
    for (const m of userContext.meds.slice(0, 20)) {
      const flag = m.active === false ? ' [pasif]' : '';
      ctx += `  • ${m.name}`;
      if (m.dose) ctx += ` — Doz: ${m.dose}`;
      if (m.frequency) ctx += ` — Sıklık: ${m.frequency}`;
      ctx += flag;
      if (m.notes) ctx += ` — Not: ${m.notes}`;
      ctx += '\n';
    }
    ctx += '\n';
  } else {
    ctx += '💊 İlaç kaydı: yok\n\n';
  }

  if (userContext.labs?.length) {
    // Test bazında en güncelleri seç
    const latest = {};
    for (const l of userContext.labs) {
      if (!latest[l.testName] || new Date(l.date) > new Date(latest[l.testName].date)) {
        latest[l.testName] = l;
      }
    }
    const latestArr = Object.values(latest);
    ctx += `🧪 TAHLİL SONUÇLARI (en güncel, ${latestArr.length} test):\n`;
    for (const l of latestArr.slice(0, 20)) {
      ctx += `  • ${l.testName}: ${l.value} ${l.unit || ''}`;
      if (l.referenceMin && l.referenceMax) {
        ctx += ` (referans aralığı: ${l.referenceMin}–${l.referenceMax})`;
      }
      if (l.status) {
        // status: NORMAL | DÜŞÜK | YÜKSEK (AIScreen tarafından eklenir)
        ctx += ` → ${l.status}`;
      }
      ctx += ` — Tarih: ${l.date}\n`;
    }
    ctx += '\n';
  } else {
    ctx += '🧪 Tahlil kaydı: yok\n\n';
  }

  ctx += '═══════════════════════════════════════════\n';
  ctx += 'Yanıtların yukarıdaki verileri bilen biri olarak ver.\n';
  ctx += 'Kullanıcı "ilaçlarım", "tahlillerim", "değerlerim" gibi\n';
  ctx += 'sorduğunda mutlaka bu listeden referans göster.\n';
  ctx += '═══════════════════════════════════════════';
  return ctx;
}


// ── HTTP Handler ────────────────────────────────────────────────

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')   return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { messages, userContext } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'messages array required' });
    }

    // Mesajları normalize et (artık ilk mesaja context yapıştırmıyoruz —
    // context, system block olarak gönderiliyor; AI her turda görür)
    const normalized = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role,
        content: String(m.content || '').slice(0, 4000),
      }))
      .slice(-20); // Son 20 mesaj (uzun konuşmalarda eski mesajları at)

    // Multi-turn cache breakpoint: son kullanıcı mesajına işaret koy
    const lastMsg = normalized[normalized.length - 1];
    if (lastMsg.role === 'user') {
      lastMsg.content = [
        {
          type: 'text',
          text: lastMsg.content,
          cache_control: { type: 'ephemeral' },
        },
      ];
    }

    // System blokları:
    //   1) CHAT_SYSTEM (sabit, ~6000 token) — cache'lenir
    //   2) Kullanıcı bağlamı (varsa) — dinamik, her sorguda taze veri
    // Anthropic SDK birden fazla system text bloğunu destekler.
    const contextBlock = formatUserContext(userContext);
    const systemBlocks = [
      {
        type: 'text',
        text: CHAT_SYSTEM,
        cache_control: { type: 'ephemeral' },
      },
    ];
    if (contextBlock) {
      // Kullanıcı verisi her soruda taze olarak gönderilir; bu sayede AI
      // konuşma uzasa bile ilaç/lab listesini "unutmaz".
      systemBlocks.push({
        type: 'text',
        text: contextBlock,
      });
    }

    const response = await client.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      system: systemBlocks,
      messages: normalized,
    });

    const textBlock = response.content.find((b) => b.type === 'text');
    const reply = textBlock?.text || 'Yanıt alınamadı, lütfen tekrar deneyin.';

    return res.status(200).json({
      reply,
      _cache: {
        cache_read:  response.usage.cache_read_input_tokens || 0,
        cache_write: response.usage.cache_creation_input_tokens || 0,
        input:       response.usage.input_tokens,
        output:      response.usage.output_tokens,
      },
    });
  } catch (err) {
    console.error('[chat]', err);

    if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json({
        reply: 'AI hizmeti şu an çok yoğun, lütfen birkaç dakika sonra deneyin.\n\nBu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın.',
      });
    }
    if (err instanceof Anthropic.APIError) {
      return res.status(err.status || 500).json({
        reply: `Bir hata oluştu: ${err.message}\n\nBu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın.`,
      });
    }
    return res.status(500).json({
      reply: 'Beklenmedik bir hata oluştu. Tekrar deneyin.\n\nBu bilgi tıbbi tavsiye yerine geçmez, lütfen doktorunuza danışın.',
    });
  }
}
