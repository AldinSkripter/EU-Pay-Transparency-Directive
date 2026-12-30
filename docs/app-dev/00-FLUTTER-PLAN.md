# Equitensa za iOS i Android · radni spisak za timove

30.12.2026. · Web c74ba7c · Njemačka · DE i EN

Ovaj spisak ima prednost nad novembarskim uputama za tržište, pretplate, pristup i funkcije. Kućice označavaju zadatke koje tim treba demonstrirati na obje platforme. Stanje zasebnog Flutter repozitorija nije provjereno. Priložite svaki postojeći ekran odgovarajućem zadatku prije otvaranja novog.

## P0 · Šta dogovoriti odmah

Jedna aplikacija, jedan korisnički identitet i isti podaci kao na webu. Pay i Finance imaju nezavisne pretplate po firmi. Sve putanje ispod su pod /api na današnjem web backendu. routes.json je inventar, openapi.json opisuje samo dio ruta. Web koristi sesijski kolačić i provjeru Origin. Nativna prijava, /api/v1 i push trenutno nisu dostupni. Nemojte koristiti HR ingest ključeve za mobilnu prijavu.

- [ ] **Backend + Flutter** Dogovoriti staging HTTPS, bundle ID, Android application ID, povratne URL-ove i testne korisnike. Testirati s izmišljenim podacima, bez produkcijskih uplata. Za početak Flutter može koristiti lokalni lažni servis iza istih interfejsa.
- [ ] **Backend** Implementirati i dokumentovati nativnu prijavu preko sistemskog preglednika uz Authorization Code + PKCE S256, provjerene povratne linkove, obnovu i opoziv sesije uređaja. Očuvati web provjere. Vidi MOBILE-CONTRACT.md.
- [ ] **Backend** Isporučiti verzionirani ugovor za login, sesiju, firmu, dozvole, paginaciju, greške i sigurno ponavljanje zahtjeva. Razdvojiti stanje modula od prava korisnika. Uvesti automatizovane testove između dva klijenta.
- [ ] **Flutter** Odvojiti konfiguraciju lokalno/staging/produkcija. Tokeni u Keychain/Keystore. Ne upisivati podatke plata, dokumente, ključeve ni tokene u logove, analitiku ili izvještaje o rušenju. Očistiti privremene datoteke nakon upotrebe i odjave.
- [ ] **Oba tima** Kod promjene firme prekinuti stare zahtjeve i odbaciti zakašnjele odgovore. Osvježiti ekran po ulasku, povratku aplikacije i ručnom osvježavanju. Kod 401 obnoviti sesiju ili zatražiti prijavu, 402 prikazati uslov paketa, 403 odbiti pristup, 409 sačuvati lokalni unos i ponuditi ponovno učitavanje, 429 poštovati odgodu. Bez automatskog ponavljanja kupovine, izdavanja ili slanja nakon nepoznatog ishoda.

## P1 · Zajednički ekrani i pretplate

- [ ] **A01** Uvod, odabir Pay ili Finance, njemački i engleski, Njemačka kao jedino tržište registracije. Država kupca na računu bira se odvojeno.
- [ ] **A02** Isti birač paketa u oba modula, mobilni donji panel, cijena, broj mjesta, trajanje, uključene funkcije. Promjena izbora čuva sva polja. Finance se može izabrati bez Pay paketa.
- [ ] **A03** Registracija firme u dva koraka, kontakt, e-mail, lozinka, adresa, potpisnik, objavljeni dokumenti i izričita saglasnost. GET /contracts/DE mora vratiti verziju i dokumente. Uz POST /auth/register priložiti legalVersion, legalAccepted, street, postal, city, signer. Za Finance npr. {"finance":{"plan":"finance_pro","cycle":"annual"}}. Zadržati izbor kroz potvrdu e-maila, ponovljeno slanje i povratak u aplikaciju. Isteklu verziju ugovora ponovo prikazati.
- [ ] **A04** Prijava, zaboravljena lozinka, reset, Google kad je omogućen, TOTP s uputama i ručnim ključem za isti telefon, kodovi za oporavak i odjava. Uvažiti MFA_REQUIRED. Web reference /auth/* i /me.
- [ ] **A05** Isti logo, birač modula, aktivna firma, uloga, korisnički profil i jasna odjava. Logo firme preko /company/brand. Prikazati zaključan modul bez pristupa podacima. Razlikovati vlasnika i pozvanog člana bez vlastite pretplate.
- [ ] **A06** Pregled aktivne pretplate, idućeg obračuna, otkaza, neplaćenih računa, tolerancije i arhive PDF/XML preko /billing, /finance/contract i /subscription-invoices. Ne otključavati prava na osnovu povratnog URL-a. Uvažiti privremeni ručni pristup bez obnove. Admin panel vlasnika platforme ostaje na webu.
- [ ] **A07** Za prvo mobilno izdanje planirati pristup postojećim računima. Prije ugradnje kupovine, vanjskog linka ili izmjena koje stvaraju naplatu dogovoriti distribuciju i pregledati pravila obje trgovine. Web checkout nije spreman mobilni tok plaćanja. Stripe tajne i webhookovi ostaju na serveru.

### Katalog za provjeru prikaza

| Pay ID | Zaposleni | EUR godišnje unaprijed | Korisnici |
|---|---:|---:|---:|
| starter | do 99 | 790 | 2 |
| prepare | 100–149 | 3.490 | 5 |
| growth | 150–249 | 6.490 | 10 |
| scale | 250–999 | 9.890 | bez paketnog limita |
| enterprise | od 1.000 | 15.890 | bez paketnog limita |

Pay nema mjesečnu naplatu. Prikaz mjesečnog ekvivalenta je informativan. Broj zaposlenih i dozvole potvrđuje server. Scale i Enterprise omogućuju upravljanje drugim firmama uz zasebnu naplatu svake firme.

| Finance ID | EUR mjesečno | EUR godišnje | Mjesta | Prava |
|---|---:|---:|---:|---|
| finance_start | 7,99 | 95,88 | 1 fiksno | Rechnungen, ponude, kontakti, artikli, dizajn |
| finance_business | 19,99 | 239,88 | 2 | prethodno, troškovi, skeniranje, banka, knjigovodstvene veze |
| finance_pro | 29,99 | 359,88 | 3 | prethodno i ponavljajući računi |

Najmanje 12 mjeseci. Business i Pro dodatno mjesto 6,99 EUR mjesečno. Koristiti /finance/quote uz plan, paidSeats, interval (monthly ili annual). Registracija koristi cycle. Finance iznosi su u centima, Pay katalog iznad u eurima. Ne preračunavati cijenu iz zaokruženog mjesečnog ekvivalenta.

## P1 · Finance, prvi korisni tok na telefonu

- [ ] **F01** /finance, /finance-spaces i /finance/team. Pregled naplaćenih iznosa, otvorenih stavki, troškova i nacrta. Za tuđu odobrenu firmu koristiti workspace iz liste. Podržati editor i accountant. Člana ne slati na kupovinu samo zato što njegova vlastita firma nema paket.
- [ ] **F02** /finance/settings, kontakti i artikli. Podaci izdavaoca, banka, logo i predlošci. Kupac može imati drugu ISO državu, poslovni ili javni status i VAT ID. Porezni izbor tražiti preko /finance/tax-options. Pogledati INVOICE-SYSTEM.md.
- [ ] **F03** Nacrt ponude ili računa, redovi, količina, jedinica, cijena, rabat, porezni tretman, datumi, reference, napomene, pregled i čuvanje. Decimalne ulaze slati kao stringove. Koristiti rezultate /finance/preview i revision iz zadnjeg stanja. Broj dodjeljuje server.
- [ ] **F04** Provjera prije izdavanja, pregled PDF-a i QR, potvrda, izdavanje, ZUGFeRD ili XRechnung prema /finance/einvoice-capabilities. Za /finance/documents/:id/issue poslati stabilan requestKey za isti pokušaj. Nakon prekida provjeriti stanje prije ponavljanja. Preuzeti originale, PDF/XML, ZIP i dijeliti sistemskim menijem.
- [ ] **F05** Kamera, galerija i datoteke za Business i Pro. Dozvole, rotacija, izrez, ponavljanje, HEIC u JPEG, PDF/slika/XML prema RECEIPT-CAPTURE.md. /finance/receipt-scan → ručna provjera dobavljača, datuma, iznosa, duplikata → /finance/receipt-import uz reviewed, attachment i revision. Do 10.000.000 bajtova, PDF do 20 stranica. Bez tihog spremanja OCR rezultata.

## P2 · Ostatak Finance modula

- [ ] **F06** Document Studio, spremljeni dizajni, boje, tipografija, položaj loga i QR-a, naslov, kolone, tekstovi i podnožje. Prikaz dokumenta uporediti sa serverskim PDF-om. Ne graditi drugi generator.
- [ ] **F07** Uređivanje nacrta, kopiranje, status ponude, pretvaranje u račun, storno uz original, evidencija djelimične i pune uplate. Otvorene stavke i CSV. Izdati dokument ne prepisivati.
- [ ] **F08** Razlikovati neposlani email-draft, sistemsko dijeljenje, ručno evidentiranu dostavu i SMTP /send. Status pending, unknown ili accepted. Provjereni retry prema FINANCE-RELEASE.md. Podsjetnici i preuzimanje priloga.
- [ ] **F09** Troškovi, prilozi, bankovni CSV, pregled prije uvoza, povezivanje transakcija i provjera duplikata. Bankovni feed prikazati prema capabilities.bankFeed. Pro serije, pregled rasporeda, pauza, nastavak i ponovna potvrda nakon promjene podataka.
- [ ] **F10** Izvoz CSV, arhiva i DATEV s mapiranjem konta. /finance/accounting za Lexware Office, sevDesk, BuchhaltungsButler i Candis prema dostupnim akcijama. Candis koristi slanje u primljeni sandučić. Bez obećanja direktne porezne prijave.
- [ ] **F11** Prikaz zakazane promjene, broja zauzetih mjesta i datuma prestanka. Za odobreni kanal upravljanja slijediti FINANCE-RELEASE.md. Provjeriti da smanjenje ne izbacuje aktivne članove.

## P2 · Pay

- [ ] **P01** /pay-office/spaces, /pay-office/team, /pay-office/partner. Dozvoljeni kontekst preko X-Pay-Company. Uloge admin, hr, reader, entity, partner. Čitaocu dati samo odobreni sadržaj za zaposlene. Izbor godine, stanje izvještaja i naredni korak.
- [ ] **P02** Uvoz CSV, Excel, ODS, XML, JSON, tekst i ZIP prema podržanim formatima. Za DATEV LODAS, Lohn & Gehalt, BMD, PANTHEON, SAP i Workday ponuditi šablone i mapiranje. Ne obećavati da svaki izvorni izvoz ima sve podatke. Pregled lista, zaglavlja i kolona, ručna ispravka i potvrda.
- [ ] **P03** Veliki uvoz do 1 GiB prema PAY-LARGE-UPLOADS.md. Čitati dijelove datoteke bez učitavanja cijele u RAM, slati X-Chunk-SHA256, prikazati napredak, prekinuti i nastaviti, obraditi istek posla. Testirati i prekid mreže.
- [ ] **P04** Godišnji ili mjesečni tok /payroll. Pregled, staging, klasifikacija nepoznatih šifri, sati, osnovica, bonusi, duplikati, pokrivenost mjeseci i završna potvrda. Bez tihog preskakanja redova.
- [ ] **P05** /integrations/direct od Growth za Personio, HiBob, BambooHR, Factorial i Kenjo. Test, sinhronizacija, pregled nepotpunih podataka i brisanje. Odvojiti datotečne šablone, direktne API-je i ulazne serije /integrations/batches.
- [ ] **P06** /analysis, /workflow, /reporting-plan. Prikaz svih sedam grupa, godišnjih i satnih vrijednosti, kategorija, kvartila, nedostupnih poređenja i zaštićenih podataka. Primjenjivati serverski status praga i procjene, bez lokalnog računanja na zaokruženim iznosima.
- [ ] **P07** Kriteriji rada, rasponi plaća, zahtjevi zaposlenih, rokovi i odgovor od Prepare, dokumentovanje razloga, mjera, konsultacija i odobrenja. Simulacija /pay-office/simulation od Growth ne mijenja izvorne plaće.
- [ ] **P08** Izbor primaoca i formata, /reports/:format, dokazi, arhiva, AVV i upravljanje zadržavanjem podataka prema pravima. Preuzeti tačno serverski dokument. Bez ponovne izrade maskiranih iznosa.

## P3 · Uslovi za predaju

| ID | Test na fizičkom iPhoneu i Androidu | Očekivani rezultat |
|---|---|---|
| T01 | Finance bez Pay i Pay bez Finance, zatim oba | Bez pogrešnog checkouta i bez pristupa zaključanom modulu |
| T02 | Promjena paketa tokom registracije i verifikacija e-maila | Izbor i ciklus ostaju sačuvani. Nema terećenja registracijom |
| T03 | Mobilni nacrt → web izmjena → mobilni refresh | Isti ID, novi revision, usklađeni iznosi. Paralelni unos sačuvan kod konflikta |
| T04 | Izdavanje uz prekid mreže i ponovni klik | Jedan broj i jedan original. Bez duplog slanja |
| T05 | Skeniranje i ispravka OCR greške | Trošak i original vidljivi na webu samo ovlaštenoj firmi |
| T06 | Promjena firme, opoziv dozvole i odjava | Nema zaostalih plaća, PDF-ova ili odgovora prethodne firme |
| T07 | Pay referentni skup i 12 mjesečnih uvoza | Web i telefon prikazuju isti rezultat i datoteke. Growth odbija 500 zaposlenih |
| T08 | Demo, dug i istek pretplate | Uvažiti serverske blokade uvoza, izvoza, vodene žigove i rokove |
| T09 | DE/EN, mali ekran, veliki font, čitač ekrana, odbijena kamera | Moguće završiti tok bez preklapanja i uz alternativni unos |
| T10 | Istek sesije, offline, timeout, ponovljeni zahtjevi | Sačuvan unos, bez duplikata i lažne potvrde uspjeha |

Prva demonstracija treba pokriti A01–A05 i F01–F05. Označiti koji pozivi imaju simulirane odgovore. Prije objave ponoviti T01–T10 sa stvarnim staging backendom. Uz svaki rezultat dostaviti verziju aplikacije, platformu, verziju API-ja, korake i anonimizovan dokaz. Push obavijesti i automatska pozadinska sinhronizacija ostaju zaseban razvoj.
