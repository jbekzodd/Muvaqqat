# LIVO Chess v1 ♟️ va LIVO Chess Play 1 (avvalgi nomi: MOVAQQAT)

Shaxmat ustozi va o'quvchilari uchun Telegram bot.

## Rollar va ruxsatlar

| Rol | Kim | Nima qila oladi |
|---|---|---|
| **Ega** | Siz | Hamma narsa. Xodim qo'shadi va ruxsatlarni belgilaydi |
| **Admin** | Ega tayinlaydi | Ega bergan ruxsatlar bilan |
| **Ustoz** | Ega tayinlaydi | O'z guruhlari: davomat, vazifa, xabar + berilgan ruxsatlar |
| **Xodim** | Ega tayinlaydi | Faqat berilgan ruxsatlar |

Ruxsatlar: o'quvchilar, guruhlar, bir martalik darslar, video darslar, uy vazifasi, davomat, xabarlar, Premium, statistika, xodimlar.
Xodim saytda **telefon raqami** bilan qo'shiladi → maktab botida /start bosib raqamini yuboradi → o'z menyusini ko'radi.
Saytga ham shu raqam bilan kiradi (kod botga keladi). Ega — raqamsiz ham kira oladi.

## Guruhlar, jadval va avtomatik eslatmalar

Saytdagi **Guruhlar**: nomi (masalan, 01), ustozi, kunlari (toq — Du/Chor/Ju yoki juft — Se/Pay/Sha), vaqti, davomiyligi,
onlayn havola, darsgacha nechta rapid partiya o'ynash kerakligi va o'quvchilar.

Bot o'zi yuboradi (Toshkent vaqti):
- **Ertalab 08:00** (dars erta bo'lsa — 2 soat oldin): o'quvchiga “bugun soat 18:00 da darsingiz bor”, bajarilmagan uy vazifalari va
  Lichess'da yetarli **rapid** partiya o'ynamagan bo'lsa — “darsgacha yana 2 ta rapid partiya o'ynab keling”.
- **10 daqiqa oldin** — ustozga: o'quvchilar ro'yxati, “Darsga kirish” va “Davomat” tugmalari.
- **5 daqiqa oldin** — o'quvchilarga “Kirish” tugmasi (onlayn havola bilan).
- **Dars tugagach** — davomat belgilanmagan bo'lsa, ustozga eslatma va “Vazifa berish”.

Lichess partiyalari: dars boshida o'quvchining jami rapid partiyalari soni eslab qolinadi, keyingi dars kuni farqi hisoblanadi.

## Bot orqali yozishmalar

Ustoz o'quvchiga yoki guruhga **botdan** yozadi (matn, rasm, ovozli xabar, video, fayl) — shaxsiy raqam kerak emas.
O'quvchi “↩️ Javob yozish” yoki “✉️ Ustozga yozish” orqali javob beradi. Hammasi bazada saqlanadi (saytdagi **Xabarlar**).

## Logo

`public/brand/` — `logo.png`, `logo-play.png` (yangi LIVO ot ikonkasi), `favicon-64.png`, `livo-ot.png` (tahlil animatsiyasi), `welcome.png`, `play-welcome.png` (bot rasmlari). Asl fayllar: brend papkasidagi yangi-logo.
Bot rasmini @BotFather → `/setuserpic` orqali qo'yiladi. Ot donasi: Colin M.L. Burnett, CC BY-SA 3.0 (lichess “cburnett”).

## O'quvchi ilovasi (Telegram Mini App)

Botdagi **"LIVO Chess"** menyu tugmasi yoki **"♟ LIVO Chess ilovasi"** tugmasi bilan Telegram ichida ochiladi (`/app`).

- **Masalalar** — Lichess bazasidan, har birining reytingi va mavzusi bilan. O'quvchining o'z masala reytingi yechganiga qarab o'zgaradi. Bepul tarifda kuniga 5 ta.
- **Tahlil doskasi** — Stockfish baho, eng yaxshi 2 ta variant, doskada strelka.
- **Darslar** — 2 tasi bepul, qolganlari Premium.
- Doska rangi: yashil, ko'k, jigarrang.

Hozircha reyting, tanga va limit o'quvchining telefonida saqlanadi; keyingi bosqichda serverga o'tadi.

## O'yin boti — do'st bilan o'ynash va guruh turnirlari

Alohida bot (`PLAY_BOT_TOKEN`), lekin server va baza umumiy. Mini App: `/play`.

**Do'st bilan o'ynash:** ilovada vaqtni tanlaysiz (1+0 … 15+10) → "Do'stga yuborish" → do'stingiz havolani bossa o'yin boshlanadi.
Soatni server hisoblaydi. O'yin ichida chat, durang taklifi, taslim. Har o'yindan keyin reyting (Elo) o'zgaradi.
Guruhda: `/oyin 3+2` — kim birinchi bossa, o'sha o'ynaydi.

**Turnir (guruhda):**
1. Botni guruhga qo'shing. Admin `/turnir Nomi` yozadi va tanlaydi: Shveytsariya (turlar soni) yoki Olimpiya, vaqt nazorati, har tur muddati.
2. Odamlar "✅ Qatnashaman" bosadi. Tashkilotchi "▶️ Boshlash" bosadi.
3. Bot qur'ani o'zi tuzadi va **tashkilotchiga shaxsan** yuboradi. "✅ Tasdiqlash" bosilgandan keyingina guruhga e'lon qilinadi.
4. Natijalar o'yindan avtomatik yoziladi. Muddatda o'ynamagan — texnik mag'lubiyat. Tur tugasa, keyingi qur'a yana tasdiqlashga keladi.
5. **⚖️ Hakam qarori** (faqat tashkilotchi): stol natijasini o'zgartirish yoki o'yinchini chetlatish. **Sabab yozish majburiy** — qaror sababi bilan guruhda e'lon qilinadi va jadval sahifasida "Hakam qarorlari" bo'limida turadi.
6. Jadval: `/jadval` yoki "📊 Jadval" tugmasi (brauzerda ham ochiladi).

Olimpiya tizimida durang bo'lsa, ranglar almashib qayta o'ynaladi.
Yangi bazaga jadvallar: `supabase/play.sql`.

## Video darslar va Premium

- **Video qo'shish:** videoni maktab botiga yuboring (izohning 1-qatori — dars nomi). U saytdagi **Video darslar** bo'limida qoralama bo'lib chiqadi.
  "Sozlash" orqali: bepul yoki Premium, hamma yoki faqat tanlangan o'quvchilar, tartib raqami, "E'lon qilish".
- **Himoya:** o'quvchi ilovada darsni bosganda video botdagi chatiga `protect_content` bilan keladi — Telegram uni boshqaga yuborish,
  saqlash va telefonda ekranni yozishni taqiqlaydi. 24 soatdan keyin chatdan avtomatik o'chiriladi.
- **Premium:** saytda o'quvchi qatoridagi "Premium" → kun soni. Premium'da barcha video darslar va cheksiz masalalar ochiq.
  Alohida tanlangan o'quvchiga dars Premium'siz ham ochiladi.
- **Dars jadvali:** saytdagi "Darslar jadvali" — hamma uchun yoki tanlangan o'quvchilarga; ularga darhol xabar boradi.

Masala reytingi, kunlik limit (bepul — 5 ta), tanga va seriya serverda saqlanadi. Yangi bazaga: `supabase/lessons-v2.sql`, `supabase/school-v1.sql`.

## Ustoz sayti

**https://movaqqat.onrender.com/admin** — kompyuter yoki telefondan ochiladi.

- Kirish: "📨 Telegramga kod yuborish" → bot sizga 6 xonali kod yuboradi → kodni yozasiz. Parol yo'q.
- O'quvchini **ism + telefon raqami** bilan qo'shasiz. Ro'yxatda kim botga ulangan (✅) va kim hali kutilmoqda (⏳) ko'rinadi.
- O'quvchi botda /start bosib **"📱 Raqamni yuborish"** tugmasini bossa — bot uni shu ro'yxatdan raqami bo'yicha topib ulaydi va sizga xabar keladi.
- Ro'yxatda yo'q odam raqam yuborsa — yangi o'quvchi sifatida qo'shiladi (sizga xabar keladi).
- O'quvchi telefonini almashtirsa: "Tahrirlash" → "Botdan uzish" belgilang — u yangi akkauntdan qayta ulanadi.

## Bot nima qila oladi

**Ustoz (admin) uchun** — `/start` → 👑 Admin panel:
- ➕ Dars qo'shish (oflayn yoki onlayn — Zoom/Meet havolasi bilan). O'quvchilarga darhol xabar boradi.
- ✖️ Darsni bekor qilish — o'quvchilarga xabar boradi.
- ➕ Vazifa berish — bitta o'quvchiga yoki hammaga.
- 👥 O'quvchilar ro'yxati, reyting va bajarilgan vazifalar.
- 📊 Umumiy statistika.
- Avtomatik: yangi o'quvchi ro'yxatdan o'tsa, vazifa bajarilsa, muddati o'tsa — xabar keladi.
- Avtomatik: har juma 18:00 da haftalik hisobot.

**O'quvchi uchun** — `/start` → 📱 telefon raqamini yuboradi:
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
| `PLAY_BOT_TOKEN` | O'yin boti tokeni (@BotFather) — bo'sh bo'lsa o'yin boti o'chiq |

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
