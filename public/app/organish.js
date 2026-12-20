// Avtomatik yaratilgan: node scripts/organish-gen.js (qo'lda o'zgartirmang)
// O'rganish bo'limi: mavzular, video joyi va testlar.
export const CHAPTERS = [{"id":"b1","t":"1-bosqich","sub":"Doska, donalar, hujum va himoya, shax va mat, o'yin qoidalari","topics":["t_doska","t_rux","t_fil","t_ferz","t_ot","t_shoh","t_hujum","t_piyoda","t_himoya","t_himoyasiz","t_takror1","t_shax","t_mat1","t_matga","t_rokirovka","t_almash","t_takror2","t_ikki","t_pat","t_ferzmat","t_takror3","t_piyoda2","t_notatsiya","t_moddiy"]},{"id":"b2","t":"2-bosqich","sub":"Tez orada","topics":[]},{"id":"b3","t":"3-bosqich","sub":"Tez orada","topics":[]}];
export const TOPICS = [
 {
  "id": "t_doska",
  "sec": "Boshlang'ich",
  "t": "Shaxmat doskasi va kataklar",
  "goal": "Doskani to'g'ri qo'yish va har bir katakning nomini topishni o'rganasiz.",
  "text": "<p>Shaxmat doskasida <b>64 ta katak</b> bor: 32 tasi oq, 32 tasi qora. Doska shunday qo'yiladi: o'yinchining <b>o'ng pastki burchagida oq katak</b> bo'ladi.</p><p>Pastdagi harflar (<b>a–h</b>) ustunlarni, chetdagi raqamlar (<b>1–8</b>) qatorlarni bildiradi. Katak nomi harf va raqamdan iborat: masalan, <b>e4</b> — e ustuni va 4-qator.</p><p>Bir rangdagi kataklar qiya chiziq bo'ylab tizilsa, bu <b>diagonal</b> deyiladi. Eng uzun diagonallar: a1–h8 va h1–a8.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Shaxmat doskasida nechta katak bor?",
    "opts": [
     "32",
     "64",
     "100"
    ],
    "a": 1
   },
   {
    "k": "tap",
    "q": "e4 katagini bosing.",
    "sq": "e4",
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "orient": "white"
   },
   {
    "k": "tap",
    "q": "b2 katagini bosing.",
    "sq": "b2",
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "orient": "white"
   },
   {
    "k": "tap",
    "q": "h7 katagini bosing.",
    "sq": "h7",
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "orient": "white"
   },
   {
    "k": "choice",
    "q": "Sariq belgi qaysi katakda turibdi?",
    "opts": [
     "c6",
     "c3",
     "f6",
     "b6"
    ],
    "a": 0,
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "mark": "c6",
    "orient": "white"
   },
   {
    "k": "choice",
    "q": "Sariq belgi qaysi katakda turibdi?",
    "opts": [
     "d6",
     "d3",
     "e3",
     "c3"
    ],
    "a": 1,
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "mark": "d3",
    "orient": "white"
   },
   {
    "k": "choice",
    "q": "a1–h8 diagonalida nechta katak bor?",
    "opts": [
     "6",
     "7",
     "8"
    ],
    "a": 2
   },
   {
    "k": "choice",
    "q": "Doska qoralar tomonidan ko'rsatilgan. Sariq belgi qaysi katakda?",
    "opts": [
     "b7",
     "g2",
     "b2",
     "g7"
    ],
    "a": 1,
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "mark": "g2",
    "orient": "black"
   },
   {
    "k": "choice",
    "q": "O'yinni kim boshlaydi?",
    "opts": [
     "Oqlar",
     "Qoralar",
     "Ikkalasi bir vaqtda"
    ],
    "a": 0
   },
   {
    "k": "tap",
    "q": "Doska qoralar tomonidan ko'rsatilgan. c7 katagini bosing.",
    "sq": "c7",
    "fen": "8/8/8/8/8/8/8/8 w - - 0 1",
    "orient": "black"
   }
  ],
  "ic": "board"
 },
 {
  "id": "t_rux",
  "sec": "Donalar qanday yuradi",
  "t": "Rux",
  "goal": "Rux qanday yurishi va qanday urib olishini o'rganasiz.",
  "text": "<p><b>Rux</b> to'g'ri chiziq bo'ylab yuradi: oldinga, orqaga, chapga va o'ngga, istalgancha katak. Bo'sh doskada u <b>14 ta</b> katakka yura oladi.</p><p>Yo'lida o'z donasi tursa, undan o'tolmaydi. Raqib donasi tursa, uni <b>urib olib</b>, o'rniga turadi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Rux qanday yuradi?",
    "opts": [
     "To'g'ri chiziq bo'ylab: oldinga, orqaga va yonga",
     "Faqat diagonal bo'ylab",
     "\"G\" harfi shaklida"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Rux yura oladigan barcha kataklarni belgilang.",
    "fen": "8/8/8/8/4R3/8/8/8 w - - 0 1",
    "from": "e4",
    "ans": [
     "a4",
     "b4",
     "c4",
     "d4",
     "e1",
     "e2",
     "e3",
     "e5",
     "e6",
     "e7",
     "e8",
     "f4",
     "g4",
     "h4"
    ]
   },
   {
    "k": "tapall",
    "q": "b2 dagi Rux yura oladigan barcha kataklarni belgilang (urib olish ham hisob).",
    "fen": "8/8/8/1R6/8/8/1R3r2/8 w - - 0 1",
    "from": "b2",
    "ans": [
     "a2",
     "b1",
     "b3",
     "b4",
     "c2",
     "d2",
     "e2",
     "f2"
    ]
   },
   {
    "k": "choice",
    "q": "Bo'sh doskada Rux nechta katakka yura oladi?",
    "opts": [
     "8",
     "13",
     "14",
     "27"
    ],
    "a": 2
   },
   {
    "k": "smove",
    "q": "Oq Rux bilan qora Ruxni urib oling.",
    "fen": "8/8/4r3/r7/8/8/8/4R3 w - - 0 1",
    "dests": {
     "e1": [
      "a1",
      "b1",
      "c1",
      "d1",
      "e2",
      "e3",
      "e4",
      "e5",
      "e6",
      "f1",
      "g1",
      "h1"
     ]
    },
    "ans": [
     "e1e6"
    ]
   },
   {
    "k": "smove",
    "q": "a1 dagi Rux qaysi Ruxni ura oladi? Urib oling.",
    "fen": "8/r7/8/8/R7/8/8/R2r4 w - - 0 1",
    "dests": {
     "a1": [
      "a2",
      "a3",
      "b1",
      "c1",
      "d1"
     ]
    },
    "ans": [
     "a1d1"
    ]
   },
   {
    "k": "collect",
    "q": "Rux bilan hamma yulduzlarni yig'ing.",
    "p": "r",
    "from": "a1",
    "stars": [
     "a6",
     "f6",
     "f2",
     "h2"
    ]
   },
   {
    "k": "smove",
    "q": "Qoralar yuradi. c8 dagi qora Rux bilan oq Ruxni urib oling.",
    "fen": "2r2r1R/8/8/8/8/2R5/8/8 b - - 0 1",
    "dests": {
     "c8": [
      "a8",
      "b8",
      "c3",
      "c4",
      "c5",
      "c6",
      "c7",
      "d8",
      "e8"
     ]
    },
    "ans": [
     "c8c3"
    ]
   }
  ],
  "ic": "rook white"
 },
 {
  "id": "t_fil",
  "sec": "Donalar qanday yuradi",
  "t": "Fil",
  "goal": "Fil qanday yurishi va urib olishini o'rganasiz.",
  "text": "<p><b>Fil</b> faqat <b>diagonal</b> bo'ylab yuradi: oldinga va orqaga, istalgancha katak.</p><p>Oq katakdagi Fil doim oq kataklarda, qora katakdagi Fil doim qora kataklarda qoladi. Markazda turgan Fil <b>13 ta</b> katakka yura oladi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Fil qanday yuradi?",
    "opts": [
     "Faqat diagonal bo'ylab",
     "To'g'ri chiziq bo'ylab",
     "1 katakdan istalgan tomonga"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Fil yura oladigan barcha kataklarni belgilang.",
    "fen": "8/8/8/3B4/8/8/8/8 w - - 0 1",
    "from": "d5",
    "ans": [
     "a2",
     "a8",
     "b3",
     "b7",
     "c4",
     "c6",
     "e4",
     "e6",
     "f3",
     "f7",
     "g2",
     "g8",
     "h1"
    ]
   },
   {
    "k": "choice",
    "q": "Oq katakdagi Fil qora katakka o'ta oladimi?",
    "opts": [
     "Ha",
     "Yo'q, u doim o'z rangidagi katakda qoladi"
    ],
    "a": 1
   },
   {
    "k": "tapall",
    "q": "Fil yura oladigan barcha kataklarni belgilang (urib olish ham hisob).",
    "fen": "8/8/7r/8/8/8/1R6/2B5 w - - 0 1",
    "from": "c1",
    "ans": [
     "d2",
     "e3",
     "f4",
     "g5",
     "h6"
    ]
   },
   {
    "k": "smove",
    "q": "Oq Fil bilan qora donani urib oling.",
    "fen": "8/8/5r2/1r6/8/8/1B6/8 w - - 0 1",
    "dests": {
     "b2": [
      "a1",
      "a3",
      "c1",
      "c3",
      "d4",
      "e5",
      "f6"
     ]
    },
    "ans": [
     "b2f6"
    ]
   },
   {
    "k": "smove",
    "q": "Qoralar yuradi. Qora Fil bilan oq donani urib oling.",
    "fen": "8/4b3/8/8/7R/R7/8/8 b - - 0 1",
    "dests": {
     "e7": [
      "a3",
      "b4",
      "c5",
      "d6",
      "d8",
      "f6",
      "f8",
      "g5",
      "h4"
     ]
    },
    "ans": [
     "e7a3",
     "e7h4"
    ]
   },
   {
    "k": "collect",
    "q": "Fil bilan hamma yulduzlarni yig'ing.",
    "p": "b",
    "from": "c1",
    "stars": [
     "e3",
     "g5",
     "e7",
     "b4"
    ]
   },
   {
    "k": "choice",
    "q": "Bo'sh doskada d4 katagidagi Fil nechta katakka yura oladi?",
    "opts": [
     "7",
     "13",
     "14"
    ],
    "a": 1
   }
  ],
  "ic": "bishop white"
 },
 {
  "id": "t_ferz",
  "sec": "Donalar qanday yuradi",
  "t": "Ferz",
  "goal": "Eng kuchli dona — Ferz qanday yurishini o'rganasiz.",
  "text": "<p><b>Ferz</b> Rux va Filning yurishini birlashtiradi: to'g'ri chiziq va diagonal bo'ylab, istalgancha katak.</p><p>Markazda turgan Ferz <b>27 ta</b> katakka yura oladi. Shuning uchun u eng kuchli dona.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Ferz qanday yuradi?",
    "opts": [
     "Rux va Fil kabi: to'g'ri chiziq va diagonal bo'ylab",
     "Faqat 1 katak",
     "\"G\" harfi shaklida"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Ferz yura oladigan barcha kataklarni belgilang.",
    "fen": "8/8/8/4Q3/8/8/8/8 w - - 0 1",
    "from": "e5",
    "ans": [
     "a1",
     "a5",
     "b2",
     "b5",
     "b8",
     "c3",
     "c5",
     "c7",
     "d4",
     "d5",
     "d6",
     "e1",
     "e2",
     "e3",
     "e4",
     "e6",
     "e7",
     "e8",
     "f4",
     "f5",
     "f6",
     "g3",
     "g5",
     "g7",
     "h2",
     "h5",
     "h8"
    ]
   },
   {
    "k": "choice",
    "q": "Eng kuchli dona qaysi?",
    "opts": [
     "Ferz",
     "Rux",
     "Fil"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Ferz yura oladigan barcha kataklarni belgilang (urib olish ham hisob).",
    "fen": "8/8/8/8/r5b1/3R4/8/3Q4 w - - 0 1",
    "from": "d1",
    "ans": [
     "a1",
     "a4",
     "b1",
     "b3",
     "c1",
     "c2",
     "d2",
     "e1",
     "e2",
     "f1",
     "f3",
     "g1",
     "g4",
     "h1"
    ]
   },
   {
    "k": "smove",
    "q": "Oq Ferz bilan qora Ferzni urib oling.",
    "fen": "8/3q4/8/8/Q7/8/8/8 w - - 0 1",
    "dests": {
     "a4": [
      "a1",
      "a2",
      "a3",
      "a5",
      "a6",
      "a7",
      "a8",
      "b3",
      "b4",
      "b5",
      "c2",
      "c4",
      "c6",
      "d1",
      "d4",
      "d7",
      "e4",
      "f4",
      "g4",
      "h4"
     ]
    },
    "ans": [
     "a4d7"
    ]
   },
   {
    "k": "smove",
    "q": "Ferz bilan himoyasiz donani urib oling (d6 dagi Ruxni d8 dagi Rux himoya qilyapti).",
    "fen": "3r4/8/3r4/7b/8/8/8/3Q4 w - - 0 1",
    "dests": {
     "d1": [
      "a1",
      "a4",
      "b1",
      "b3",
      "c1",
      "c2",
      "d2",
      "d3",
      "d4",
      "d5",
      "d6",
      "e1",
      "e2",
      "f1",
      "f3",
      "g1",
      "g4",
      "h1",
      "h5"
     ]
    },
    "ans": [
     "d1h5"
    ]
   },
   {
    "k": "collect",
    "q": "Ferz bilan hamma yulduzlarni yig'ing.",
    "p": "q",
    "from": "d1",
    "stars": [
     "d5",
     "h5",
     "e8",
     "a4"
    ]
   },
   {
    "k": "smove",
    "q": "Qoralar yuradi. Qora Ferz bilan himoyasiz donani urib oling.",
    "fen": "8/8/2q5/8/8/8/2B5/6RR b - - 0 1",
    "dests": {
     "c6": [
      "a4",
      "a6",
      "a8",
      "b5",
      "b6",
      "b7",
      "c2",
      "c3",
      "c4",
      "c5",
      "c7",
      "c8",
      "d5",
      "d6",
      "d7",
      "e4",
      "e6",
      "e8",
      "f3",
      "f6",
      "g2",
      "g6",
      "h1",
      "h6"
     ]
    },
    "ans": [
     "c6c2"
    ]
   }
  ],
  "ic": "queen white"
 },
 {
  "id": "t_ot",
  "sec": "Donalar qanday yuradi",
  "t": "Ot",
  "goal": "Ot qanday sakrashini va urib olishini o'rganasiz.",
  "text": "<p><b>Ot</b> \"G\" harfi shaklida yuradi: 2 katak to'g'ri va 1 katak yonga. Har yurishda u katak rangini almashtiradi.</p><p>Ot boshqa donalar ustidan <b>sakray oladi</b>. Markazda u 8 ta katakka, burchakda esa faqat 2 ta katakka yura oladi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Ot qanday yuradi?",
    "opts": [
     "\"G\" harfi shaklida: 2 katak to'g'ri va 1 katak yonga",
     "Diagonal bo'ylab",
     "To'g'ri chiziq bo'ylab istalgancha"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Ot yura oladigan barcha kataklarni belgilang.",
    "fen": "8/8/8/8/3N4/8/8/8 w - - 0 1",
    "from": "d4",
    "ans": [
     "b3",
     "b5",
     "c2",
     "c6",
     "e2",
     "e6",
     "f3",
     "f5"
    ]
   },
   {
    "k": "choice",
    "q": "Ot boshqa donalar ustidan sakray oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Ot yura oladigan barcha kataklarni belgilang (urib olish ham hisob).",
    "fen": "8/8/8/8/8/2r5/3B4/1N6 w - - 0 1",
    "from": "b1",
    "ans": [
     "a3",
     "c3"
    ]
   },
   {
    "k": "tapall",
    "q": "Burchakdagi Ot qaysi kataklarga yura oladi? Hammasini belgilang.",
    "fen": "7N/8/8/8/8/8/8/8 w - - 0 1",
    "from": "h8",
    "ans": [
     "f7",
     "g6"
    ]
   },
   {
    "k": "smove",
    "q": "Ot bilan himoyasiz donani urib oling.",
    "fen": "8/8/4rr2/1b6/3N4/8/8/8 w - - 0 1",
    "dests": {
     "d4": [
      "b3",
      "b5",
      "c2",
      "c6",
      "e2",
      "e6",
      "f3",
      "f5"
     ]
    },
    "ans": [
     "d4b5"
    ]
   },
   {
    "k": "collect",
    "q": "Ot bilan hamma yulduzlarni yig'ing.",
    "p": "n",
    "from": "b1",
    "stars": [
     "c3",
     "d5",
     "f4",
     "h5"
    ]
   },
   {
    "k": "smove",
    "q": "Qoralar yuradi. Ot bilan eng kuchli oq donani urib oling.",
    "fen": "8/8/8/3n4/5R2/2Q5/8/8 b - - 0 1",
    "dests": {
     "d5": [
      "b4",
      "b6",
      "c3",
      "c7",
      "e3",
      "e7",
      "f4",
      "f6"
     ]
    },
    "ans": [
     "d5c3"
    ]
   }
  ],
  "ic": "knight white"
 },
 {
  "id": "t_shoh",
  "sec": "Donalar qanday yuradi",
  "t": "Shoh",
  "goal": "Eng muhim dona — Shoh qanday yurishini o'rganasiz.",
  "text": "<p><b>Shoh</b> istalgan tomonga yuradi, lekin har safar faqat <b>1 katak</b>.</p><p>Shoh raqib donasi hujum qilib turgan katakka <b>yura olmaydi</b>. Shohni yo'qotib bo'lmaydi: uni himoya qilish butun o'yinning maqsadi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Shoh qanday yuradi?",
    "opts": [
     "Istalgan tomonga, lekin faqat 1 katak",
     "Istalgancha katak",
     "Faqat oldinga"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Oq Shoh yura oladigan barcha kataklarni belgilang.",
    "fen": "7k/8/8/8/8/2K5/8/8 w - - 0 1",
    "from": "c3",
    "ans": [
     "b2",
     "b3",
     "b4",
     "c2",
     "c4",
     "d2",
     "d3",
     "d4"
    ]
   },
   {
    "k": "choice",
    "q": "Shoh hujum ostidagi katakka yura oladimi?",
    "opts": [
     "Yo'q, bu qoidaga zid",
     "Ha, yura oladi"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Qora Rux hujum qilayotgan kataklarga Shoh yura olmaydi. Oq Shoh yura oladigan kataklarni belgilang.",
    "fen": "4k3/8/8/8/8/8/r7/4K3 w - - 0 1",
    "from": "e1",
    "ans": [
     "d1",
     "f1"
    ]
   },
   {
    "k": "tapall",
    "q": "Qora Fil qaysi kataklarni egallab turibdi? Oq Shoh yura oladigan kataklarni belgilang.",
    "fen": "b6k/8/8/8/3K4/8/8/8 w - - 0 1",
    "from": "d4",
    "ans": [
     "c3",
     "c4",
     "c5",
     "d3",
     "e3",
     "e5"
    ]
   },
   {
    "k": "move",
    "q": "Oq Shoh bilan qora Otni urib oling.",
    "fen": "r6k/8/8/4n3/4K3/8/8/8 w - - 0 1",
    "ans": [
     "Kxe5"
    ]
   },
   {
    "k": "move",
    "q": "Shoh faqat himoyasiz donani ura oladi. Urib oling.",
    "fen": "5r1k/8/8/3n1n2/4K3/8/8/8 w - - 0 1",
    "ans": [
     "Kxd5"
    ]
   },
   {
    "k": "collect",
    "q": "Shoh bilan hamma yulduzlarni yig'ing.",
    "p": "k",
    "from": "e1",
    "stars": [
     "e3",
     "f4",
     "g4",
     "h5"
    ]
   }
  ],
  "ic": "king white"
 },
 {
  "id": "t_hujum",
  "sec": "Hujum va himoya",
  "t": "Hujum va urib olish",
  "goal": "Raqib donasiga hujum qilish va uni urib olishni o'rganasiz.",
  "text": "<p>Dona keyingi yurishda raqib donasini urib ola olsa, u shu donaga <b>hujum qilyapti</b> deyiladi.</p><p>Yaxshi hujum: donangizni raqib ura olmaydigan katakka qo'yib, raqib donasiga tahdid qilish. Yo'lda boshqa dona tursa, hujum to'siladi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Oq Rux qaysi donaga hujum qilyapti?",
    "opts": [
     "d7 dagi Otga",
     "g7 dagi Filga",
     "Hech qaysiga"
    ],
    "a": 0,
    "fen": "7k/3n2b1/8/8/3R4/8/8/7K w - - 0 1"
   },
   {
    "k": "move",
    "q": "Rux bilan qora Otga hujum qiling. Rux xavfsiz katakda tursin.",
    "fen": "7k/8/8/4n3/8/8/8/R6K w - - 0 1",
    "ans": [
     "Ra5",
     "Re1"
    ]
   },
   {
    "k": "choice",
    "q": "Oq Rux b4 dagi Filni urib ola oladimi?",
    "opts": [
     "Yo'q, yo'lini o'z Oti to'sib turibdi",
     "Ha"
    ],
    "a": 0,
    "fen": "7k/8/8/8/1b6/8/1N6/1R5K w - - 0 1"
   },
   {
    "k": "move",
    "q": "Fil bilan qora Ruxga hujum qiling. Fil xavfsiz katakda tursin.",
    "fen": "6k1/1r6/8/8/8/8/8/5BK1 w - - 0 1",
    "ans": [
     "Ba6",
     "Bg2"
    ]
   },
   {
    "k": "move",
    "q": "Oq Rux bilan himoyasiz donani urib oling.",
    "fen": "6k1/2n5/7b/8/8/8/8/2R3K1 w - - 0 1",
    "ans": [
     "Rxc7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ot bilan oq Ferzga hujum qiling. Ot xavfsiz katakda tursin.",
    "fen": "4n1k1/8/8/8/4Q3/8/8/6K1 b - - 0 1",
    "ans": [
     "Nf6",
     "Nd6"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan himoyasiz donani urib oling.",
    "fen": "7k/1r6/5n2/8/8/1Q6/8/6K1 w - - 0 1",
    "ans": [
     "Qxb7"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan qora Filga hujum qiling. Ferz xavfsiz katakda tursin.",
    "fen": "7k/r1r5/1b6/8/8/8/8/3Q3K w - - 0 1",
    "ans": [
     "Qb3",
     "Qd6",
     "Qb1"
    ]
   }
  ],
  "ic": "knight black"
 },
 {
  "id": "t_piyoda",
  "sec": "Hujum va himoya",
  "t": "Piyoda",
  "goal": "Piyoda qanday yurishi va urib olishini o'rganasiz.",
  "text": "<p><b>Piyoda</b> faqat <b>oldinga</b> yuradi, odatda 1 katak. Boshlang'ich joyidan birinchi yurishda 2 katak ham yura oladi. Orqaga yurmaydi.</p><p>Piyoda boshqa donalardan farqli: to'g'riga yuradi, lekin <b>oldinga diagonal bo'ylab 1 katak</b> urib oladi. Oldida dona tursa, to'xtab qoladi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Piyoda qanday yuradi?",
    "opts": [
     "Faqat oldinga, odatda 1 katak",
     "Istalgan tomonga 1 katak",
     "Orqaga ham yura oladi"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Piyoda yura oladigan barcha kataklarni belgilang.",
    "fen": "8/8/8/8/8/8/4P3/8 w - - 0 1",
    "from": "e2",
    "ans": [
     "e3",
     "e4"
    ]
   },
   {
    "k": "choice",
    "q": "Piyoda qanday urib oladi?",
    "opts": [
     "Oldinga diagonal bo'ylab 1 katak",
     "To'g'riga oldinga",
     "Orqaga"
    ],
    "a": 0
   },
   {
    "k": "tapall",
    "q": "Oldi to'silgan Piyoda qayerga yura oladi? Hammasini belgilang.",
    "fen": "8/8/8/2npb3/3P4/8/8/8 w - - 0 1",
    "from": "d4",
    "ans": [
     "c5",
     "e5"
    ]
   },
   {
    "k": "tapall",
    "q": "Piyoda yura oladigan kataklarni belgilang.",
    "fen": "8/8/8/8/4n3/8/4P3/8 w - - 0 1",
    "from": "e2",
    "ans": [
     "e3"
    ]
   },
   {
    "k": "move",
    "q": "Piyoda bilan qaysi donani urish foydaliroq? Urib oling.",
    "fen": "6k1/8/3p4/2n1r3/3P4/8/8/6K1 w - - 0 1",
    "ans": [
     "dxe5"
    ]
   },
   {
    "k": "move",
    "q": "Piyoda bilan bir yo'la ikkita donaga hujum qiling.",
    "fen": "6k1/8/3n1b2/8/3PP3/8/8/6K1 w - - 0 1",
    "ans": [
     "e5"
    ]
   },
   {
    "k": "collect",
    "q": "Piyoda bilan yulduzlarni yig'ing.",
    "p": "p",
    "from": "a2",
    "stars": [
     "a3",
     "a5",
     "a7"
    ]
   }
  ],
  "ic": "pawn white"
 },
 {
  "id": "t_himoya",
  "sec": "Hujum va himoya",
  "t": "Himoya: qochish va himoyalash",
  "goal": "Hujum ostidagi donani qutqarishning uch yo'lini o'rganasiz.",
  "text": "<p>Donangizga hujum qilinsa, uni qutqarish mumkin:</p><p>1. <b>Qochish</b> — donani xavfsiz katakka olib o'tish.<br>2. <b>Himoya qilish</b> — boshqa dona bilan uni himoyalash.<br>3. <b>Hujumchini urish</b> — hujum qilayotgan donani urib olish.</p><p>Himoya hujumchi qimmatroq bo'lganda yaxshi ishlaydi: Rux Otni urib, o'zi urilsa, raqib yutqazadi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Donangizga hujum qilinsa, nima qilish mumkin?",
    "opts": [
     "Qochish, himoya qilish yoki hujumchini urish",
     "Hech narsa qilib bo'lmaydi"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Qora Rux oq Otga hujum qilyapti. Otni xavfsiz katakka olib qoching.",
    "fen": "3r2k1/8/2p1p3/8/3N4/8/8/6K1 w - - 0 1",
    "ans": [
     "Nxc6",
     "Nxe6",
     "Nf3",
     "Ne2",
     "Nc2",
     "Nb3"
    ]
   },
   {
    "k": "move",
    "q": "Otni joyidan qimirlatmay, uni himoya qiling.",
    "fen": "4r1k1/8/8/8/4N3/8/3P1P2/6K1 w - - 0 1",
    "ans": [
     "d3",
     "f3"
    ]
   },
   {
    "k": "move",
    "q": "Hujum qilayotgan donani urib oling.",
    "fen": "6k1/8/8/8/8/3n4/2P5/2R3K1 w - - 0 1",
    "ans": [
     "cxd3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ruxni xavfsiz katakka olib qoching.",
    "fen": "6k1/3r4/8/1B6/8/8/4P3/6K1 b - - 0 1",
    "ans": [
     "Rd8",
     "Re7",
     "Rf7",
     "Rg7+",
     "Rh7",
     "Rd6",
     "Rd5",
     "Rd4",
     "Rd2",
     "Rd1+",
     "Rc7",
     "Rb7",
     "Ra7"
    ]
   },
   {
    "k": "choice",
    "q": "Oq Otga qora Rux hujum qilyapti, Otni oq Piyoda himoya qilib turibdi. Rux Otni ursa foydalimi?",
    "opts": [
     "Yo'q: Ot uchun qimmatroq Ruxni beradi",
     "Ha"
    ],
    "a": 0,
    "fen": "4r1k1/8/8/8/4N3/5P2/8/6K1 w - - 0 1"
   },
   {
    "k": "move",
    "q": "Filni joyidan qimirlatmay, uni himoya qiling.",
    "fen": "2q3k1/5p2/8/8/2B5/8/8/R5K1 w - - 0 1",
    "ans": [
     "Ra4",
     "Rc1"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Hujum qilayotgan oq donani urib oling.",
    "fen": "6k1/3r4/1p6/2N5/8/8/8/6K1 b - - 0 1",
    "ans": [
     "bxc5"
    ]
   }
  ],
  "ic": "rook black"
 },
 {
  "id": "t_himoyasiz",
  "sec": "Hujum va himoya",
  "t": "Himoyasiz donani urib olish",
  "goal": "Qaysi dona himoyasiz ekanini ko'rish va uni bepul olishni o'rganasiz.",
  "text": "<p>Dona hech kim tomonidan himoya qilinmasa, u <b>himoyasiz</b>. Uni urib olsangiz, raqib javob qaytara olmaydi: dona bepul sizniki bo'ladi.</p><p>Urishdan oldin har doim tekshiring: bu donani raqib donasi himoya qilyaptimi?</p>",
  "test": [
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/4p3/3n4/8/8/8/8/b2R2K1 w - - 0 1",
    "ans": [
     "Rxa1"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6kn/r7/8/8/3Q4/8/8/6K1 w - - 0 1",
    "ans": [
     "Qxa7"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/8/8/1r1p4/4b3/2N5/8/6K1 w - - 0 1",
    "ans": [
     "Nxb5"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/5pp1/r7/8/2B5/8/8/6K1 w - - 0 1",
    "ans": [
     "Bxa6"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Himoyasiz donani urib oling.",
    "fen": "R2r2k1/8/8/8/3N4/4P3/8/6K1 b - - 0 1",
    "ans": [
     "Rxa8"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Himoyasiz donani urib oling.",
    "fen": "6k1/1b6/R7/8/4N3/3P4/8/6K1 b - - 0 1",
    "ans": [
     "Bxa6"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/5p2/4r3/8/7n/8/6N1/4R1K1 w - - 0 1",
    "ans": [
     "Nxh4"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "1n5k/8/b7/7n/8/8/4Q3/6K1 w - - 0 1",
    "ans": [
     "Qxh5+"
    ]
   }
  ],
  "ic": "bishop black"
 },
 {
  "id": "t_takror1",
  "sec": "Takrorlash",
  "t": "Takrorlash va aralash test (1)",
  "goal": "O'tilgan mavzularni bitta testda mustahkamlaysiz.",
  "text": "<p>Donalar yurishi, hujum va himoya bo'yicha aralash savollar.</p>",
  "test": null,
  "ic": "star"
 },
 {
  "id": "t_shax",
  "sec": "Shax va mat",
  "t": "Shax va shaxdan qutulish",
  "goal": "Shax berish va shaxdan qutulishning uch yo'lini o'rganasiz.",
  "text": "<p><b>Shax</b> — Shohga hujum qilish. Shaxda turgan Shoh darhol qutqarilishi kerak, boshqa yurish qilib bo'lmaydi.</p><p>Shaxdan qutulishning 3 yo'li bor:<br>1. Shohni xavfsiz katakka <b>qochirish</b>.<br>2. Shax berayotgan donani <b>urib olish</b>.<br>3. O'rtaga dona qo'yib, yo'lni <b>to'sish</b>.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Shax nima?",
    "opts": [
     "Shohga hujum qilish",
     "Ferzni urib olish",
     "Donani himoya qilish"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Shaxdan qutulishning nechta yo'li bor?",
    "opts": [
     "3 ta: qochish, urib olish, to'sish",
     "1 ta: faqat qochish"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Oq Shohga shax! Uni qutqaring.",
    "fen": "4k3/8/8/8/8/8/3q4/4K3 w - - 0 1",
    "ans": [
     "Kxd2",
     "Kf1"
    ]
   },
   {
    "k": "move",
    "q": "Oq Shohga shax! Uni qutqaring.",
    "fen": "4k3/8/8/8/8/8/8/r3K3 w - - 0 1",
    "ans": [
     "Kd2",
     "Ke2",
     "Kf2"
    ]
   },
   {
    "k": "move",
    "q": "Oq Shohga shax! Uni qutqaring.",
    "fen": "4k3/8/8/8/1b6/8/8/4K2R w - - 0 1",
    "ans": [
     "Ke2",
     "Kf2",
     "Kf1",
     "Kd1"
    ]
   },
   {
    "k": "move",
    "q": "Qora Shohga shax bering.",
    "fen": "4k3/3ppp2/8/8/8/8/8/R5K1 w - - 0 1",
    "ans": [
     "Ra8#"
    ]
   },
   {
    "k": "move",
    "q": "Shax berayotgan donani urib oling.",
    "fen": "7k/6pp/8/8/4q3/8/8/4R1K1 w - - 0 1",
    "ans": [
     "Rxe4"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Qora Shohga shax! Yo'lni to'sib qutqaring.",
    "fen": "Rnb1k3/3ppp2/8/8/8/8/8/6K1 b - - 0 1",
    "ans": [
     "Nc6",
     "Na6",
     "Bb7",
     "Ba6",
     "Kf8",
     "Kd8",
     "d6",
     "d5",
     "e6",
     "e5",
     "f6",
     "f5"
    ]
   }
  ],
  "ic": "king black"
 },
 {
  "id": "t_mat1",
  "sec": "Shax va mat",
  "t": "Bir yurishda mat",
  "goal": "Bir yurishda mat qo'yishni o'rganasiz.",
  "text": "<p><b>Mat</b> — Shohga shax berilgan va undan qutulishning hech qanday yo'li yo'q. Mat qo'ygan tomon g'alaba qiladi.</p><p>Mat qidirganda tekshiring: Shoh qochadigan katak bormi, shax beruvchini urib bo'ladimi, yo'lni to'sib bo'ladimi?</p>",
  "test": [
   {
    "k": "choice",
    "q": "Mat nima?",
    "opts": [
     "Shohga shax va undan qutulish yo'q",
     "Shohga oddiy shax",
     "Ferzni yutish"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
    "ans": [
     "Ra8#"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "6k1/8/6K1/8/8/8/8/R7 w - - 0 1",
    "ans": [
     "Ra8#"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "7k/8/6K1/8/8/8/8/1Q6 w - - 0 1",
    "ans": [
     "Qb8#"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "k7/8/1K6/8/8/8/7Q/8 w - - 0 1",
    "ans": [
     "Qh8#"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "6k1/1r3ppp/8/8/8/8/8/3Q2K1 w - - 0 1",
    "ans": [
     "Qd8#"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "7k/5K2/8/8/8/8/8/1R6 w - - 0 1",
    "ans": [
     "Rh1#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1",
    "ans": [
     "Re1#"
    ]
   }
  ],
  "ic": "king black"
 },
 {
  "id": "t_matga",
  "sec": "Shax va mat",
  "t": "Matga tayyorgarlik",
  "goal": "Matga olib boradigan yurishni topishni o'rganasiz.",
  "text": "<p>Ba'zan mat darhol chiqmaydi: avval tayyorlovchi yurish kerak.</p>",
  "test": null,
  "ic": "queen black"
 },
 {
  "id": "t_rokirovka",
  "sec": "O'yin qoidalari",
  "t": "Rokirovka",
  "goal": "Rokirovka qoidalarini o'rganasiz.",
  "text": "<p>Rokirovka — Shoh va Ruxning bir vaqtdagi yurishi. Shoh yon tomonga 2 katak suriladi, Rux uning ustidan o'tib yoniga turadi.</p>",
  "test": null,
  "ic": "rook white"
 },
 {
  "id": "t_almash",
  "sec": "Moddiy ustunlik",
  "t": "Almashtirish va foydali almashtirish",
  "goal": "Qaysi almashtirish foydali ekanini hisoblashni o'rganasiz.",
  "text": "<p>Donalarning qiymati: Piyoda 1, Ot 3, Fil 3, Rux 5, Ferz 9 ochko. Arzon dona bilan qimmat donani urish foydali.</p>",
  "test": null,
  "ic": "knight white"
 },
 {
  "id": "t_takror2",
  "sec": "Takrorlash",
  "t": "Takrorlash va aralash test (2)",
  "goal": "Mat, shax va almashtirishni mustahkamlaysiz.",
  "text": "<p>Aralash savollar.</p>",
  "test": null,
  "ic": "star"
 },
 {
  "id": "t_ikki",
  "sec": "Taktika",
  "t": "Ikki tomonlama hujum",
  "goal": "Bir yurishda ikki donaga hujum qilishni o'rganasiz.",
  "text": "<p>Bitta dona bir vaqtda ikkita raqib donasiga hujum qilsa, raqib ikkalasini qutqara olmaydi.</p>",
  "test": null,
  "ic": "rook black"
 },
 {
  "id": "t_pat",
  "sec": "O'yin qoidalari",
  "t": "Durang va pat",
  "goal": "Durang qanday holatlarda bo'lishini o'rganasiz.",
  "text": "<p>Pat — navbat kelgan tomonning Shohi shaxda emas, lekin qonuniy yurish yo'q. Bu durang.</p>",
  "test": null,
  "ic": "king white"
 },
 {
  "id": "t_ferzmat",
  "sec": "Shax va mat",
  "t": "Ferz bilan mat",
  "goal": "Ferz bilan mat qo'yish usullarini o'rganasiz.",
  "text": "<p>Ferz Shoh yordamida tez mat qo'ya oladi.</p>",
  "test": null,
  "ic": "queen white"
 },
 {
  "id": "t_takror3",
  "sec": "Takrorlash",
  "t": "Takrorlash va aralash test (3)",
  "goal": "Butun bosqichni yakuniy testda tekshirasiz.",
  "text": "<p>Yakuniy aralash test.</p>",
  "test": null,
  "ic": "star"
 },
 {
  "id": "t_piyoda2",
  "sec": "O'yin qoidalari",
  "t": "O'tib olish va Piyodaning aylanishi",
  "goal": "Piyodaning maxsus yurishlarini o'rganasiz.",
  "text": "<p>Oxirgi qatorga yetgan Piyoda Ferz, Rux, Fil yoki Otga aylanadi. Yonidan 2 katak o'tib ketgan Piyodani o'tib olish mumkin.</p>",
  "test": null,
  "ic": "pawn black"
 },
 {
  "id": "t_notatsiya",
  "sec": "O'yin qoidalari",
  "t": "Notatsiya: yurishlarni yozish",
  "goal": "O'yiningizni yozib borishni o'rganasiz.",
  "text": "<p>Har bir yurish dona harfi va katak nomi bilan yoziladi: masalan, Of3 yoki e4.</p>",
  "test": null,
  "ic": "pen"
 },
 {
  "id": "t_moddiy",
  "sec": "Moddiy ustunlik",
  "t": "Moddiy ustunlikka erishish",
  "goal": "Raqibdan ko'proq dona yutishni o'rganasiz.",
  "text": "<p>Moddiy ustunlik — raqibingizdan ko'proq ochkoli donaga ega bo'lish.</p>",
  "test": null,
  "ic": "queen black"
 }
];
