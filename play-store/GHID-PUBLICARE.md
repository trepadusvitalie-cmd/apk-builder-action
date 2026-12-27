# Ironfall 2200 – ghid de publicare pe Google Play

> **Stare (noiembrie 2026):** codul e gata pentru Play: targetSdk 36, Play Billing Library 8, pachetele plătite sunt pornite, versiunea crește singură la fiecare build. **Singurul lucru blocant:** secretele de semnare nu sunt încă puse în GitHub (pasul 1), deci `Ironfall2200.aab` iese nesemnat și Play îl refuză.

## 1. Cheia de semnare (o singură dată)

Cheia de semnare a fost creată în dosarul `play-keys-NU-PUBLICA/`. Dosarul nu este urcat pe GitHub.

- `ironfall-upload.jks`: cheia ta de încărcare. **Păstreaz-o în 2 locuri sigure**, de exemplu pe telefon și pe Google Drive.
- `IRONFALL_KEYSTORE_PASSWORD.txt`: parola cheii.
- `IRONFALL_KEYSTORE_BASE64.txt`: cheia transformată în text, ca s-o poți pune pe GitHub.

Adaugă două secrete în GitHub:

1. Deschide repository-ul pe GitHub.
2. Intră în **Settings → Secrets and variables → Actions → New repository secret**.
3. Adaugă primul secret:
   - nume: `IRONFALL_KEYSTORE_BASE64`
   - valoare: tot textul din `IRONFALL_KEYSTORE_BASE64.txt`
4. Adaugă al doilea secret:
   - nume: `IRONFALL_KEYSTORE_PASSWORD`
   - valoare: textul din `IRONFALL_KEYSTORE_PASSWORD.txt`

După asta, fiecare build produce `Ironfall2200.aab` semnat. Îl găsești în pagina Release `ironfall-latest`, lângă APK. Numărul versiunii (versionCode) crește singur la fiecare build.

## 2. Politica de confidențialitate

1. Fișierul `server/ironfall/privacy.html` e urcat în dosarul principal al site-ului (httpdocs) — făcut.
2. Adresa paginii: `https://easofty.com/privacy.html`
3. Pune această adresă în Play Console: **Policy → App content → Privacy policy**.

## 3. Play Console – aplicație nouă

- **Nume:** Ironfall 2200
- **Limba implicită:** Română (adaugă și engleza).
- **Tip:** Joc, Gratuit (cu cumpărături în aplicație).
- **Categorie:** Strategie.

### Descriere scurtă (max 80 de caractere)

- RO: Strategie în timp real: construiește baza, proiectează tancuri, cucerește cetatea.
- EN: Real-time strategy: build your base, design tanks and storm the enemy citadel.

### Descriere completă (RO)

Ironfall 2200 este un joc de strategie în timp real, într-un viitor pustiit.

- Campanie cu 5 misiuni, de la primele avanposturi până la Cetatea din centrul continentului, cu salvarea jocului.
- Construiești generatoare pe sondele de petrol, fabrici și laboratoare.
- În laboratoare cercetezi 100 de tehnologii: tunuri, rachete, lasere, artilerie și apărare antiaeriană.
- În atelierul de proiectare îți faci propriile tancuri: alegi șasiul, propulsia și arma.
- Dai ordine unităților: patrulare, retragere la reparat, țintire liberă sau ținerea poziției.
- Ataci inelele de forturi inamice până la cetatea din centrul hărții.
- Ai 4 mărimi de hartă și generator de hărți noi.
- Poți juca cooperativ cu până la 4 prieteni, prin codul camerei.
- Fără reclame și fără cont. Pachete opționale de tehnologii avansate.

### Full description (EN)

Ironfall 2200 is a real-time strategy game set in a ruined future.

- A 5-mission campaign, from the first outposts to the Citadel at the heart of the continent, with saved games.
- Build generators on oil wells, factories and research labs.
- Research 100 technologies: cannons, rockets, lasers, artillery and anti-air defences.
- Design your own vehicles in the designer: chassis, propulsion and weapon.
- Command your units with patrol, retreat-to-repair, fire-at-will and hold-position orders.
- Break through the rings of enemy forts to reach the central citadel.
- Choose from four map sizes or generate new maps.
- Play co-op with up to 4 friends using a room code.
- No ads, no account. Optional advanced technology packs.

### Описание (RU)

Ironfall 2200 — стратегия в реальном времени в разрушенном будущем.

- Кампания из 5 миссий: от первых аванпостов до Цитадели в центре континента, с сохранением игры.
- Стройте генераторы на нефтяных скважинах, заводы и лаборатории.
- Исследуйте 100 технологий: пушки, ракеты, лазеры, артиллерию и ПВО.
- Создавайте свою технику в конструкторе: шасси, ход и оружие.
- Отдавайте приказы: патрулирование, отход на ремонт, свободный огонь или удержание позиции.
- 4 размера карты и генератор новых карт.
- Кооператив до 4 друзей по коду комнаты.
- Без рекламы и без аккаунта. Дополнительные пакеты технологий.

Краткое описание: Стратегия в реальном времени: стройте базу, создавайте танки, штурмуйте цитадель.

### Grafică (în dosarul `play-store/`)

- Pictogramă 512×512: `icon-512.png`
- Imagine prezentare 1024×500: `feature-graphic-1024x500.png`
- Capturi de ecran pentru telefon: `screenshot-1-menu.png` … `screenshot-5-campaign.png` (1920×1080), refăcute cu grafica actuală

## 4. Formulare din App content

- **Ads:** Nu conține reclame.
- **App access:** Toate funcțiile sunt disponibile fără restricții.
- **Target audience:** 13+ sau 16+. Dacă alegi sub 13 ani, se aplică regulile pentru copii.
- **Content rating (IARC):** Joc de strategie.
  - Violență: da, violență fantastică sau nerealistă între vehicule, fără sânge și fără oameni vizibili.
  - Fără conținut sexual, limbaj vulgar, droguri sau jocuri de noroc.
  - Interacțiune între utilizatori: da. În camera multiplayer există un chat text scurt înainte de luptă, de maximum 120 de caractere pe mesaj, doar între jucătorii cu același cod de cameră.
- **Data safety:**
  - Colectează date? Da, doar pentru multiplayer:
    - numele de comandant (Personal info → Name, opțional);
    - mesajele din chatul camerei (Messages → Other in-app messages);
    - datele din joc (App activity → Other actions).
  - Datele nu sunt partajate cu terți.
  - Sunt criptate în tranzit (HTTPS).
  - Se șterg automat după 3 ore.
  - Utilizatorul nu poate cere ștergerea, pentru că datele nu sunt legate de un cont.
- **Government app:** Nu.
- **Financial features:** Nu.
- **Health:** Nu.

## 5. Testare obligatorie (conturi personale noi)

Conturile personale de dezvoltator create după noiembrie 2023 trebuie să facă un **test închis**:

- cu cel puțin **12 testeri**;
- timp de **14 zile la rând**;
- abia apoi poți cere acces la Production.

Pași:

1. Mergi la **Testing → Closed testing → Create track**.
2. Urcă `Ironfall2200.aab`.
3. Adaugă e-mailurile testerilor.

## 6. Drepturi de autor – verificat

- Numele „Ironfall 2200”, modelele 3D, pictogramele și sunetele sunt create în cod, pentru acest joc.
- Nu se folosesc nume, logo-uri sau grafică din alte jocuri sau mărci.
- Singura bibliotecă externă este three.js (licență MIT). Licența ei este inclusă în `three-LICENSE.txt`.

## 7. Cumpărături în aplicație (pachetele de cercetare de 2 $)

Jocul are 3 pachete plătite, fiecare cu o singură plată, pentru totdeauna:

| ID produs (scrie-l exact așa) | Nume | Ce deblochează |
|---|---|---|
| `pack_air` | Aviație avansată | Aeronave VTOL, bombe aeriene, bombe incendiare, bombă grea |
| `pack_artillery` | Artilerie cu bătaie lungă | Obuzier greu, lansator plasmă, rachetă balistică |
| `pack_missiles` | Rachete cu bătaie lungă | Rachete Săgeată, Rachetă Orizont, siloz de rachete balistice |

Pași în Play Console:

1. Completează **Setup → Payments profile**: nume, adresă, IBAN, date fiscale. Fără el nu poți vinde.
2. Urcă întâi un AAB, de exemplu pe un test intern. Butonul pentru produse apare abia după asta.
3. Intră la **Monetize → Products → In-app products → Create product** și creează produsele:
   - pentru fiecare dintre cele 3, ID-ul exact din tabel;
   - numele și descrierea;
   - prețul 2,00 USD (Google calculează singur prețul în alte monede);
   - **Activate**.
4. La **Setup → License testing** adaugă e-mailul tău. Așa poți cumpăra de test, fără să plătești.

În joc, pachetele apar în laborator cu 🔒 și preț. Prețul afișat vine direct din Google Play.

**Data safety:** plata e procesată de Google Play. Jocul nu primește și nu păstrează date de card. La „Financial info” poți răspunde că jocul nu colectează astfel de date.
