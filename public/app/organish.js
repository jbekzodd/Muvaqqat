// Avtomatik yaratilgan: node scripts/organish-gen.js (qo'lda o'zgartirmang)
// O'rganish bo'limi: mavzular, video joyi va testlar.
export const CHAPTERS = [{"id":"b1","t":"1-bosqich","sub":"Doska, donalar, hujum va himoya, shax va mat, o'yin qoidalari","topics":["t_doska","t_rux","t_fil","t_ferz","t_ot","t_shoh","t_hujum","t_piyoda","t_himoya","t_himoyasiz","t_takror1","t_shax","t_mat1","t_matga","t_rokirovka","t_almash","t_takror2","t_ikki","t_pat","t_ferzmat","t_takror3","t_piyoda2","t_notatsiya","t_moddiy"]},{"id":"b2","t":"2-bosqich","sub":"Mat, bog'lash, qo'sh hujum, piyoda endshpili, debyutdagi xato","topics":["t2_1","t2_2","t2_3","t2_4","t2_5","t2_6","t2_7","t2_8","t2_9","t2_10","t2_11","t2_12","t2_13","t2_14","t2_15","t2_16"]},{"id":"b3","t":"3-bosqich","sub":"Tez orada","topics":[]}];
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
  "goal": "Donalar yurishi, hujum va himoyani bitta testda mustahkamlaysiz.",
  "text": "<p>Bu testda o'tilgan mavzulardan aralash savollar bor: donalar yurishi, hujum, himoya va himoyasiz donani urish.</p><p>Har savolda shoshilmang: avval qaysi donalar hujum qilayotganini, qaysilari himoyalanganini tekshiring.</p>",
  "test": [
   {
    "k": "tapall",
    "q": "Ot yura oladigan barcha kataklarni belgilang (urib olish ham hisob).",
    "fen": "8/5r2/8/4N3/8/3P4/8/8 w - - 0 1",
    "from": "e5",
    "ans": [
     "c4",
     "c6",
     "d7",
     "f3",
     "f7",
     "g4",
     "g6"
    ]
   },
   {
    "k": "tapall",
    "q": "Qora Rux hujum qilayotgan kataklarga Shoh yura olmaydi. Oq Shoh yura oladigan kataklarni belgilang.",
    "fen": "2r4k/8/8/3K4/8/8/8/8 w - - 0 1",
    "from": "d5",
    "ans": [
     "d4",
     "d6",
     "e4",
     "e5",
     "e6"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/7n/r7/8/8/3B4/8/6K1 w - - 0 1",
    "ans": [
     "Bxa6"
    ]
   },
   {
    "k": "move",
    "q": "Rux bilan qora Otga hujum qiling. Rux xavfsiz katakda tursin.",
    "fen": "6k1/8/1n6/8/8/8/8/3R2K1 w - - 0 1",
    "ans": [
     "Rd6",
     "Rb1"
    ]
   },
   {
    "k": "move",
    "q": "Qora Piyoda oq Filga hujum qilyapti. Filni xavfsiz katakka olib qoching.",
    "fen": "6k1/8/8/3p4/2B5/8/8/6K1 w - - 0 1",
    "ans": [
     "Bb5",
     "Ba6",
     "Bxd5+",
     "Bd3",
     "Be2",
     "Bf1",
     "Bb3",
     "Ba2"
    ]
   },
   {
    "k": "move",
    "q": "Otni joyidan qimirlatmay, uni himoya qiling.",
    "fen": "3r2k1/8/8/8/3N4/8/2P1P3/6K1 w - - 0 1",
    "ans": [
     "c3",
     "e3"
    ]
   },
   {
    "k": "move",
    "q": "Piyoda bilan himoyasiz donani urib oling.",
    "fen": "6k1/8/8/1b1n4/2P5/8/8/6K1 w - - 0 1",
    "ans": [
     "cxb5",
     "cxd5"
    ]
   },
   {
    "k": "choice",
    "q": "Qaysi dona orqaga yura olmaydi?",
    "opts": [
     "Piyoda",
     "Rux",
     "Ot"
    ],
    "a": 0
   }
  ],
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
  "goal": "Ikki yurishda mat qo'yishni: avval tayyorlovchi yurishni topishni o'rganasiz.",
  "text": "<p>Ba'zan mat darhol chiqmaydi. Avval <b>tayyorlovchi yurish</b> qilinadi: Shohning qochadigan kataklarini yopib qo'yasiz, keyingi yurishda esa mat qo'yasiz.</p><p>Ikki Rux bilan narvon usuli: bir Rux qatorni yopadi, ikkinchisi keyingi qatorga mat beradi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Matga tayyorgarlik nima?",
    "opts": [
     "Keyingi yurishda mat qo'yish uchun avval tayyorlovchi yurish qilish",
     "Darhol shax berish",
     "Donani almashtirish"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "4k3/8/8/8/8/8/1R6/R6K w - - 0 1",
    "ans": [
     "Rb7",
     "Ra7"
    ]
   },
   {
    "k": "move",
    "q": "Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "7k/8/8/8/8/8/8/RR4K1 w - - 0 1",
    "ans": [
     "Ra7",
     "Rb7"
    ]
   },
   {
    "k": "move",
    "q": "Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "k7/7R/8/8/8/8/8/1RK5 w - - 0 1",
    "ans": [
     "Rh5",
     "Rh4",
     "Rh3",
     "Rh2"
    ]
   },
   {
    "k": "move",
    "q": "Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "7k/8/5K2/8/8/8/Q7/8 w - - 0 1",
    "ans": [
     "Kf7",
     "Qa7",
     "Qg2"
    ]
   },
   {
    "k": "move",
    "q": "Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "7k/8/5K2/8/8/8/8/1R6 w - - 0 1",
    "ans": [
     "Kf7",
     "Kg6"
    ]
   }
  ],
  "ic": "queen black"
 },
 {
  "id": "t_rokirovka",
  "sec": "O'yin qoidalari",
  "t": "Rokirovka",
  "goal": "Rokirovka qanday qilinishini va qachon mumkin emasligini o'rganasiz.",
  "text": "<p><b>Rokirovka</b> — Shoh va Ruxning bir vaqtdagi yurishi. Shoh Rux tomonga <b>2 katak</b> suriladi, Rux esa Shohning ustidan o'tib, uning yoniga turadi. Kichik rokirovka Shoh qanotiga, katta rokirovka Ferz qanotiga qilinadi.</p><p>Rokirovka qilib bo'lmaydi: Shoh yoki shu Rux oldin yurgan bo'lsa; ular orasida dona tursa; Shohga shax berilgan bo'lsa; Shoh hujum ostidagi katakdan o'tsa yoki hujum ostidagi katakka tushsa. Faqat Ruxning o'zi hujum ostida bo'lsa, rokirovka mumkin.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Rokirovkada Shoh necha katak suriladi?",
    "opts": [
     "2",
     "1",
     "3"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Oqlar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 0,
    "fen": "4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1"
   },
   {
    "k": "choice",
    "q": "Oqlar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "4k3/8/8/8/8/8/8/4KB1R w K - 0 1"
   },
   {
    "k": "choice",
    "q": "Oqlar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "4k3/8/8/8/2b5/8/8/4K2R w K - 0 1"
   },
   {
    "k": "choice",
    "q": "Oqlar katta rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "3rk3/8/8/8/8/8/8/R3K3 w Q - 0 1"
   },
   {
    "k": "choice",
    "q": "Oqlar katta rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 0,
    "fen": "1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1"
   },
   {
    "k": "move",
    "q": "Kichik rokirovka qiling: Shohni g1 ga suring.",
    "fen": "4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1",
    "ans": [
     "O-O"
    ]
   },
   {
    "k": "choice",
    "q": "Qoralar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "4k2r/8/8/8/8/8/4R3/4K3 b k - 0 1"
   }
  ],
  "ic": "rook white"
 },
 {
  "id": "t_almash",
  "sec": "Moddiy ustunlik",
  "t": "Almashtirish va foydali almashtirish",
  "goal": "Donalarning qiymatini bilib, foydali almashtirishni tanlashni o'rganasiz.",
  "text": "<p>Donalarning qiymati: <b>Piyoda 1, Ot 3, Fil 3, Rux 5, Ferz 9</b> ochko. Shoh bebaho.</p><p>Siz raqib donasini urasiz, u sizning donangizni qayta uradi: bu <b>almashtirish</b>. Teng donalar almashsa, teng almashtirish. Arzon dona bilan qimmat donani ursangiz, bu <b>foydali almashtirish</b>: masalan, Piyoda Ruxni urib, o'zi urilsa, 4 ochko yutasiz.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Ot necha ochko turadi?",
    "opts": [
     "3",
     "5",
     "9",
     "1"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Rux necha ochko turadi?",
    "opts": [
     "5",
     "3",
     "9"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Ferz necha ochko turadi?",
    "opts": [
     "9",
     "5",
     "10"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Foydali almashtirishni qiling.",
    "fen": "6k1/8/5p2/4r3/3P4/8/8/6K1 w - - 0 1",
    "ans": [
     "dxe5"
    ]
   },
   {
    "k": "move",
    "q": "Foydali almashtirishni qiling.",
    "fen": "6k1/8/p7/1r6/8/2N5/8/6K1 w - - 0 1",
    "ans": [
     "Nxb5"
    ]
   },
   {
    "k": "move",
    "q": "Foydali almashtirishni qiling.",
    "fen": "6k1/5p2/4q3/8/2B5/8/8/6K1 w - - 0 1",
    "ans": [
     "Bxe6"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Foydali almashtirishni qiling.",
    "fen": "6k1/8/6p1/7R/6P1/8/8/6K1 b - - 0 1",
    "ans": [
     "gxh5"
    ]
   },
   {
    "k": "choice",
    "q": "Oq Ot qora Ruxni urdi, qora Piyoda Otni qayta urdi. Oqlar necha ochko yutdi?",
    "opts": [
     "2",
     "3",
     "5"
    ],
    "a": 0
   }
  ],
  "ic": "knight white"
 },
 {
  "id": "t_takror2",
  "sec": "Takrorlash",
  "t": "Takrorlash va aralash test (2)",
  "goal": "Shax, mat, rokirovka va almashtirishni mustahkamlaysiz.",
  "text": "<p>Aralash savollar: shax berish va undan qutulish, bir yurishda mat, rokirovka qoidalari va foydali almashtirish.</p>",
  "test": [
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "7k/1R6/8/8/8/8/8/R5K1 w - - 0 1",
    "ans": [
     "Ra8#"
    ]
   },
   {
    "k": "move",
    "q": "Qora Shohga shax bering.",
    "fen": "4k3/8/8/8/8/2N5/8/5BK1 w - - 0 1",
    "ans": [
     "Bb5+"
    ]
   },
   {
    "k": "choice",
    "q": "Oqlar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "4k3/8/8/8/8/6n1/8/4K2R w K - 0 1"
   },
   {
    "k": "move",
    "q": "Foydali almashtirishni qiling.",
    "fen": "6k1/8/2p5/3n4/4P3/8/8/6K1 w - - 0 1",
    "ans": [
     "exd5"
    ]
   },
   {
    "k": "move",
    "q": "Oq Shohga shax! Uni qutqaring.",
    "fen": "6k1/8/8/8/3q4/8/8/6K1 w - - 0 1",
    "ans": [
     "Kg2",
     "Kh2",
     "Kh1",
     "Kf1"
    ]
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "6k1/Q7/6K1/8/8/8/8/8 w - - 0 1",
    "ans": [
     "Qa8#",
     "Qb8#",
     "Qg7#"
    ]
   },
   {
    "k": "move",
    "q": "Ferzga Rux hujum qilyapti. Ferzni xavfsiz katakka olib qoching.",
    "fen": "3r2k1/8/8/8/3Q4/8/8/6K1 w - - 0 1",
    "ans": [
     "Qc5",
     "Qb6",
     "Qa7",
     "Qxd8+",
     "Qe5",
     "Qf6",
     "Qe4",
     "Qf4",
     "Qg4+",
     "Qh4",
     "Qe3",
     "Qf2",
     "Qc3",
     "Qb2",
     "Qa1",
     "Qc4+",
     "Qb4",
     "Qa4"
    ]
   },
   {
    "k": "choice",
    "q": "Shax berilgan Shoh rokirovka qila oladimi?",
    "opts": [
     "Yo'q",
     "Ha"
    ],
    "a": 0
   }
  ],
  "ic": "star"
 },
 {
  "id": "t_ikki",
  "sec": "Taktika",
  "t": "Ikki marta hujum",
  "goal": "Donaga ikki marta hujum qilib, uni yutib olishni o'rganasiz.",
  "text": "<p>Raqib donasi bir marta himoyalangan bo'lsa-yu, siz unga <b>ikki marta hujum</b> qilsangiz, oxirida dona sizda qoladi: siz urasiz, u qayta uradi, siz yana urasiz.</p><p>Muhimi — <b>arzonroq dona bilan birinchi urish</b>. Rux bir chiziqda boshqa Rux yoki Ferz orqasida tursa, u ham hujumga yordam beradi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Dona bir marta himoyalangan, siz unga ikki marta hujum qilyapsiz. Nima bo'ladi?",
    "opts": [
     "Almashuvlardan keyin dona sizda qoladi",
     "Hech narsa yutmaysiz"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "d5 dagi Otga ikki marta hujum qilyapsiz. To'g'ri dona bilan urib oling.",
    "fen": "6k1/8/4p3/3n4/8/5B2/8/3R2K1 w - - 0 1",
    "ans": [
     "Bxd5"
    ]
   },
   {
    "k": "move",
    "q": "d5 dagi Filga ikki marta hujum qilyapsiz. To'g'ri dona bilan urib oling.",
    "fen": "6k1/8/4p3/3b4/8/2N5/8/3Q2K1 w - - 0 1",
    "ans": [
     "Nxd5"
    ]
   },
   {
    "k": "move",
    "q": "a7 dagi Ruxni yutib oling.",
    "fen": "7k/rr6/8/8/8/8/R7/R6K w - - 0 1",
    "ans": [
     "Rxa7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. d5 dagi Otni yutib oling.",
    "fen": "3r2k1/1b6/8/3N4/4P3/8/8/6K1 b - - 0 1",
    "ans": [
     "Bxd5"
    ]
   },
   {
    "k": "move",
    "q": "f7 dagi Piyodani yutib oling.",
    "fen": "6k1/5p2/8/8/2B5/5Q2/8/6K1 w - - 0 1",
    "ans": [
     "Bxf7+",
     "Qxf7+"
    ]
   },
   {
    "k": "choice",
    "q": "Bir chiziqda ikkinchi Rux orqasida turgan Rux hujumga yordam beradimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "e5 dagi Otni yutib oling.",
    "fen": "6k1/8/3p4/4n3/8/8/1B6/4R1K1 w - - 0 1",
    "ans": [
     "Bxe5"
    ]
   }
  ],
  "ic": "rook black"
 },
 {
  "id": "t_pat",
  "sec": "O'yin qoidalari",
  "t": "Durang va pat",
  "goal": "Durang qachon bo'lishini va patni matdan ajratishni o'rganasiz.",
  "text": "<p><b>Durang</b> — o'yin teng tugaydi, ikkala o'yinchi yarim ochko oladi. Masalan, doskada faqat ikkita Shoh qolsa, mat qo'yib bo'lmaydi.</p><p><b>Pat</b> — navbat kelgan tomonning Shohi shaxda emas, lekin u hech qanday qonuniy yurish qila olmaydi (boshqa donalar ham). Pat — durang. Ko'p dona ustunligi bo'lsa ham, ehtiyot bo'ling: raqibni patga tushirib qo'ymang!</p>",
  "test": [
   {
    "k": "choice",
    "q": "Pat nima?",
    "opts": [
     "Navbatdagi tomonning Shohi shaxda emas, lekin yurish yo'q",
     "Shohga shax berilgan",
     "Mat"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Pat bo'lsa o'yin qanday tugaydi?",
    "opts": [
     "Durang",
     "Pat qilgan tomon yutadi",
     "O'yin davom etadi"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Navbat: Qoralar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 1,
    "fen": "7k/5K2/6Q1/8/8/8/8/8 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Navbat: Qoralar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 0,
    "fen": "7k/6Q1/5K2/8/8/8/8/8 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Navbat: Qoralar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 1,
    "fen": "k7/2Q5/1K6/8/8/8/8/8 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Navbat: Qoralar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 2,
    "fen": "7k/5K1p/6Q1/8/8/8/8/8 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Navbat: Oqlar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 2,
    "fen": "7k/5K2/6Q1/8/8/8/8/8 w - - 0 1"
   },
   {
    "k": "move",
    "q": "Pat qilmasdan mat qo'ying.",
    "fen": "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1",
    "ans": [
     "Qg7#",
     "Qg8#",
     "Qh2#",
     "Qh1#"
    ]
   }
  ],
  "ic": "king white"
 },
 {
  "id": "t_ferzmat",
  "sec": "Shax va mat",
  "t": "Ferz bilan mat",
  "goal": "Shoh yordamida Ferz bilan mat qo'yishni o'rganasiz.",
  "text": "<p>Ferz yolg'iz mat qo'ya olmaydi: unga o'z <b>Shohi yordam beradi</b>. Ko'pincha raqib Shohi chetga siqilgan bo'ladi.</p><p>Ikki usul: Ferz Shohning yonidagi katakka turadi va uni o'z Shohi himoya qiladi; yoki Ferz chetki qatorni butunlay yopadi.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Ferz yolg'iz (Shohsiz) chetdagi Shohga mat qo'ya oladimi?",
    "opts": [
     "Odatda yo'q, Shoh yordami kerak",
     "Ha, har doim"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "7k/8/6K1/8/8/8/8/4Q3 w - - 0 1",
    "ans": [
     "Qe8#"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "1k6/8/1K6/8/8/8/8/4Q3 w - - 0 1",
    "ans": [
     "Qe8#"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "k7/8/1K6/8/8/8/8/3Q4 w - - 0 1",
    "ans": [
     "Qd8#"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "5k2/Q7/5K2/8/8/8/8/8 w - - 0 1",
    "ans": [
     "Qa8#",
     "Qb8#",
     "Qf7#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ferz bilan bir yurishda mat qo'ying.",
    "fen": "8/8/3q4/8/8/8/5k2/7K b - - 0 1",
    "ans": [
     "Qh6#"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "3k4/8/3K4/8/8/8/8/7Q w - - 0 1",
    "ans": [
     "Qa8#",
     "Qh8#"
    ]
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "7k/8/7K/8/8/8/8/1Q6 w - - 0 1",
    "ans": [
     "Qb8#",
     "Qh7#"
    ]
   }
  ],
  "ic": "queen white"
 },
 {
  "id": "t_takror3",
  "sec": "Takrorlash",
  "t": "Takrorlash va aralash test (3)",
  "goal": "Bosqichning barcha mavzularini yakuniy testda tekshirasiz.",
  "text": "<p>Yakuniy aralash test: ikki marta hujum, pat, Ferz bilan mat, almashtirish va rokirovka.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Navbat: Qoralar. Bu qanday holat?",
    "opts": [
     "Mat",
     "Pat (durang)",
     "Yurish bor, o'yin davom etadi"
    ],
    "a": 1,
    "fen": "k7/2K5/1Q6/8/8/8/8/8 b - - 0 1"
   },
   {
    "k": "move",
    "q": "Ferz bilan bir yurishda mat qo'ying.",
    "fen": "4k3/8/4K3/8/8/8/8/Q7 w - - 0 1",
    "ans": [
     "Qa8#",
     "Qh8#"
    ]
   },
   {
    "k": "move",
    "q": "c7 dagi Filga ikki marta hujum qilyapsiz. Uni yutib oling.",
    "fen": "3r2k1/2b5/8/1N6/8/8/8/2R3K1 w - - 0 1",
    "ans": [
     "Nxc7",
     "Rxc7"
    ]
   },
   {
    "k": "choice",
    "q": "Fil necha ochko turadi?",
    "opts": [
     "3",
     "5",
     "1"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "Oqlar kichik rokirovka qila oladimi?",
    "opts": [
     "Ha",
     "Yo'q"
    ],
    "a": 1,
    "fen": "4k3/8/8/8/1b6/8/8/R3K2R w KQ - 0 1"
   },
   {
    "k": "move",
    "q": "Bir yurishda mat qo'ying.",
    "fen": "6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1",
    "ans": [
     "Re8#"
    ]
   },
   {
    "k": "move",
    "q": "Foydali almashtirishni qiling.",
    "fen": "6k1/8/3p4/4q3/8/5N2/8/6K1 w - - 0 1",
    "ans": [
     "Nxe5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Himoyasiz donani urib oling.",
    "fen": "6k1/8/8/q6B/8/8/8/4R1K1 b - - 0 1",
    "ans": [
     "Qxh5",
     "Qxe1+"
    ]
   }
  ],
  "ic": "star"
 },
 {
  "id": "t_piyoda2",
  "sec": "O'yin qoidalari",
  "t": "O'tib olish va Piyodaning aylanishi",
  "goal": "Piyodaning ikki maxsus yurishini o'rganasiz.",
  "text": "<p><b>Piyodaning aylanishi:</b> oxirgi qatorga yetgan Piyoda o'sha zahoti Ferz, Rux, Fil yoki Otga aylanadi. Ko'pincha Ferz tanlanadi.</p><p><b>O'tib olish:</b> raqib Piyodasi boshlang'ich joyidan 2 katak yurib, sizning Piyodangiz yoniga kelsa, uni xuddi 1 katak yurgandek urib olishingiz mumkin. Buni faqat <b>darhol, keyingi yurishda</b> qilish mumkin.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Oxirgi qatorga yetgan Piyoda nimaga aylanadi?",
    "opts": [
     "Ferz, Rux, Fil yoki Otga",
     "Faqat Ferzga",
     "Shohga ham aylana oladi"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Piyodani Ferzga aylantiring.",
    "fen": "8/4P3/1k6/8/8/8/8/6K1 w - - 0 1",
    "ans": [
     "e8=Q"
    ]
   },
   {
    "k": "move",
    "q": "Piyodani aylantirib, bir yurishda mat qo'ying.",
    "fen": "7k/1P6/6K1/8/8/8/8/8 w - - 0 1",
    "ans": [
     "b8=R#",
     "b8=Q#"
    ]
   },
   {
    "k": "move",
    "q": "Qora Piyoda hozirgina d7 dan d5 ga yurdi. Uni o'tib oling.",
    "fen": "6k1/8/8/3pP3/8/8/8/6K1 w - d6 0 1",
    "ans": [
     "exd6"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Oq Piyoda hozirgina c2 dan c4 ga yurdi. Uni o'tib oling.",
    "fen": "6k1/8/8/8/2Pp4/8/8/6K1 b - c3 0 1",
    "ans": [
     "dxc3"
    ]
   },
   {
    "k": "choice",
    "q": "O'tib olishni qachon qilish mumkin?",
    "opts": [
     "Faqat raqib Piyodasi 2 katak yurgan zahoti",
     "Istalgan vaqtda"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Piyodani Ferzga aylantiring. Urib olib aylantirish ham mumkin.",
    "fen": "1r1r4/2P5/7k/8/8/8/8/6K1 w - - 0 1",
    "ans": [
     "c8=Q",
     "cxb8=Q",
     "cxd8=Q"
    ]
   },
   {
    "k": "choice",
    "q": "Piyoda Shohga aylana oladimi?",
    "opts": [
     "Yo'q",
     "Ha"
    ],
    "a": 0
   }
  ],
  "ic": "pawn black"
 },
 {
  "id": "t_notatsiya",
  "sec": "O'yin qoidalari",
  "t": "Notatsiya: yurishlarni yozish",
  "goal": "Yurishlarni yozish va o'qishni o'rganasiz.",
  "text": "<p>Har bir yurish shunday yoziladi: <b>dona, qayerdan, qayerga</b>. Masalan, <b>e2-e4</b> — Piyoda e2 dan e4 ga yurdi.</p><p>Belgilar: <b>x</b> — urib olish, <b>+</b> — shax, <b>#</b> — mat, <b>0-0</b> — kichik rokirovka, <b>0-0-0</b> — katta rokirovka. O'yinlaringizni yozib borsangiz, keyin ustoz bilan tahlil qilasiz.</p>",
  "test": [
   {
    "k": "choice",
    "q": "e2-e4 yozuvi nimani bildiradi?",
    "opts": [
     "Piyoda e2 dan e4 ga yurdi",
     "Ot e2 ga yurdi",
     "e2 dagi dona urildi"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "\"x\" belgisi nimani bildiradi?",
    "opts": [
     "Urib olish",
     "Shax",
     "Mat"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "\"+\" belgisi nimani bildiradi?",
    "opts": [
     "Shax",
     "Urib olish",
     "Rokirovka"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "\"#\" belgisi nimani bildiradi?",
    "opts": [
     "Mat",
     "Shax",
     "Durang"
    ],
    "a": 0
   },
   {
    "k": "choice",
    "q": "\"0-0\" nimani bildiradi?",
    "opts": [
     "Kichik rokirovka",
     "Katta rokirovka",
     "Durang"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Ot g1-f3 yurishini qiling.",
    "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "ans": [
     "Nf3"
    ]
   },
   {
    "k": "move",
    "q": "Piyoda e2-e4 yurishini qiling.",
    "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "ans": [
     "e4"
    ]
   },
   {
    "k": "move",
    "q": "Rux d1xd6 yurishini qiling.",
    "fen": "6k1/8/3n4/8/8/8/8/3R2K1 w - - 0 1",
    "ans": [
     "Rxd6"
    ]
   }
  ],
  "ic": "pen"
 },
 {
  "id": "t_moddiy",
  "sec": "Moddiy ustunlik",
  "t": "Moddiy ustunlikka erishish",
  "goal": "Raqibdan ko'proq dona yutib, moddiy ustunlikka erishishni o'rganasiz.",
  "text": "<p><b>Moddiy ustunlik</b> — raqibingizdan ko'proq ochkoli donalarga ega bo'lish. Masalan, Ferz (9) Rux va Fildan (5 + 3 = 8) kuchliroq.</p><p>Moddiy ustunlikka himoyasiz donani urish, foydali almashtirish va ikki marta hujum orqali erishasiz.</p>",
  "test": [
   {
    "k": "choice",
    "q": "Moddiy ustunlik nima?",
    "opts": [
     "Raqibdan ko'proq ochkoli donaga ega bo'lish",
     "Ko'proq yurish qilish",
     "Birinchi yurish qilish"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Foydali urishni toping.",
    "fen": "6k1/8/3p4/4q3/8/5N2/8/6K1 w - - 0 1",
    "ans": [
     "Nxe5"
    ]
   },
   {
    "k": "move",
    "q": "Foydali urishni toping.",
    "fen": "6k1/2p5/3q4/8/8/8/8/3R2K1 w - - 0 1",
    "ans": [
     "Rxd6"
    ]
   },
   {
    "k": "move",
    "q": "Himoyasiz donani urib oling.",
    "fen": "6k1/1r6/p7/8/8/8/6B1/6K1 w - - 0 1",
    "ans": [
     "Bxb7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Foydali urishni toping.",
    "fen": "6k1/8/8/4p3/3N4/8/8/6K1 b - - 0 1",
    "ans": [
     "exd4"
    ]
   },
   {
    "k": "choice",
    "q": "Oqlarda Ferz, qoralarda Rux va Fil bor. Kimda ochko ko'proq?",
    "opts": [
     "Oqlarda: 9 ga 8",
     "Qoralarda: 8 ga 9",
     "Teng"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Foydali urishni toping.",
    "fen": "6k1/8/5p2/4r3/8/8/1B1Q4/6K1 w - - 0 1",
    "ans": [
     "Bxe5"
    ]
   },
   {
    "k": "move",
    "q": "Piyoda bilan foydali urishni toping.",
    "fen": "6k1/8/8/1q1n4/2P5/8/8/6K1 w - - 0 1",
    "ans": [
     "cxb5",
     "cxd5"
    ]
   }
  ],
  "ic": "queen black"
 },
 {
  "id": "t2_1",
  "sec": "Mat",
  "t": "Bir yurishda mat",
  "goal": "Shoh beradigan ko'p yurish ichidan matni topishni o'rganasiz.",
  "text": "<p><b>Mat</b>: shohga shoh berilgan va undan qutulishning uch yo'li ham yopiq: <b>qochish</b>, <b>urib olish</b>, <b>to'sish</b>.</p><p>Shoh beradigan har bir yurishni birma-bir tekshiring. Har biridan keyin raqib uchun uch yo'lni so'rang. Uchalasi ham yo'q bo'lsa, bu mat.</p>",
  "ic": "queen white",
  "test": [
   {
    "k": "choice",
    "q": "Raqib shohdan qaysi uch yo'l bilan qutuladi?",
    "opts": [
     "Qochish, rokirovka, almashtirish",
     "Faqat qochish",
     "Qochish, urib olish, to'sish"
    ],
    "a": 2
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "7K/8/2p5/k4pq1/2n2r2/8/6b1/8 b - - 3 54",
    "ans": [
     "Rh4#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "5R1B/1k6/p1pQ2p1/1p6/8/P7/1PP2PR1/2KR4 w - - 5 34",
    "ans": [
     "Qb8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/4Q3/3R4/1p6/1Pk4P/3pp3/5pK1/1R6 w - - 4 51",
    "ans": [
     "Qc7#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "5Q2/p2p3k/3P1p2/5K2/P6P/1pP3P1/5P2/1B6 w - - 7 51",
    "ans": [
     "Kxf6#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "6R1/5p2/5N1k/pP2p3/2P3P1/5b2/P6P/5RK1 w - - 1 31",
    "ans": [
     "g5#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "3k4/1R4B1/3N4/3P4/4P2P/2K5/4bP2/8 w - - 5 50",
    "ans": [
     "Bf6#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "6rk/r7/1p2p3/2p1Pp2/2p2P1K/7N/1P6/8 b - - 3 44",
    "ans": [
     "Rh7#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "6k1/7p/5ppP/1P3n2/p3p3/8/4KP2/2q5 b - - 7 47",
    "ans": [
     "Nd4#"
    ]
   }
  ]
 },
 {
  "id": "t2_2",
  "sec": "Mat",
  "t": "Orqa qatordagi mat",
  "goal": "Shoh o'z piyodalari orqasida qamalib qolganda mat qo'yishni o'rganasiz.",
  "text": "<p>Rokirovkadan keyin shoh ko'pincha orqa qatorda, uch piyoda orqasida turadi. Shu qatorga <b>rux yoki farzin</b> chiqsa, shohga qochadigan joy qolmaydi.</p><p>Avval so'rang: orqa qatorni kim himoya qilyapti? Himoyachini chalg'itsangiz yoki almashtirsangiz, mat ochiladi. O'z shohingizga ham <b>darcha</b> oching: bitta piyodani bir katak yuring.</p>",
  "ic": "rook white",
  "test": [
   {
    "k": "choice",
    "q": "Orqa qatordagi matdan qanday saqlanasiz?",
    "opts": [
     "Hech narsa qilib bo'lmaydi",
     "Shoh oldidagi piyodani yurib, darcha ochaman",
     "Hamma donani oldinga chiqaraman"
    ],
    "a": 1
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "3R1b1k/8/6Q1/p6p/P4P2/6P1/1PP4P/2K5 w - - 3 37",
    "ans": [
     "Rxf8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "k7/3B4/1QR4N/5P1P/8/8/5K2/8 w - - 15 69",
    "ans": [
     "Rc8#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "4r3/1p3k2/p2b1p2/2p5/1PP2PPp/P5q1/8/5K2 b - - 3 41",
    "ans": [
     "Re1#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "1K6/5r2/8/1k4p1/8/b7/7p/3r4 b - - 1 65",
    "ans": [
     "Rd8#"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/1p1k3p/7P/p1p5/P7/5r2/2q4p/7K b - - 1 51",
    "ans": [
     "Rf1#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "6k1/8/5K2/8/8/1R6/8/8 w - - 1 72",
    "ans": [
     "Rh3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "5k2/1pp2p2/5p2/1p5P/4p3/1PP3bb/P3R2r/6K1 b - - 10 41",
    "ans": [
     "Rxe2"
    ]
   }
  ]
 },
 {
  "id": "t2_3",
  "sec": "Mat",
  "t": "Matdan himoya",
  "goal": "Raqibning mat tahdidini ko'rib, undan qutulishni o'rganasiz.",
  "text": "<p>Har yurishdan oldin o'zingizdan so'rang: <b>raqib hozir yursa, mat qo'ya oladimi?</b> Ha bo'lsa, boshqa hamma ish kutib turadi.</p><p>Himoyaning yo'llari: mat qo'yadigan donani <b>urib olish</b>, uning yo'lini <b>to'sish</b>, shohga <b>joy ochish</b> yoki shohni oldindan olib qochish.</p>",
  "ic": "king white",
  "test": [
   {
    "k": "choice",
    "q": "Raqib mat bilan tahdid qilyapti. Birinchi navbatda nima qilasiz?",
    "opts": [
     "Tahdidni topaman va uni to'xtataman",
     "Farzin yutadigan yurishni qidiraman",
     "Tezroq rokirovka qilaman"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "1r6/1R3R2/7p/k1N1P3/2P3B1/5p2/PP3P1P/1K6 b - - 8 37",
    "ans": [
     "Rxb7"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "k6r/4r3/p7/8/8/P2K4/5PP1/2r5 w - - 0 58",
    "ans": [
     "Kd2"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "k6r/4Q3/1P2p3/2R3p1/p7/5PP1/P3P3/5K2 b - - 1 45",
    "ans": [
     "Rh1+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "3k4/R6p/2Q1n1p1/6P1/8/4P3/1P3P1P/2BK1R2 b - - 4 40",
    "ans": [
     "Nc7"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "4k3/1b6/7p/5p2/5P2/N5P1/1P5K/n2r4 w - - 10 59",
    "ans": [
     "g4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "8/2p3k1/1p3pp1/8/r4PPp/7P/6K1/1n1q4 w - - 0 48",
    "ans": [
     "Kf2"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "8/1k4p1/pp2p2p/B7/P7/4nP1P/1P2q1PK/8 w - - 3 35",
    "ans": [
     "Kg3"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.",
    "fen": "r7/p4k2/4p1p1/3p3p/1P2b1r1/P1P1p2K/8/4b3 w - - 2 35",
    "ans": [
     "Kh2"
    ]
   }
  ]
 },
 {
  "id": "t2_4",
  "sec": "Mat",
  "t": "Ikki yurishda mat",
  "goal": "Avval tayyorlovchi yurishni, keyin matni topishni o'rganasiz.",
  "text": "<p>Ikki yurishda matda birinchi yurishdan keyin raqib <b>qanday javob bermasin</b>, siz mat qo'yasiz.</p><p>Avval shoh beradigan yurishlardan boshlang: raqibda javob kam qoladi. Topmasangiz, tinch yurishni qidiring: u shohning qochadigan kataklarini yopadi. Har bir javobni tekshirmaguningizcha yechim tugamagan.</p>",
  "ic": "queen black",
  "test": [
   {
    "k": "choice",
    "q": "Ikki yurishda mat to'g'ri topilganini qanday bilasiz?",
    "opts": [
     "Raqibning bitta javobiga mat bor",
     "Birinchi yurish shoh beradi",
     "Raqibning har javobiga mat bor"
    ],
    "a": 2
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/6k1/bp4p1/8/8/7p/r7/6K1 b - - 5 57",
    "ans": [
     "h2+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "6k1/3p4/4p3/7p/8/PbP5/1K6/3q4 b - - 29 50",
    "ans": [
     "Qc2+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "4R3/1P6/2Q5/k7/3p2Pp/3P3P/5K2/8 w - - 1 67",
    "ans": [
     "Ra8+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "4Q3/7k/8/7p/3B1p2/2P4P/7K/8 w - - 8 67",
    "ans": [
     "Qf7+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/1pp1kq1p/8/p5pP/P7/3r1P1P/8/4K3 b - - 0 39",
    "ans": [
     "Qxf3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "2b1k3/1p3p2/3p1np1/8/8/4p3/1K6/3q4 b - - 1 35",
    "ans": [
     "Be6"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "6n1/r7/p2PB3/7k/p4Q2/2P5/r5P1/2K1R3 w - - 9 43",
    "ans": [
     "Qg4+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/p4k2/q7/3p3p/8/2K5/8/6q1 b - - 5 70",
    "ans": [
     "Qc4+"
    ]
   }
  ]
 },
 {
  "id": "t2_5",
  "sec": "Mat",
  "t": "Farzin bilan mat",
  "goal": "Yolg'iz shohga farzin va shoh yordamida mat qo'yishni o'rganasiz.",
  "text": "<p>Reja: farzin raqib shohini <b>chetga siqadi</b>, sizning shohingiz yordamga keladi, keyin mat.</p><p><b>Patdan ehtiyot bo'ling!</b> Raqib shohida yurish qolmasa-yu, shoh berilmagan bo'lsa, o'yin durang. Farzinni shohdan ot yurishi masofasida ushlab tursangiz, qatorma-qator siqish oson.</p>",
  "ic": "queen white",
  "test": [
   {
    "k": "choice",
    "q": "Farzin bilan mat qo'yishda eng katta xavf nima?",
    "opts": [
     "Raqibning rokirovkasi",
     "Pat bo'lib qolishi",
     "Farzinning sekin yurishi"
    ],
    "a": 1
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/8/8/8/1Q6/1K6/8/2k5 w - - 0 1",
    "ans": [
     "Qe1#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/8/8/8/8/3K4/1Q6/4k3 w - - 0 1",
    "ans": [
     "Qe2#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/8/2Q5/8/8/7K/8/6k1 w - - 0 1",
    "ans": [
     "Qg2#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/6Q1/8/8/4K3/7k/8/8 w - - 0 1",
    "ans": [
     "Kf3"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/6Q1/8/8/8/5K2/8/3k4 w - - 0 1",
    "ans": [
     "Qb2"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/7k/4K3/8/1Q6/8/8/8 w - - 0 1",
    "ans": [
     "Kf7"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "2k5/8/1K5Q/8/8/8/8/8 w - - 0 1",
    "ans": [
     "Qd2"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "k2K1Q2/8/8/8/8/8/8/8 w - - 0 1",
    "ans": [
     "Kc7+"
    ]
   }
  ]
 },
 {
  "id": "t2_6",
  "sec": "Mat",
  "t": "Rux bilan mat",
  "goal": "Yolg'iz shohga rux bilan mat qo'yishni o'rganasiz.",
  "text": "<p>Rux bilan mat faqat <b>doskaning chetida</b> bo'ladi. Shohingiz raqib shohining ro'parasiga, orada <b>bitta katak</b> qolib turadi, rux esa chetdan shoh beradi.</p><p>Kerakli holat chiqmasa, rux bilan <b>kutish yurishi</b> qiling: raqib shohi o'zi noqulay katakka boradi.</p>",
  "ic": "rook white",
  "test": [
   {
    "k": "choice",
    "q": "Rux bilan mat qayerda bo'ladi?",
    "opts": [
     "Doskaning chetida",
     "Doskaning markazida",
     "Istalgan joyda"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "8/8/8/8/4R3/8/8/5K1k w - - 0 1",
    "ans": [
     "Rh4#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "7k/8/5R1K/8/8/8/8/8 w - - 0 1",
    "ans": [
     "Rf8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "3k4/8/3K4/8/5R2/8/8/8 w - - 0 1",
    "ans": [
     "Rf8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "2k5/8/8/2K5/8/8/3R4/8 w - - 0 1",
    "ans": [
     "Kb6"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "4k3/8/3K4/8/2R5/8/8/8 w - - 0 1",
    "ans": [
     "Rf4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "6k1/8/5K2/8/8/2R5/8/8 w - - 0 1",
    "ans": [
     "Rh3"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/8/8/8/8/5K2/1R6/7k w - - 0 1",
    "ans": [
     "Kg3"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "2K5/k7/8/8/8/8/3R4/8 w - - 0 1",
    "ans": [
     "Rd6"
    ]
   }
  ]
 },
 {
  "id": "t2_7",
  "sec": "Mat",
  "t": "Ikki og'ir dona bilan mat",
  "goal": "Ikki rux yoki rux va farzin bilan narvon usulida mat qo'yishni o'rganasiz.",
  "text": "<p><b>Narvon usuli</b>: bitta dona qatorni yopib turadi, ikkinchisi keyingi qatorda shoh beradi. Donalar navbat bilan oldinga chiqadi, shoh yordami shart emas.</p><p>Raqib shohi ruxga yaqinlashib qolsa, uni shu qatorning <b>narigi chetiga</b> olib qoching.</p>",
  "ic": "rook black",
  "test": [
   {
    "k": "choice",
    "q": "Narvon usulida raqib shohi ruxingizga yaqin keldi. Nima qilasiz?",
    "opts": [
     "Ruxni qurbon qilaman",
     "Shohimni yuraman",
     "Ruxni shu qatorning narigi chetiga olib qochaman"
    ],
    "a": 2
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "6k1/4R3/8/8/R7/8/8/4K3 w - - 0 1",
    "ans": [
     "Ra8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "5k2/8/8/6R1/8/8/8/K1R5 w - - 0 1",
    "ans": [
     "Rc7"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "1R6/8/8/R7/6K1/8/8/2k5 w - - 0 1",
    "ans": [
     "Ra2"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "6k1/8/8/3R1R2/8/8/8/6K1 w - - 0 1",
    "ans": [
     "Rd7"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bir yurishda mat qo'ying.",
    "fen": "k7/4R3/8/8/4K3/8/8/3Q4 w - - 0 1",
    "ans": [
     "Qd8#"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "7R/8/8/8/8/7Q/1k6/3K4 w - - 0 1",
    "ans": [
     "Ra8"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/8/6Q1/8/8/8/5k1K/1R6 w - - 0 1",
    "ans": [
     "Qe6"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ikki yurishda mat: birinchi yurishni toping.",
    "fen": "8/7k/8/1Q6/3R4/2K5/8/8 w - - 0 1",
    "ans": [
     "Qg5"
    ]
   }
  ]
 },
 {
  "id": "t2_8",
  "sec": "Taktika",
  "t": "Bog'lash",
  "goal": "Raqib donasini orqasidagi qimmatroq donaga bog'lab, material yutishni o'rganasiz.",
  "text": "<p><b>Bog'lash</b>: fil, rux yoki farzin raqib donasiga hujum qiladi, uning orqasida esa <b>qimmatroq dona yoki shoh</b> turadi. Oldingi dona qochsa, orqadagisi yo'qoladi.</p><p>Orqada shoh tursa, bog'langan dona umuman yurolmaydi. Bitta chiziqda turgan ikki donani qidiring.</p>",
  "ic": "bishop white",
  "test": [
   {
    "k": "choice",
    "q": "Bog'langan donaning orqasida shoh tursa, u yura oladimi?",
    "opts": [
     "Faqat oldinga",
     "Yo'q, chiziqdan chiqolmaydi",
     "Ha, istalgan joyga"
    ],
    "a": 1
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "rn3kn1/ppp1q1pQ/3bb2p/8/2B3P1/1P3p2/P2B1P2/RN1K3R w - - 1 17",
    "ans": [
     "Re1"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bog'lash bilan material yuting.",
    "fen": "8/6bp/1p2B3/6k1/4P2R/2P4K/1P2r3/8 b - - 5 41",
    "ans": [
     "Re3+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "rn2k3/1b3p1r/6p1/4B3/8/1P2P3/P1PR3P/2KR4 w - - 3 25",
    "ans": [
     "Rd8+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "5k2/2p2q2/2P5/8/P5R1/3N1BPp/3K1P1P/8 w - - 3 60",
    "ans": [
     "Rf4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "r4rk1/1p1p1ppp/5b2/2P5/qn1P4/p3PNP1/3Q1PBP/2R2R1K w - - 5 25",
    "ans": [
     "Rc4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "1r2kb1r/ppnb1p1p/5Pp1/2qp3Q/4p3/2N1P1P1/PB4BP/3R1RK1 w k - 0 20",
    "ans": [
     "Qe5+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bog'lash bilan material yuting.",
    "fen": "r3k1nr/1pp2ppp/4b3/3p4/1p1nP2q/5PP1/P6P/R1BQKBNR b KQkq - 0 12",
    "ans": [
     "Qf6"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'lash bilan material yuting.",
    "fen": "5k2/p4p2/b7/2r4p/P1p1P2N/1pB4P/1P3P1K/8 w - - 0 35",
    "ans": [
     "Bb4"
    ]
   }
  ]
 },
 {
  "id": "t2_9",
  "sec": "Taktika",
  "t": "Bog'langan donaga hujum",
  "goal": "Bog'langan donadan foydalanib material yutishni o'rganasiz.",
  "text": "<p>Bog'langan dona <b>qocha olmaydi</b>, shuning uchun unga yana bir dona bilan hujum qiling. Eng yaxshisi <b>piyoda</b> bilan.</p><p>Bog'langan dona <b>yomon himoyachi</b>: u himoya qilayotgandek ko'ringan donani ko'pincha bemalol olish mumkin.</p>",
  "ic": "knight black",
  "test": [
   {
    "k": "choice",
    "q": "Bog'langan otga nima bilan hujum qilish eng foydali?",
    "opts": [
     "Piyoda bilan",
     "Farzin bilan",
     "Shoh bilan"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "r3kb1r/3b1qpp/ppn1pp2/3n4/2B1Q2P/5NB1/PPP2PP1/RN2K2R w kq - 1 15",
    "ans": [
     "Bxd5"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "r7/1b3k1p/pp1p1b2/2pP2r1/P1B4B/2N2Q1P/1PP3PK/8 w - - 2 30",
    "ans": [
     "Bxg5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "6k1/2R4p/4bp2/1p1r4/8/3B2P1/3K4/8 b - - 3 55",
    "ans": [
     "Bf5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "r1b1k1nr/ppp2pbp/2n1q1p1/1BP5/3N4/P3B3/1P3PPP/RNQ1K2R b KQkq - 0 12",
    "ans": [
     "Bxd4"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "r3k2r/ppp2ppp/2nb4/q3pPN1/P1P5/3P4/1P1Q1P1P/R1B1KB1R b KQkq - 2 12",
    "ans": [
     "Bb4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Bog'langan donadan foydalanib material yuting.",
    "fen": "R1bkr3/8/np6/3n2P1/8/2P3P1/PP2PP2/1N2KB2 w - - 1 24",
    "ans": [
     "Bh3"
    ]
   }
  ]
 },
 {
  "id": "t2_10",
  "sec": "Taktika",
  "t": "Chiziqli hujum",
  "goal": "Oldindagi qimmat donani qochirib, orqasidagini olishni o'rganasiz.",
  "text": "<p><b>Chiziqli hujum</b> bog'lashning teskarisi: oldinda <b>qimmat dona</b> (shoh yoki farzin), orqasida boshqa dona turadi. Oldingisi qochadi, orqadagisi sizniki.</p><p>Bir chiziqda turgan shoh va farzin, shoh va ruxni qidiring.</p>",
  "ic": "rook white",
  "test": [
   {
    "k": "choice",
    "q": "Chiziqli hujumda oldinda qaysi dona turadi?",
    "opts": [
     "Piyoda",
     "Farqi yo'q",
     "Qimmatrog'i: shoh yoki farzin"
    ],
    "a": 2
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "1r2kbb1/1Bp4p/2P3p1/p4p2/8/P4N1P/1PqP1PP1/R1B3KR b - - 0 22",
    "ans": [
     "Qd1+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "7R/4kp2/3p4/p2b4/5PpK/8/2R2P2/6r1 b - - 4 42",
    "ans": [
     "Rh1+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "1r4k1/6bp/p3p1p1/P1B5/2P2p2/8/6R1/3K1N2 b - - 0 33",
    "ans": [
     "Rb1+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "1k6/p1p4p/5B2/8/1P3KbP/5P2/8/1q6 b - - 0 38",
    "ans": [
     "Qf5+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "r1b1kbr1/5p1Q/p1n4p/2q1p3/P2pP2P/5N2/1P1N1P2/4KB1R b q e3 0 19",
    "ans": [
     "Qc1+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "8/k2p4/2bB4/p7/1RP2p2/1P1K4/5r2/8 b - - 0 42",
    "ans": [
     "Rf3+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "6k1/6p1/2R2p2/1p5r/1P1NK3/4B1r1/8/8 b - - 2 51",
    "ans": [
     "Re5+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Chiziqli hujum bilan material yuting.",
    "fen": "r1b1k1nr/pp3pbp/2p5/3nP1B1/Q7/2P2N2/Pq1NBPPP/R3K2R w KQkq - 0 12",
    "ans": [
     "Rb1"
    ]
   }
  ]
 },
 {
  "id": "t2_11",
  "sec": "Taktika",
  "t": "Ochiq hujum",
  "goal": "Bitta yurish bilan ikki hujum yaratishni o'rganasiz.",
  "text": "<p><b>Ochiq hujum</b>: siz bitta donani yurasiz, u yo'lni ochadi va <b>orqadagi</b> fil, rux yoki farzin hujumga chiqadi.</p><p>Yurgan donaning o'zi ham hujum qilsa yoki shoh bersa, raqib ikki tahdidga birdan javob berolmaydi.</p>",
  "ic": "knight white",
  "test": [
   {
    "k": "choice",
    "q": "Ochiq hujumda kim hujum qiladi?",
    "opts": [
     "Shoh",
     "Yurgan dona ortidagi uzun dona",
     "Faqat piyoda"
    ],
    "a": 1
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "r1bqk2r/pppn1ppp/3b4/1B1n4/3N4/1NP2P2/PP4PP/R1BQK2R w KQkq - 0 11",
    "ans": [
     "Nf5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "8/4R1pk/1b6/8/3p4/6p1/1r6/5RK1 b - - 11 61",
    "ans": [
     "d3+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "3r1knr/ppq2pp1/8/2pP3p/P1N5/1P1P1BP1/5P1P/b1BQ1RK1 w - - 0 21",
    "ans": [
     "Bf4"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "4k3/4np2/r2p3P/p7/Pp1p4/5Nn1/1PP2RP1/K7 b - - 1 29",
    "ans": [
     "d5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "1qb1Q1nr/rp3pk1/p1nR4/8/PPN3p1/2P3Pp/5P1P/R5KB b - - 0 23",
    "ans": [
     "Nge7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "r1b1k2r/pppq2p1/2n5/3P3p/1b3p1P/1P2N2R/P2N2P1/R1BQKB2 b Q - 1 18",
    "ans": [
     "Qe7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "1Qbq1rk1/p1p1n1p1/5b1p/1NPp4/4pp1P/4P1P1/1P2KP2/R1B2BNR b - - 1 17",
    "ans": [
     "Bg4+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Ochiq hujum bilan material yuting.",
    "fen": "1n3b1k/1b2q2p/1p2Nr2/1N1p4/r4p2/4R3/BPP1QPPP/3R2K1 w - - 0 20",
    "ans": [
     "Nxf4"
    ]
   }
  ]
 },
 {
  "id": "t2_12",
  "sec": "Taktika",
  "t": "Qo'sh hujum",
  "goal": "Bitta dona bilan ikki nishonga birdan hujum qilishni o'rganasiz.",
  "text": "<p><b>Qo'sh hujum</b>: bitta dona birdan <b>ikki nishonga</b> hujum qiladi. Raqib bittasini qutqaradi, ikkinchisi sizniki.</p><p>Avval nishonlarni sanang: shoh, farzin, <b>himoyasiz</b> donalar. Keyin ikkalasiga yetadigan va siz uchun xavfsiz katakni qidiring.</p>",
  "ic": "knight white",
  "test": [
   {
    "k": "choice",
    "q": "Qo'sh hujum uchun eng yaxshi nishonlar qaysilar?",
    "opts": [
     "Shoh va himoyasiz donalar",
     "Himoyalangan piyodalar",
     "Faqat fillar"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "5n2/7p/p3Nn2/1B2pk1q/PP3P2/2B3P1/7P/3r1RK1 w - - 0 33",
    "ans": [
     "Ng7+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "3r3k/7p/p3pp2/1p5P/1n3P2/P5N1/1Pr2Q2/4K3 b - - 2 33",
    "ans": [
     "Nd3+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "4r3/3rk3/p3pbPN/2P1q3/5n2/3P3R/PP1Q1P2/RN3K1b b - - 2 31",
    "ans": [
     "Bg2+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "3K1k2/8/4P2p/pR4pP/P1P3P1/8/8/3r4 w - - 3 50",
    "ans": [
     "Rd5"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "1B6/4N1k1/4Kp1r/1p4p1/1P6/8/8/8 w - - 4 58",
    "ans": [
     "Nf5+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "r5k1/pp4np/2p5/3p1B2/3P2rP/q1P1BQ2/5P2/1K5R b - - 0 27",
    "ans": [
     "Qb3+"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "4rk2/5ppp/7N/2Rp4/q7/7P/P2QbPP1/R1K5 b - - 8 42",
    "ans": [
     "Qa3+"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Qo'sh hujum bilan material yuting.",
    "fen": "r5nr/2QPk2p/5p2/pN1p4/P4PPp/3R3P/1PP5/2K2q2 w - - 1 27",
    "ans": [
     "Rd1"
    ]
   }
  ]
 },
 {
  "id": "t2_13",
  "sec": "Endshpil",
  "t": "Kvadrat qoidasi",
  "goal": "Shoh piyodaga yetib oladimi, sanamasdan bilishni o'rganasiz.",
  "text": "<p>Piyodadan farzin bo'ladigan katakkacha <b>kvadrat</b> chizing. Raqib shohi o'z navbatida shu kvadrat ichiga kira olsa, piyodani ushlaydi. Kirolmasa, piyoda farzin bo'ladi.</p><p>Boshlang'ich joydagi piyoda birinchi yurishda <b>ikki katak</b> yuradi: kvadratni bitta oldingi qatordan chizing.</p>",
  "ic": "pawn white",
  "test": [
   {
    "k": "choice",
    "q": "Raqib shohi kvadrat ichida. Piyodani ushlay oladimi?",
    "opts": [
     "Yo'q, kech qoldi",
     "Ha, ushlaydi"
    ],
    "a": 1
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 0,
    "fen": "8/8/8/1k6/5P2/8/8/K7 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 1,
    "fen": "8/8/7k/2P5/8/8/8/7K b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Oqlar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 0,
    "fen": "4k3/8/8/8/8/8/P7/5K2 w - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Oqlar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 1,
    "fen": "8/8/8/P7/3k4/8/8/7K w - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 0,
    "fen": "8/8/8/7P/5k2/8/8/6K1 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 1,
    "fen": "8/8/8/6P1/1k6/8/8/2K5 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 0,
    "fen": "8/8/8/5P2/1k6/8/8/6K1 b - - 0 1"
   },
   {
    "k": "choice",
    "q": "Oq shoh yordam bera olmaydi. Qoralar yuradi. Qora shoh piyodani ushlaydimi?",
    "opts": [
     "Ha, ushlaydi",
     "Yo'q, piyoda farzin bo'ladi"
    ],
    "a": 1,
    "fen": "8/8/1k6/8/7P/8/8/2K5 b - - 0 1"
   }
  ]
 },
 {
  "id": "t2_14",
  "sec": "Endshpil",
  "t": "Oppozitsiya",
  "goal": "Shoh va piyoda endshpilida shohlar kurashini o'rganasiz.",
  "text": "<p>Shohlar bir chiziqda, orada <b>bitta katak</b> bo'lib tursa, bu <b>oppozitsiya</b>. U navbat <b>raqibda</b> bo'lgan tomonniki: raqib yon berishga majbur.</p><p>Piyodasi bor tomon shohini piyoda <b>oldiga</b> olib chiqadi. Himoyadagi tomon oppozitsiyani olib, durang saqlaydi.</p>",
  "ic": "king black",
  "test": [
   {
    "k": "choice",
    "q": "Shohlar orasida bitta katak bor. Oppozitsiya kimda?",
    "opts": [
     "Piyodasi bor tomonda",
     "Navbat raqibida bo'lgan tomonda",
     "Navbat o'zida bo'lgan tomonda"
    ],
    "a": 1
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Durangni saqlaydigan yagona yurishni toping.",
    "fen": "8/8/4K3/8/8/4P3/2k5/8 b - - 0 1",
    "ans": [
     "Kd3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Durangni saqlaydigan yagona yurishni toping.",
    "fen": "8/8/8/8/8/4P3/6k1/2K5 b - - 0 1",
    "ans": [
     "Kf3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Durangni saqlaydigan yagona yurishni toping.",
    "fen": "8/8/1k6/3P4/4K3/8/8/8 b - - 0 1",
    "ans": [
     "Kc7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Durangni saqlaydigan yagona yurishni toping.",
    "fen": "5k2/8/3P4/6K1/8/8/8/8 b - - 0 1",
    "ans": [
     "Ke8"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/7K/8/8/6k1/4P3/8 w - - 0 1",
    "ans": [
     "Kg5"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "6k1/8/8/8/2P5/8/8/4K3 w - - 0 1",
    "ans": [
     "Kd2"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/8/2K5/8/4Pk2/8/8 w - - 0 1",
    "ans": [
     "Kd4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/5k2/8/6K1/8/3P4/8 w - - 0 1",
    "ans": [
     "Kf4"
    ]
   }
  ]
 },
 {
  "id": "t2_15",
  "sec": "Endshpil",
  "t": "Piyoda endshpili",
  "goal": "Faqat shoh va piyodalar qolganda yutadigan yurishni topishni o'rganasiz.",
  "text": "<p>Piyoda endshpilida <b>har yurish hal qiladi</b>. Avval sanang: kim tezroq farzin bo'ladi, raqib shohi o'tgan piyodangizni ushlay oladimi?</p><p>Shoh endi kuchli dona: uni oldinga olib chiqing. Shoshib piyoda yurmang, piyoda orqaga qaytmaydi.</p>",
  "ic": "pawn black",
  "test": [
   {
    "k": "choice",
    "q": "Piyoda endshpilida shohni qanday ishlatasiz?",
    "opts": [
     "Oldinga, piyodalarga olib chiqaman",
     "Burchakka yashiraman",
     "Joyidan qimirlatmayman"
    ],
    "a": 0
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/5k2/6p1/8/5Kp1/7P/8/8 b - - 0 69",
    "ans": [
     "gxh3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "5k2/7P/8/p3p3/4P3/3K4/8/8 b - - 0 62",
    "ans": [
     "Kg7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/3k4/7p/1p5P/7P/2K5/8 b - - 2 59",
    "ans": [
     "Ke5"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "5k2/8/3p4/8/6P1/2p2K2/7P/8 b - - 1 61",
    "ans": [
     "c2"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/8/k7/P6p/5p2/8/6K1 b - - 1 57",
    "ans": [
     "h3"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/8/6kp/8/2K4P/8/8 b - - 3 64",
    "ans": [
     "Kh4"
    ]
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/P7/3k1p2/8/2K5/8/8 w - - 4 72",
    "ans": [
     "a7"
    ]
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Yutadigan yagona yurishni toping.",
    "fen": "8/8/5p2/1k5P/8/Pp4KP/8/8 b - - 0 62",
    "ans": [
     "b2"
    ]
   }
  ]
 },
 {
  "id": "t2_16",
  "sec": "Debyut",
  "t": "Debyutdagi xato",
  "goal": "Partiya boshida raqibning xatosidan foydalanishni o'rganasiz.",
  "text": "<p>Raqibning <b>oxirgi yurishiga</b> qarang. U nimani ochib qo'ydi? Qaysi donasi himoyasiz qoldi? Debyutdagi xatolar ko'pincha shu ikki savol bilan topiladi.</p><p>Urishdan oldin tekshiring: donani olganingizdan keyin raqib sizni qaytarib ura oladimi yoki mat qo'ya oladimi?</p>",
  "ic": "pen",
  "test": [
   {
    "k": "choice",
    "q": "Debyutda raqib yurdi. Birinchi savolingiz qaysi?",
    "opts": [
     "Qachon farzin almashaman?",
     "Nechta piyodam bor?",
     "Bu yurish nimani ochib qo'ydi?"
    ],
    "a": 2
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "rnb1kbnr/pp2p1pp/1q3p2/2pp2N1/8/1P4P1/PBPPPP1P/RN1QKB1R b KQkq - 2 5",
    "ans": [
     "fxg5"
    ],
    "last": "f3g5"
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "rnbqkbnr/1p2pppp/2p5/p2p1Q2/8/1P2P3/P1PP1PPP/RNB1KBNR b KQkq - 1 4",
    "ans": [
     "Bxf5"
    ],
    "last": "h5f5"
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "rnbqkbnr/1p2pp1p/2pp2p1/p7/8/1P6/PBPPPPPP/RN1QKBNR w KQkq - 0 5",
    "ans": [
     "Bxh8"
    ],
    "last": "c7c6"
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "r1b1kbnr/p1qnpppp/8/3p4/3P1B2/8/PPP1PPPP/2RQKBNR b Kkq - 1 6",
    "ans": [
     "Qxf4"
    ],
    "last": "a1c1"
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "r1bqkb1r/1p3ppp/p3p3/3p3Q/Pnp1P3/3B4/NPPP1PPP/R1B1K1NR w KQkq - 0 10",
    "ans": [
     "Nxb4"
    ],
    "last": "d7d5"
   },
   {
    "k": "move",
    "q": "Qoralar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "rn1qkbnr/1pp2ppp/3p4/p3P3/4P1b1/8/PPP2PPP/RNBQKBNR b kq - 2 5",
    "ans": [
     "Bxd1"
    ],
    "last": "d2e1"
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "r2qkb1r/ppp2p1p/3p1np1/4pb2/2P1P2P/3PBN2/PP2QPP1/RN2K2R w KQkq - 2 9",
    "ans": [
     "exf5"
    ],
    "last": "c8f5"
   },
   {
    "k": "move",
    "q": "Oqlar yuradi. Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping.",
    "fen": "rnb1kbnr/ppp1p3/7p/1q3pN1/Q5p1/P2P4/1P2PPPP/RNB1KB1R w KQkq - 2 9",
    "ans": [
     "Qxb5+"
    ],
    "last": "d5b5"
   }
  ]
 }
];
