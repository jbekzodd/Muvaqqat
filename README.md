# MOVAQQAT ♟️ — Shaxmatda Rivojlanishning Yo'li

Shaxmat ustozi va o'quvchilari uchun Telegram bot.

## Bot nima qila oladi

**Ustoz (admin) uchun** — `/start` → 👑 Admin panel:
- ➕ Dars qo'shish (oflayn yoki onlayn — Zoom/Meet havolasi bilan). O'quvchilarga darhol xabar boradi.
- ✖️ Darsni bekor qilish — o'quvchilarga xabar boradi.
- ➕ Vazifa berish — bitta o'quvchiga yoki hammaga.
- 👥 O'quvchilar ro'yxati, reyting va bajarilgan vazifalar.
- 📊 Umumiy statistika.
- Avtomatik: yangi o'quvchi ro'yxatdan o'tsa, vazifa bajarilsa, muddati o'tsa — xabar keladi.
- Avtomatik: har juma 18:00 da haftalik hisobot.

**O'quvchi uchun** — `/start` → Ro'yxatdan o'tish:
- 📚 Darslarim, 📝 Uy vazifalarim ("✅ bajardim" tugmasi bilan), 📊 Statistikam.
- ♟ Lichess ulash — reyting har kuni avtomatik yangilanadi.
- Avtomatik: dars boshlanishidan 15 daqiqa oldin eslatma (onlayn bo'lsa havola bilan).

Admin kimligi `TELEGRAM_ADMIN` sozlamasidagi Telegram username bo'yicha aniqlanadi.

## Qayerda ishlaydi

| Qism | Xizmat |
|---|---|
| Bot server (24/7) | [Render](https://render.com) — `render.yaml` orqali |
| Ma'lumotlar bazasi | [Supabase](https://supabase.com) — loyiha `movaqqat` |
| Kod | GitHub — `jbekzodd/Muvaqqat` |

GitHub'ga yangi kod yuborilsa, Render uni o'zi yangilaydi.

## Sozlamalar (Render → movaqqat → Environment)

| Nomi | Nima |
|---|---|
| `BOT_TOKEN` | @BotFather bergan token |
| `SUPABASE_URL` | Supabase → Project Settings → API → URL |
| `SUPABASE_KEY` | Supabase → Project Settings → API → **secret** kalit |
| `TELEGRAM_ADMIN` | Ustozning Telegram username'i (`@` siz) |

⚠️ Bu kalitlarni hech kimga yubormang va GitHub'ga yuklamang (`.env` fayl avtomatik yashirilgan).

## Muammo bo'lsa

1. Render → movaqqat → **Logs** ni oching. `❌` bilan boshlangan qatorlarni ko'chirib, Claude'ga yuboring.
2. Bot javob bermasa: Render → **Manual Deploy → Restart**.
3. Botni kompyuterda ham, Render'da ham bir vaqtda ishga tushirmang — Telegram ikkalasini bir vaqtda qabul qilmaydi.

## Dasturchi uchun

```bash
npm install
cp .env.example .env   # qiymatlarni to'ldiring
npm start              # ishga tushirish
npm test               # tekshiruv
```

Yangi bazaga jadvallar: Supabase → SQL Editor → `supabase/schema.sql` ni ishga tushiring.
Node.js 22+ kerak.
