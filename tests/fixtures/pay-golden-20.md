# Equitensa Pay — ručni kontrolni obračun za 2026.

Ulaz je [pay-golden-20.csv](pay-golden-20.csv). Isti sintetički podaci služe za DE, AT i SI. Provjera se pokreće iz korijena projekta naredbom `node --test tests/pay-golden.test.js tests/pay-archive.test.js tests/api.test.js`.

## Obračun

Prvih deset osoba radi po 1.000 plaćenih sati godišnje, ostali po 2.000. Bruto satnica s bonusom raste od 20 do 39 EUR. Žene imaju parne satnice, muškarci neparne. U nastavku su parovi vrijednosti uvijek redom M, Ž. Razlika u % iznosi 100 × (M − Ž) / M. Zaokruživanje se primjenjuje tek na rezultat. Godišnji iznosi u tabeli izraženi su u EUR.

| Član 9 | Račun po satu | Razlika % | Godišnji račun | Razlika % |
|---|---|---:|---|---:|
| a | 300/10, 290/10 | 3.333333 | 475000/10, 460000/10 | 3.157895 |
| b | 30/10, 18/10 | 40.000000 | 50000/10, 30000/10 | 40.000000 |
| c | (29+31)/2, (28+30)/2 | 3.333333 | (29000+62000)/2, (28000+60000)/2 | 3.296703 |
| d | (2+3)/2, (1+2)/2 | 40.000000 | (3000+4000)/2, (1000+2000)/2 | 57.142857 |

**e** — Bonus je primilo 8/10 muškaraca (80.000000 %) i 6/10 žena (60.000000 %). Nule su u ukupnoj populaciji za b, d i e. Posebna medijana samo primalaca iznosi 3.500000 i 2.500000 po satu te 4000.000000 i 3500.000000 godišnje.

**f** — Poredak je isti na obje osnovice. Granice su cijeli dio od i × N / 4 za i od 0 do 4. Za N=20 udjeli M/Ž u % su 40.000000/60.000000, 60.000000/40.000000, 40.000000/60.000000 i 60.000000/40.000000. Bez reda 20 granice su 0, 4, 9, 14 i 19. Brojevi M/Ž su 2/2, 2/3, 3/2 i 2/3.

**g** — Svaka kategorija ima pet muškaraca i pet žena. Godišnji odnosi jednaki su satnim jer svi u istoj kategoriji imaju isti broj sati.

| Grupa | Prosjek osnovice | Razlika % | Prosjek bonusa | Razlika % | Ukupno, prosjek i medijana | Razlika % | Medijana bonusa | Razlika % |
|---|---|---:|---|---:|---|---:|---|---:|
| A | 115/5, 114/5 | 0.869565 | 10/5, 6/5 | 40.000000 | 25, 24 | 4.000000 | 2, 1 | 50.000000 |
| B | 155/5, 158/5 | -1.935484 | 20/5, 12/5 | 40.000000 | 35, 34 | 2.857143 | 4, 2 | 50.000000 |

Ovo je kontrola algoritma EU-2023-970-Baseline-v1.0. Pravila o nulama, raspodjeli ostatka i zaštiti malih grupa su izabrane postavke proizvoda. Kontrola se poredi s podacima za nadležno tijelo prije zaštite malih grupa. Prikaz u PDF-u koristi kraće procente.

## Arhiva

Prije puštanja servera s PostgreSQL bazom pokrenuti `npm run db:migrate` i čuvati ključ ACCOUNT_ENCRYPTION_KEY za čitanje arhive. Za nove EU izvještaje i zajedničke procjene API vraća X-Report-Id, X-Report-Methodology i X-Report-SHA256. Autorizovani nalog firme koristi GET /api/pay-report-archive/{id} za preuzimanje izvornih bajtova. Brisanjem izvorne godine u postupku zadržavanja podataka uklanjaju se i zavisne arhive. Demo koristi privremenu memoriju.
