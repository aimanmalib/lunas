<p align="center"><img src="brand/logo.svg" width="96" height="96" alt="Lunas"></p>

<h1 align="center">Lunas (Tidak rasmi)</h1>

<p align="center"><a href="https://github.com/aimanmalib/lunas/actions/workflows/ci.yml"><img src="https://github.com/aimanmalib/lunas/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://github.com/aimanmalib/lunas/releases/latest"><img src="https://img.shields.io/github/v/release/aimanmalib/lunas" alt="Keluaran terkini"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Lesen: MIT"></a></p>

<p align="center"><b>Nampak <code>PAID</code> di cermin mata. Mata kekal pada pelanggan.</b> · <i>See <code>PAID</code> in your glasses. Keep your eyes on the customer.</i><br>
<a href="https://youtu.be/JsDefaTcSno"><b>&#9654;&#xFE0E; video demo, 2 min 12 s</b></a> · <a href="https://lunas.sasateguh.com/ms/">cuba dalam pelayar</a> · <a href="https://t.me/lunas_pay_bot">bot Telegram</a> · <a href="#untuk-juri-dua-minit">untuk juri: dua minit</a> · <a href="docs/deck.pdf">slaid, 9</a> · <a href="docs/measured.md">ukuran</a> · <a href="CHANGELOG.md">log perubahan</a> · <a href="README.md">English</a> · Dibina di Malaysia oleh <a href="https://aimanmalib.com">Aiman Malib</a> · <a href="https://sasateguh.com">Sasa Teguh</a></p>

<p align="center">30 daripada 30 bayaran di TON testnet menukar kanta ke <code>PAID</code>, median 2.7 s selepas TON Center menerima pindahan. 12 daripada 12 amaun dan 18 daripada 18 pesanan yang disebut (“two teh tarik”) memberi amaun yang betul. Sembang Telegram yang dipasangkan menerima resit 0.22 s selepas <code>PAID</code> (<a href="docs/measured.md">ukuran</a>).</p>

<p align="center"><img src="docs/images/lens-flow.gif" width="410" alt="Ketik, ketik: kanta Lunas dalam simulator Even Hub dari skrin sedia ke senarai pratetap, membuka caj 0.02 test GRAM dengan kod dan kiraan detik, kemudian PAID bertulisan besar"> <img src="docs/images/lens-order.gif" width="410" alt="Atau sebut pesanan: kanta memaparkan Listening, kemudian Charge 0.06 test GRAM? dengan 2 x Teh tarik di bawahnya dan tap yes, kemudian menunggu 0.06 test GRAM, kemudian PAID"></p>
<p align="center"><sub>Kiri: ketik, ketik (simulator Even Hub). Kanan: tahan dan sebut “two teh tarik”; kanta menamakan pesanan, kemudian satu ketik untuk sahkan (pratonton pelayar; mikrofonnya memainkan suara rakaman; masa menunggu dipendekkan). Kedua-duanya berakhir dengan <code>PAID</code> dari pindahan TON testnet sebenar.</sub></p>

Lunas ialah apl cermin mata untuk Even Realities G2, bersama pelayan kecil, halaman bayar dan bot Telegram. Penjual
mencaj amaun dengan dua ketik pada cermin mata. Pelanggan membayar dari dompet TON. Bila pindahan muktamad di TON testnet,
kanta memaparkan `PAID`, dan penjual tidak perlu menunduk melihat telefon. Sembang Telegram yang dipasangkan menerima resit
untuk setiap jualan.

**Apa yang Lunas buat yang Even AI tak boleh:** Even AI menjawab apa yang anda tanya; ia tidak memerhati dompet kedai.
Lunas memerhati rantaian TON untuk bayaran yang membawa kod caj ini dan memaparkan `PAID` hanya bila pindahan itu muktamad.

Dibina untuk Heads Up: Even Realities Hackathon: Trek 02 (Crypto and DeFi, Gram Wallet) dan Trek 01 (Messaging and News,
Telegram).

> **Tidak rasmi.** Lunas tidak bergabung dengan Even Realities, Telegram, Gram Wallet atau TON.
>
> Amaun testnet sengaja kecil. Tiada dana mainnet bergerak di sini.

## Untuk juri: dua minit

1. Buka pratonton pelayar: https://lunas.sasateguh.com/preview/. Ia melukis kanta dan menjalankan kedai demo di TON testnet.
2. Ketik dua kali pada butang pad sentuh di bawah kanta. `READY` membuka senarai pratetap, dan ketik kedua membuka caj:
   kanta memaparkan amaun, kod empat aksara dan kiraan detik.
3. Terus perhati kanta: kira-kira 3 s kemudian pelanggan demo membayar sendiri (Auto-pay, hidup secara lalai; nyahtanda untuk
   menekan "Simulate a customer (testnet)" sendiri). Pindahan testnet sebenar yang membawa kod itu sampai ke kedai dan kanta bertukar `PAID`.
4. Suara: tekan "Say amount" dan sebut "two teh tarik" (atau "five cents"); pelayar meminta mikrofon. Kanta bertanya
   "Charge 0.06 test GRAM?" dengan "2 x Teh tarik" di bawahnya, dan satu ketik membuka caj.
5. Telegram: tekan Pair shop di bawah "Glasses menu", hantar `/pair <kod>` kepada [@lunas_pay_bot](https://t.me/lunas_pay_bot),
   dan caj sekali lagi. Resit untuk `PAID` itu tiba dalam sembang. `/delete` membuang kedai.
6. [Video 2 min 12 s](https://youtu.be/JsDefaTcSno) (juga di [laman demo](https://lunas.sasateguh.com/ms/#video-title) dan [Google Drive](https://drive.google.com/file/d/1s5cjoMZsbZt5G_K_9nXqj1l37--9pMUQ/view?usp=sharing)) menunjukkan gelung yang sama dengan Gram Wallet sebagai dompet pelanggan, pesanan suara dan resit Telegram.

## Baca dan tulis pada kanta

Setiap tindakan ialah ketik pada pad sentuh G2 atau cincin R1 (kedua-duanya menghantar peristiwa yang sama), dan pilihan
lalai ialah jualan terakhir anda: amaun terakhir dijual tersenarai dahulu, jadi jualan berulang = ketik, ketik. Untuk amaun yang
bukan pratetap, **tahan dan sebut amaun** dalam bahasa Inggeris: "five cents", "zero point zero five". Kanta bertanya "Charge
0.05 test GRAM?". Atau **sebut pesanan**: "two teh tarik" bertanya "Charge 0.06 test GRAM?" dengan "2 x Teh tarik" di bawahnya,
harga dari menu kedai sendiri ([ADR-0048](docs/decisions/0048-voice-orders-by-item-name.md)). Satu ketik membuka caj; tiada caj
tanpa ketik itu. Pertuturan ke teks berjalan di pelayan Lunas (faster-whisper, tiada perkhidmatan awan, pembayangnya menamakan
menu kedai), dan tatabahasa tetap membaca amaun atau pesanan, jadi tiada model sembang menentukan wang.

<p align="center"><img src="docs/images/lens-states.png" width="760" alt="Empat bingkai kanta dari simulator Even Hub: skrin sedia dengan kedai dan jumlah hari ini, senarai pratetap dengan Kopi O dipilih, menunggu 0.02 test GRAM dengan kod dan kiraan detik, dan PAID bertulisan besar bersama pembayar"></p>

| Skrin | Ketik | Dwi-ketik | Tatal | Tahan |
|---|---|---|---|---|
| `READY` | buka senarai pratetap | dialog keluar | – | sebut amaun atau pesanan |
| Senarai pratetap | caj amaun dipilih ("Say amount" mendengar) | kembali ke `READY` | gerak pilihan | – |
| Mendengar | – | henti, kembali ke `READY` | – | lepas menamatkan rakaman |
| Charge 0.05? | buka caj | kembali ke `READY` | tidak: kembali ke `READY` | – |
| `WAITING` | – | tanya batal | – | – |
| Batal? | batalkan caj | terus menunggu | – | – |
| Bayaran kurang | kembali ke `WAITING` | tanya batal | – | – |
| `PAID`, luput, diterima | kembali ke `READY` | – | – | – |

Dua ketik dari `READY` membuka caj: 5 daripada 5 dalam simulator, 154 hingga 344 ms dari ketik kedua ke skrin caj. Tanpa
bercakap, kerana penjual biasanya sedang berbual dengan pelanggan. Bayaran separa memaparkan baki, bayaran lewat tidak pernah
`PAID`, dan bila indeks testnet ketinggalan kanta memberitahunya dan tidak meneka.

## Telegram

G2 memaparkan satu apl pada satu masa, dan apl yang tidak dibuka tidak boleh memaparkan apa-apa. Jadi kanta ialah saluran
pertama dan Telegram saluran kedua, dalam satu aliran bersama bayaran:

- **Pasang.** Pair shop pada cermin mata memaparkan kod 6 digit. `/pair <kod>` dalam [@lunas_pay_bot](https://t.me/lunas_pay_bot)
  memautkan sembang itu kepada kedai. Kod berfungsi sekali, luput, dan tekaan dihadkan bagi setiap sembang (ujian dalam
  [`server/src/tg/bot.test.ts`](server/src/tg/bot.test.ts)).
- **Resit.** Setiap `PAID` tiba dalam sembang dengan amaun, kod, pembayar dan pautan ke pindahan testnet. Bila tiada apl cermin
  mata dibuka untuk kedai itu, resit bermula dengan "Glasses app closed", jadi jualan tidak terlepas semasa telefon menjeda apl
  cermin mata.
- **Bayar dalam Telegram.** Pautan kedai `t.me/lunas_pay_bot?start=shop_<id>` memberi kad kedai dengan butang Pay yang membuka
  halaman bayar sebagai Mini App. Di dalam Telegram halaman itu menawarkan Pay with wallet (TON Connect) sahaja; butang dompet
  demo tidak pernah dipaparkan di situ. Pelayan menyemak data pelancaran Mini App yang ditandatangani sebelum memasangkan sembang
  dari Mini App. Diukur: 3 daripada 3 bayaran TON Connect dari halaman itu mencapai `PAID`, setiap satu diikuti resitnya dalam
  sembang.
- **Keluar.** `/delete` membuang kedai, caj dan bayarannya.

Diukur dalam sembang sebenar, dengan id mesej: blok `telegram` dalam [`docs/measured.md`](docs/measured.md). Kod:
`server/src/tg`, [ADR-0025](docs/decisions/0025-bot-and-pairing.md) dan
[ADR-0042](docs/decisions/0042-telegram-back-in-the-entry.md).

<p align="center"><img src="docs/screens/telegram-mini-app.png" width="280" alt="Halaman bayar Lunas dibuka sebagai Mini App Telegram pada saiz iPhone 13: Pay Kopi Demo, 0.02 test GRAM, kod bayaran, kiraan detik dan satu butang Pay with wallet"></p>
<p align="center"><sub>Halaman bayar dimuat dengan data pelancaran yang Telegram tandatangani untuk butang Pay kad kedai (WebKit, saiz iPhone 13).</sub></p>

## Masalah

Penjual menghulur kopi, kemudian menunduk: angkat telefon, buka dompet, cari bayaran, angkat muka semula. Pelanggan
menunggu dan barisan memanjang. Tangkapan skrin bertulis "sent" tidak membuktikan apa-apa.

Kedai sudah membayar untuk menyelesaikan detik ini tanpa skrin. Di Malaysia, Touch 'n Go melancarkan TNG Soundbox pada
Disember 2022: ia memainkan klip audio yang mengumumkan amaun dan sumber bayaran, dan peranti sahaja berharga RM59.50
([SoyaCincau, 20 Dis 2022](https://soyacincau.com/2022/12/20/tng-soundbox-alert-audio-merchant-payment-qr-ewallet/)).
Di India, Paytm menggambarkan pengesahan bayaran segera yang didengar melalui peranti Soundbox di kedai harian
([blog Paytm](https://paytm.com/blog/payments/how-paytm-pioneered-mobile-payments-qr-and-soundbox-in-india/)). Pembesar
suara berkesan, tetapi semua orang dalam barisan mendengar jualan anda. Cermin mata hanya memberitahu penjual.

## Untuk siapa

Orang yang menjual bersemuka dan dibayar melalui dompet TON: kaunter kopi, gerai pasar, reruai acara, tutor. Kedai demo
berada di Malaysia, jadi ia menjual Kopi O dan Teh Tarik.

## Cuba

| Cara | Apa yang perlu | Rantaian | Apa yang anda nampak |
|---|---|---|---|
| Pratonton pelayar: https://lunas.sasateguh.com/preview/ | Pelayar | TON testnet | Bingkai kanta dilukis dalam pelayar, kedai demo dan halaman bayarnya. Ketik dua kali untuk mencaj; kira-kira 3 s kemudian pelanggan demo membayar sendiri (Auto-pay, atau tekan "Simulate a customer (testnet)" bila ia dimatikan), dan pindahan testnet sebenar menukar kanta ke `PAID`. |
| Simulator Even Hub: `npx @evenrealities/evenhub-simulator https://lunas.sasateguh.com/g2/` | Node 22 | TON testnet | Apl cermin mata itu sendiri dalam simulator Even |
| Telegram: [@lunas_pay_bot](https://t.me/lunas_pay_bot) | Akaun Telegram | TON testnet | Dalam pratonton pelayar, tekan Pair shop di bawah "Glasses menu" dan hantar `/pair <kod>` kepada bot. Setiap `PAID` selepas itu tiba dalam sembang sebagai resit. `/delete` membuang kedai. |
| Mesin anda: `demo/run.sh` | Docker | Rantaian tiruan luar talian | Halaman dan apl yang sama di `http://localhost:8787`; setiap PAID berlabel `SIMULATED` |

Satu arahan dari klon baharu:

```sh
git clone https://github.com/aimanmalib/lunas && cd lunas && demo/run.sh
# kemudian buka http://localhost:8787/preview/ ; hentikan dengan: demo/run.sh stop
```

Untuk cermin mata G2 sebenar: `lunas.ehpk` dilampirkan pada [keluaran terkini](https://github.com/aimanmalib/lunas/releases/latest)
(`scripts/evenhub.sh pack` membinanya), dan `docs/qr-g2.png` mengekod `https://lunas.sasateguh.com/g2/` untuk imbasan QR
pembangun dalam apl Even. Kedua-duanya belum dicuba pada perkakasan (lihat Had).

## Cara ia berfungsi

```
Even G2 ⇄ Even app (WebView)  apps/g2  ──HTTPS + SSE──┐        ┌── apps/web  /p/<shop>  telefon pelanggan (pelayar atau Telegram)
                                                      ▼        ▼
                                  server (Node 22, Fastify, SQLite) ──► Telegram Bot API (@lunas_pay_bot)
                                                      │
                                                      └──► TON Center API v3, testnet
```

1. **Sedia.** Penjual mengetik pada `READY` dan mengetik pratetap. Pelayan membuka caj dengan kod empat aksara.
2. **Bayar.** Kanta memaparkan amaun, kod dan kiraan detik. Pelanggan membuka halaman bayar (QR, pautan atau bot) dan
   halaman itu meminta dompetnya, melalui TON Connect, menghantar pindahan ke alamat kedai dengan kod sebagai komen. Mana-mana
   dompet juga boleh membayar dengan menaip alamat, amaun dan kod sendiri.
3. **Padan.** Pelayan membaca TON testnet. Hanya pindahan muktamad ke alamat kedai, dengan kod itu tepat dan sekurang-kurangnya
   amaun penuh, menjadikan caj `PAID`. Kurang = baki dipaparkan dan caj kekal belum dibayar. Pindahan selepas luput direkod
   lewat dan tidak pernah memaparkan `PAID`.
4. **Beritahu.** Kanta memaparkan `PAID` bertulisan besar, kemudian kembali ke `READY`. Sembang Telegram yang dipasangkan
   menerima resit.

Lanjut dalam [`docs/architecture.md`](docs/architecture.md) (Inggeris).

## Apa yang kami ukur

Setiap angka di sini dari [`docs/measured.md`](docs/measured.md); setiap blok di situ ditulis oleh skrip yang dinamakannya.

- **Gelung teras di TON testnet:** 30 daripada 30 bayaran demo mencapai `PAID`. Median 2.7 s, persentil ke-90 3.3 s, dari
  TON Center menerima pindahan bertandatangan hingga peristiwa `paid`. Masa ini, dan masa Gram Wallet di bawah, terpakai bila
  indeks testnet TON Center semasa.
- **Gram Wallet sendiri:** 3 daripada 3 bayaran dari Gram Wallet web mod testnet mencapai `PAID` (7.2, 3.1 dan 4.4 s). Ia
  melalui skrin Send dengan kod sebagai komen, bukan TON Connect: binaan web tiada pintu TON Connect
  ([ADR-0026](docs/decisions/0026-gram-wallet-web-send-screen.md)).
- **TON Connect dari dompet pelayar:** 3 daripada 3 bayaran dari Keeper Web (akaun testnet yang memegang dompet demo pelanggan
  yang sama) mencapai `PAID` melalui TON Connect dari halaman bayar (5.9, 7.6 dan 5.7 s dari Confirm dalam dompet). Gram Wallet
  melalui TON Connect belum diukur ([ADR-0039](docs/decisions/0039-ton-connect-measured-with-keeper-web.md)).
- **Suara:** 12 daripada 12 amaun yang disebut memberi amaun yang betul melalui laluan suara dihos (klip teks-ke-suara dalam
  tiga suara, median 1364 ms setiap permintaan), dan dalam pratonton pelayar "five cents" yang disebut bergerak dari Say amount
  ke `CONFIRM` ke `PAID` 3 daripada 3 kali di testnet (H5 dan blok voice-preview).
- **Pesanan dengan suara:** 18 daripada 18 pesanan yang disebut ("two teh tarik", "a kopi o please", "three teh tarik") memberi
  barang, bilangan dan amaun yang betul, 0 salah, median 1437 ms, dengan tiga suara yang tidak dipakai semasa membinanya, satu
  daripadanya klon suara saya sendiri (H5b). Dalam pratonton pelayar "two teh tarik" menunjukkan "2 x Teh tarik" di bawah 0.06
  pada `CONFIRM` dan dibayar 3 daripada 3 kali di testnet (blok voice-order).
- **Telegram dalam sembang sebenar:** `/pair` dengan kod cermin mata memautkan sembang; resit tiba 0.22 s selepas `PAID` sampai
  ke strim cermin mata; dengan apl cermin mata ditutup resit bermula "Glasses app closed"; data pelancaran Mini App yang
  ditandatangani Telegram diterima, dan ditolak bila diubah.
- **Bayaran Mini App Telegram:** 3 daripada 3 bayaran TON Connect dari halaman bayar yang dibuka dengan data pelancaran
  ditandatangani Telegram mencapai `PAID` (4.6, 4.8 dan 4.2 s dari Confirm dalam Keeper Web, testnet), dan setiap resit tiba
  dalam sembang.
- **Keadaan bayaran di testnet:** 5 daripada 5 kes berkelakuan seperti spesifikasi (tepat, kurang lalu baki, kod salah,
  dibayar dua kali, selepas luput), setiap satu berpautan transaksi.
- **Bila indeks ketinggalan:** pada 26 Nov indeks testnet TON Center ketinggalan beberapa minit. Enam bayaran dilihat 84 hingga
  253 s selepas mendarat, dan dua yang dibayar tepat masa tidak pernah menunjukkan `PAID` kerana caj sudah ditutup. Sejak itu caj
  ditutup ikut masa rantaian, kanta dan halaman bayar memberitahu rangkaian lewat, dan pelayan membaca sumber TON Center kedua
  semasa indeks ketinggalan.
- **Tiada `PAID` palsu:** 1,760 kes sifat pemadan, 0 `PAID` palsu, 0 terlepas.
- **Kanta:** apl dihos boot dalam simulator Even Hub bersih 3 daripada 3 kali; dua ketik membuka caj 5 daripada 5 kali.
- **Klon baharu:** `demo/run.sh` hidup dan membayar caj tersimulasi 2 daripada 2 kali.
- **Senarai semak penyemak Even Hub:** 7 daripada 7 semakan lulus atas `.ehpk` 0.2.1 (68,317 bait, sha256 `48adf6ff…`), mikrofon diisytihar dan dipakai.

## Keperluan hackathon

| Apa yang acara minta | Di mana |
|---|---|
| Repo awam dengan README yang menerangkan persediaan | [Cuba](#cuba), [Ujian](#ujian); satu arahan: `demo/run.sh` |
| Video demo sehingga 3 minit, dalam simulator atau pada G2 | [2 min 12 s di YouTube](https://youtu.be/JsDefaTcSno) (juga di laman demo dan [Google Drive](https://drive.google.com/file/d/1s5cjoMZsbZt5G_K_9nXqj1l37--9pMUQ/view?usp=sharing)): simulator Even Hub, pratonton pelayar dengan pesanan suara, Gram Wallet web dan resit Telegram, di testnet |
| Huraian ringkas: masalah, untuk siapa, cara berfungsi, trek | [Masalah](#masalah), [Untuk siapa](#untuk-siapa), [Cara ia berfungsi](#cara-ia-berfungsi), trek 02 dan 01 di atas |
| Trek kedua hanya bila apl menghubungkan apl dari beberapa trek dalam satu aliran | Satu jualan melalui Telegram (pasang, halaman bayar Mini App, resit) dan bayaran dompet TON: [Telegram](#telegram), [ADR-0042](docs/decisions/0042-telegram-back-in-the-entry.md) |
| Pilihan: sehingga 5 permintaan ciri | [`docs/feature-requests.md`](docs/feature-requests.md) (3, Inggeris) |
| Pilihan: `.ehpk` berpakej | [Keluaran terkini](https://github.com/aimanmalib/lunas/releases/latest); senarai semak penyemak 7 daripada 7 |
| Nyatakan apa yang wujud sebelum 23 Nov | [What existed before Nov 23](#what-existed-before-nov-23) |
| Testnet sahaja, tiada dana pengguna, tiada kunci dalam repo | [Keselamatan](#keselamatan), [`docs/safety.md`](docs/safety.md) |

## Kriteria penilaian: di mana hendak lihat

| Kriteria (berat) | Di mana |
|---|---|
| Usefulness on G2 (30%) | [Masalah](#masalah); [pratonton pelayar](https://lunas.sasateguh.com/preview/); [video](https://youtu.be/JsDefaTcSno) |
| Read and write (25%) | [Baca dan tulis pada kanta](#baca-dan-tulis-pada-kanta): dua ketik dari `READY` ke caj terbuka, amaun terakhir dijual dahulu |
| Technical execution (20%) | [`docs/measured.md`](docs/measured.md), [`docs/architecture.md`](docs/architecture.md), [`docs/decisions/`](docs/decisions/), CI |
| UX for display and voice (15%) | [`docs/DESIGN.md`](docs/DESIGN.md), [ADR-0027](docs/decisions/0027-big-type-band-on-the-lens.md) (tulisan besar pada kanta), [Telegram](#telegram) sebagai saluran kedua |
| Business potential and safety (10%) | [Masalah](#masalah), [`docs/safety.md`](docs/safety.md), [privasi](https://lunas.sasateguh.com/ms/privacy), [Had](#had) |

## Ujian

```sh
nvm use                         # Node 22
npm ci
bash scripts/gerbang-ujian.sh   # lint, semakan jenis, ujian unit dan sifat, binaan
scripts/sim.sh build && scripts/sim.sh flow   # apl cermin mata dalam simulator Even Hub (Docker)
```

## Keselamatan

Testnet sahaja, dan amaun berlabel "test GRAM". Lunas tidak pernah memegang dana atau kunci pelanggan: pelanggan menandatangani
dalam dompetnya sendiri dan pindahan terus ke alamat kedai. Dalam binaan ini setiap kedai ialah kedai demo, dan alamatnya ialah
dompet testnet yang dipegang Lunas (disapu balik ke dompet pelanggan demo); menetapkan alamat kedai sendiri belum dibina. Tiada model sembang dalam laluan wang: amaun yang disebut dibaca tatabahasa tetap dan disahkan dengan ketik. "Simulate a customer" membayar
dari dompet ujian milik Lunas, dan butang itu tidak dipaparkan di dalam Telegram. Bot menghantar resit hanya untuk bayaran yang
sudah diputuskan pemadan, jadi ia tidak boleh mengumumkan `PAID` yang tidak dibuat rantaian. Ancaman dan penghalangnya:
[`docs/safety.md`](docs/safety.md).

## Had

- **Belum diuji pada cermin mata G2 sebenar.** Semua pada kanta diukur dalam simulator Even Hub dan pratonton pelayar.
  `.ehpk` dan QR belum dicuba pada peranti.
- **Belum ada pengguna atau perintis.** Ini binaan hackathon.
- **Suara memahami amaun bahasa Inggeris dan satu barang menu bagi setiap pesanan, diukur dengan suara rakaman.** Klip H5 dan
  H5b ialah teks-ke-suara, bukan penutur hidup di kedai yang bising, dan laluan mikrofon G2 diuji dengan peristiwa audio
  simulasi, bukan pada perkakasan. "Two teh tarik and one kopi o" hanya mengecaj barang pertama; kanta menunjukkannya sebelum ketik.
- **Telefon berkunci boleh menjeda apl cermin mata**, dan G2 memaparkan satu apl pada satu masa, jadi penjual membiarkan Lunas
  terbuka sepanjang syif. Sembang Telegram yang dipasangkan ialah saluran kedua.
- **Belum ada bayaran TON Connect dari Gram Wallet yang diukur.** TON Connect diukur dengan Keeper Web pada akaun testnet; bayaran
  Gram Wallet yang diukur memakai skrin Send. Bayaran TON Connect dari Gram Wallet memerlukan apl telefonnya.
- **Semakan Telegram memakai klien MTProto, bukan apl Telegram.** Akaun sebenar (milik penulis) dipandu Telethon di pelayan,
  dan halaman Mini App berjalan dalam pelayar dengan data pelancaran Telegram sebenar, bukan di dalam apl Telegram pada telefon.
  Bayaran Mini App memakai Keeper Web; tiada yang datang dari dompet telefon di dalam Telegram.
- **Demo bergantung pada indeks pihak ketiga.** Lunas melihat bayaran bila indeks testnet TON Center memilikinya. Bila indeks itu
  lewat, `PAID` lewat sebanyak itu juga dan kanta memapar "lewat" dan bukan `PAID`.
- **Setiap kedai ialah kedai demo.** Alamatnya dompet testnet yang dipegang Lunas; penjual belum boleh menetapkan alamat kedai
  sendiri dalam binaan ini. Amaun demo 0.01 hingga 0.10 test GRAM: pesanan yang disebut melebihi itu ditolak ("Didn't catch that").
- Pratonton pelayar bukan cermin mata, dan mod luar talian ialah simulasi. Butiran dalam [`docs/demo-notes.md`](docs/demo-notes.md).

## Permintaan ciri

Tiga perkara yang kami temui semasa membina: [`docs/feature-requests.md`](docs/feature-requests.md) (Inggeris).

## Dokumentasi dan susun atur repo

Sama seperti README Inggeris: [Documentation](README.md#documentation) dan [Repository layout](README.md#repository-layout).

## What existed before Nov 23

Pelan bertulis dan nota kajian (peraturan acara, bacaan dokumen SDK dan TON Connect). Tiada kod. Repo dicipta semasa
hackathon; komit pertama ialah `889cbf8` pada 2026-11-26 14:54 UTC, dan semua kod ditulis selepas itu.

## AI disclosure

Lunas dirancang dan dibina dengan Claude Code, termasuk skil rasmi everything-evenhub dari Even Realities sebagai rujukan SDK.
Video demo dinaratorkan dengan klon AI suara saya sendiri (ElevenLabs). Tiada model sembang atau model bahasa besar di dalam produk:
pertuturan ke teks (faster-whisper) hanya menukar amaun yang disebut kepada perkataan, tatabahasa tetap membaca amaun, penjual
mengesahkannya dengan ketik, dan bayaran dipadan dengan kod tepat. Setiap ukuran dalam README ini dari docs/measured.md.
Lanjut dalam [`AI_USAGE.md`](AI_USAGE.md).

## Lesen

MIT. Lihat [`LICENSE`](LICENSE).

## Work with Sasa Teguh

[![Work with Sasa Teguh: book a call](https://raw.githubusercontent.com/sasateguh/.github/main/assets/work-with-sasa-teguh.png)](https://sasateguh.com/book)

I built this project. I run [Sasa Teguh](https://sasateguh.com), a studio in Malaysia that builds websites found on Google and in AI answers, and sets up systems like this one for businesses.

[Book a call](https://sasateguh.com/book) · hello@sasateguh.com · [More from Sasa Teguh](https://github.com/sasateguh)
