/* Debyutlar bazasi: nomlar /board/openings.json (Lichess ochiq ro'yxati, CC0), davomlar debyut.json (shu ro'yxatdan hisoblangan). */
import { epdOf } from '/board/tree.js';

// Asosiy debyutlarning o'zbekcha nomi. Ro'yxatda yo'g'i inglizcha qoladi.
const UZ = {
  'Sicilian Defense': 'Sitsiliya himoyasi', 'Ruy Lopez': 'Ispan partiyasi', 'French Defense': 'Fransuz himoyasi', 'Italian Game': 'Italyan partiyasi',
  "Queen's Gambit Declined": 'Rad etilgan farzin gambiti', "Queen's Gambit Accepted": 'Qabul qilingan farzin gambiti', "Queen's Gambit": 'Farzin gambiti',
  'English Opening': 'Ingliz debyuti', "King's Gambit Accepted": 'Qabul qilingan shoh gambiti', "King's Gambit Declined": 'Rad etilgan shoh gambiti', "King's Gambit": 'Shoh gambiti',
  "King's Indian Defense": 'Shoh-hind himoyasi', 'Caro-Kann Defense': 'Karo-Kann himoyasi', 'Nimzo-Indian Defense': 'Nimsovich himoyasi',
  "Queen's Indian Defense": 'Farzin-hind himoyasi', 'Semi-Slav Defense': 'Yarim slavyan himoyasi', 'Slav Defense': 'Slavyan himoyasi', 'Dutch Defense': 'Golland himoyasi',
  'Benoni Defense': 'Benoni himoyasi', 'Grünfeld Defense': 'Gryunfeld himoyasi', 'Neo-Grünfeld Defense': 'Neo-Gryunfeld himoyasi', 'Alekhine Defense': 'Alyoxin himoyasi',
  'Indian Defense': 'Hind himoyasi', 'Old Indian Defense': 'Qadimiy hind himoyasi', 'Bogo-Indian Defense': 'Bogolyubov himoyasi', 'Scotch Game': 'Shotland partiyasi',
  "Petrov's Defense": 'Petrov himoyasi (rus partiyasi)', 'Four Knights Game': "To'rt ot debyuti", 'Three Knights Opening': 'Uch ot debyuti', 'Scandinavian Defense': 'Skandinaviya himoyasi',
  'Philidor Defense': 'Filidor himoyasi', 'Réti Opening': 'Reti debyuti', 'Zukertort Opening': 'Sukertort debyuti', 'Nimzowitsch Defense': 'Nimsovich himoyasi (1...Nc6)',
  "Bishop's Opening": 'Fil debyuti', 'Vienna Game': 'Vena partiyasi', 'Vienna Gambit': 'Vena gambiti', 'Modern Defense': 'Zamonaviy himoya', "King's Pawn Game": 'Shoh piyodasi debyuti',
  "Queen's Pawn Game": 'Farzin piyodasi debyuti', 'Catalan Opening': 'Katalon debyuti', 'Bird Opening': 'Bird debyuti', 'Pirc Defense': 'Pirts himoyasi', 'Polish Opening': 'Polsha debyuti',
  "King's Indian Attack": 'Shoh-hind hujumi', 'Tarrasch Defense': 'Tarrash himoyasi', 'Center Game': 'Markaziy debyut', 'Danish Gambit': 'Daniya gambiti', 'Danish Gambit Accepted': 'Qabul qilingan Daniya gambiti',
  'London System': 'London sistemasi', 'Colle System': 'Kolle sistemasi', 'Torre Attack': 'Torre hujumi', 'Trompowsky Attack': 'Trompovskiy hujumi', 'Hungarian Opening': 'Vengr debyuti',
  'Nimzo-Larsen Attack': 'Larsen debyuti', 'Latvian Gambit': 'Latviya gambiti', 'Ponziani Opening': 'Ponsiani debyuti', 'Benko Gambit': 'Volga gambiti', 'Owen Defense': 'Ouen himoyasi',
  'Van Geet Opening': 'Van Geyt debyuti', 'Grob Opening': 'Grob debyuti', 'Englund Gambit': 'Englund gambiti', "King's Knight Opening": 'Shoh oti debyuti'
};

let names = null; let moves = null; let loading = null;
export const loadOpenings = () => (loading = loading || Promise.all(['/board/openings.json', '/class/debyut.json'].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); })))
  .then(([a, b]) => { names = a; moves = b; }).catch((e) => { loading = null; throw e; }));

const split = (raw) => {
  const code = raw.slice(0, 3); const full = raw.slice(4); const [fam, rest = ''] = full.split(/: (.*)/);
  return { code, full, uz: UZ[fam] || fam, rest };
};
// nodes: boshidan joriy yurishgacha. Oxirgi nomli pozitsiyaning nomi olinadi
export const openingOf = (fens) => {
  if (!names) return null;
  for (let i = fens.length - 1; i >= 0; i--) { const o = names[epdOf(fens[i])]; if (o) return { ...split(o), exact: i === fens.length - 1 }; }
  return null;
};
// Shu holatdan nomli davomlar: [{ san, count, name }]
export const nextOpenings = (fen, after) => {
  if (!moves) return [];
  const row = moves[epdOf(fen)];
  if (!row) return [];
  return row.split(' ').map((x) => { const [san, n] = x.split(':'); const f = after(san); const o = f && names[epdOf(f)]; return { san, count: Number(n), name: o ? split(o) : null }; });
};
