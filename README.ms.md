<p align="center"><img src="brand/logo.svg" alt="Lunas" width="96"></p>

# Lunas

[![CI](https://github.com/aimanmalib/lunas/actions/workflows/ci.yml/badge.svg)](https://github.com/aimanmalib/lunas/actions/workflows/ci.yml)
[![Lesen: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Nampak `PAID` di cermin mata. Mata kekal pada pelanggan.**
Oleh Aiman Malib · [English](README.md) · Demo: https://lunas.sasateguh.com/ms/

Lunas ialah apl cermin mata untuk Even Realities G2, bersama pelayan kecil, halaman bayar dan bot Telegram. Penjual
mencaj amaun dengan dua ketik pada cermin mata. Pelanggan membayar dari dompet TON. Bila pindahan muktamad di TON testnet,
kanta memaparkan `PAID`, dan penjual tidak perlu menunduk melihat telefon. Sembang Telegram yang dipasangkan menerima resit
untuk setiap jualan.

Dibina untuk Heads Up: Even Realities Hackathon: Trek 02 (Crypto and DeFi, Gram Wallet) dan Trek 01 (Messaging and News,
Telegram).

> Tidak rasmi. Lunas tidak bergabung dengan Even Realities, Telegram, Gram Wallet atau TON.
>
> Amaun testnet sengaja kecil. Tiada dana mainnet bergerak di sini.

<p align="center">
  <img src="docs/screens/waiting.png" alt="Kanta dalam simulator Even Hub: WAITING, amaun, kod empat aksara dan kiraan detik" width="420">
  <img src="docs/screens/paid.png" alt="Kanta dalam simulator Even Hub: PAID bertulisan besar bersama amaun" width="420">
</p>
<p align="center"><sub>Bingkai simulator Even Hub, 576 × 288. Bingkai PAID datang dari pindahan TON testnet sebenar.</sub></p>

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
berada di Malaysia, jadi ia menjual Kopi O dan Teh Tarik. Belum ada pengguna atau perintis; ini binaan hackathon.

## Cuba

| Cara | Apa yang perlu | Rantaian | Apa yang anda nampak |
|---|---|---|---|
| Pratonton pelayar: https://lunas.sasateguh.com/preview/ | Pelayar | TON testnet | Bingkai kanta dilukis dalam pelayar, kedai demo dan halaman bayarnya. Ketik dua kali untuk mencaj, tekan "Simulate a customer (testnet)", dan pindahan testnet sebenar menukar kanta ke `PAID`. |
| Simulator Even Hub: `npx @evenrealities/evenhub-simulator https://lunas.sasateguh.com/g2/` | Node 22 | TON testnet | Apl cermin mata itu sendiri dalam simulator Even |
| Telegram: [@lunas_pay_bot](https://t.me/lunas_pay_bot) | Akaun Telegram | TON testnet | Dalam pratonton pelayar, tekan Pair shop di bawah "Glasses menu" dan hantar `/pair <kod>` kepada bot. Setiap `PAID` selepas itu tiba dalam sembang sebagai resit. `/delete` membuang kedai. |
| Mesin anda: `demo/run.sh` | Docker | Rantaian tiruan luar talian | Halaman dan apl yang sama di `http://localhost:8787`; setiap PAID berlabel `SIMULATED` |

Satu arahan dari klon baharu:

```sh
git clone https://github.com/aimanmalib/lunas && cd lunas && demo/run.sh
# kemudian buka http://localhost:8787/preview/ ; hentikan dengan: demo/run.sh stop
```

Untuk cermin mata G2 sebenar, `scripts/evenhub.sh pack` membina `dist/ehpk/lunas.ehpk`, dan `docs/qr-g2.png` mengekod
`https://lunas.sasateguh.com/g2/`. Kedua-duanya belum dicuba pada perkakasan (lihat Had).

## Cara ia berfungsi

1. **Sedia.** Penjual mengetik pada `READY` dan mengetik pratetap. Amaun terakhir dijual tersenarai dahulu, jadi jualan
   berulang = ketik, ketik. Pelayan membuka caj dengan kod empat aksara.
2. **Bayar.** Kanta memaparkan amaun, kod dan kiraan detik. Pelanggan membuka halaman bayar (QR, pautan atau bot) dan
   halaman itu meminta dompetnya, melalui TON Connect, menghantar pindahan ke alamat kedai dengan kod sebagai komen. Mana-mana
   dompet juga boleh membayar dengan menaip alamat, amaun dan kod sendiri.
3. **Padan.** Pelayan membaca TON testnet. Hanya pindahan muktamad ke alamat kedai, dengan kod itu tepat dan sekurang-kurangnya
   amaun penuh, menjadikan caj `PAID`. Kurang = baki dipaparkan dan caj kekal belum dibayar. Pindahan selepas luput direkod
   lewat dan tidak pernah memaparkan `PAID`.
4. **Beritahu.** Kanta memaparkan `PAID` bertulisan besar, kemudian kembali ke `READY`. Sembang Telegram yang dipasangkan
   menerima resit.

Lanjut dalam [`docs/architecture.md`](docs/architecture.md) (Inggeris).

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
  dari Mini App.
- **Keluar.** `/delete` membuang kedai, caj dan bayarannya.

Diukur dalam sembang sebenar, dengan id mesej: blok `telegram` dalam [`docs/measured.md`](docs/measured.md). Kod:
`server/src/tg`, ADR-0025 dan ADR-0042.

## Baca dan tulis pada kanta

Input = pad sentuh G2 atau cincin R1; kedua-duanya menghantar peristiwa yang sama.

| Skrin | Ketik | Dwi-ketik | Tatal |
|---|---|---|---|
| `READY` | buka senarai pratetap | dialog keluar | – |
| Senarai pratetap | caj amaun dipilih | kembali ke `READY` | gerak pilihan |
| `WAITING` | – | tanya batal | – |
| Batal? | batalkan caj | terus menunggu | – |
| Bayaran kurang | kembali ke `WAITING` | tanya batal | – |
| `PAID`, luput, diterima | kembali ke `READY` | – | – |

Tiada input suara dalam binaan ini: kanta tidak pernah meminta anda bercakap.

## Kriteria penilaian: di mana hendak lihat

| Kriteria (berat) | Di mana |
|---|---|
| Usefulness on G2 (30%) | Masalah di atas; pratonton pelayar; `docs/screens/` |
| Read and write (25%) | Jadual input di atas; H4 dalam `docs/measured.md` |
| Technical execution (20%) | `docs/measured.md`, `docs/architecture.md`, `docs/decisions/`, CI |
| UX for display and voice (15%) | `docs/screens/`, `docs/DESIGN.md`, ADR-0027 |
| Business potential and safety (10%) | `docs/safety.md`, `/ms/privacy`, "Untuk siapa", "Had" |

## Apa yang kami ukur

Setiap angka di sini dari [`docs/measured.md`](docs/measured.md); setiap blok di situ ditulis oleh skrip yang dinamakannya.

- **Gelung teras di TON testnet (H2):** 30 daripada 30 bayaran demo mencapai `PAID`. Median 2.7 s, persentil ke-90 3.3 s.
  Masa ini, dan masa Gram Wallet di bawah, terpakai bila indeks testnet TON Center semasa.
- **Gram Wallet sendiri:** 3 daripada 3 bayaran dari Gram Wallet web mod testnet mencapai `PAID` (7.2, 3.1 dan 4.4 s). Ia
  melalui skrin Send dengan kod sebagai komen, bukan TON Connect: binaan web tiada pintu TON Connect (ADR-0026).
- **TON Connect dari dompet pelayar:** 3 daripada 3 bayaran dari Keeper Web (akaun testnet yang memegang dompet demo pelanggan
  yang sama) mencapai `PAID` melalui TON Connect dari halaman bayar (5.9, 7.6 dan 5.7 s dari Confirm dalam dompet). Gram Wallet
  melalui TON Connect belum diukur (ADR-0039).
- **Keadaan bayaran di testnet:** 5 daripada 5 kes berkelakuan seperti spesifikasi (tepat, kurang lalu baki, kod salah,
  dibayar dua kali, selepas luput), setiap satu berpautan transaksi.
- **Bila indeks ketinggalan:** pada 26 Nov indeks testnet TON Center ketinggalan beberapa minit. Enam bayaran dilihat 84 hingga
  253 s selepas mendarat, dan dua yang dibayar tepat masa tidak pernah menunjukkan `PAID` kerana caj sudah ditutup. Sejak itu caj
  ditutup ikut masa rantaian, kanta dan halaman bayar memberitahu rangkaian lewat, dan pelayan membaca sumber TON Center kedua
  semasa indeks ketinggalan.
- **Telegram dalam sembang sebenar:** `/pair` dengan kod cermin mata memautkan sembang; resit tiba 0.25 s selepas `PAID` sampai
  ke strim cermin mata; dengan apl cermin mata ditutup resit bermula "Glasses app closed"; data pelancaran Mini App yang
  ditandatangani Telegram diterima, dan ditolak bila diubah.
- **Tiada PAID palsu (H3):** 1,760 kes pemadan, 0 `PAID` palsu, 0 terlepas.
- **Kanta (H1, H4):** apl dihos boot dalam simulator bersih 3 daripada 3 kali; dua ketik menyediakan caj 5 daripada 5 kali.
- **Klon baharu (H8):** `demo/run.sh` hidup dan membayar caj tersimulasi 2 daripada 2 kali.
- **Senarai semak penyemak (H9):** 7 daripada 7 semakan lulus atas `.ehpk`.

## Ujian

```sh
nvm use                         # Node 22
npm ci
bash scripts/gerbang-ujian.sh   # lint, semakan jenis, ujian unit dan sifat, binaan
scripts/sim.sh build && scripts/sim.sh flow   # apl cermin mata dalam simulator Even Hub (Docker)
```

## Keselamatan

Testnet sahaja, dan amaun berlabel "test GRAM". Lunas tidak pernah memegang dana atau kunci pelanggan: pelanggan menandatangani
dalam dompetnya sendiri dan pindahan terus ke alamat kedai. Tiada model bahasa dalam laluan wang. "Simulate a customer" membayar
dari dompet ujian milik Lunas, dan butang itu tidak dipaparkan di dalam Telegram. Bot menghantar resit hanya untuk bayaran yang
sudah diputuskan pemadan, jadi ia tidak boleh mengumumkan `PAID` yang tidak dibuat rantaian. Ancaman dan penghalangnya:
[`docs/safety.md`](docs/safety.md).

## Had

- **Belum diuji pada cermin mata G2 sebenar.** Semua pada kanta diukur dalam simulator Even Hub dan pratonton pelayar.
  `.ehpk` dan QR belum dicuba pada peranti.
- **Telefon berkunci boleh menjeda apl cermin mata**, dan G2 memaparkan satu apl pada satu masa, jadi penjual membiarkan Lunas
  terbuka sepanjang syif. Sembang Telegram yang dipasangkan ialah saluran kedua.
- **Belum ada bayaran TON Connect dari Gram Wallet yang diukur.** TON Connect diukur dengan Keeper Web pada akaun testnet; bayaran
  Gram Wallet yang diukur memakai skrin Send. Bayaran TON Connect dari Gram Wallet memerlukan apl telefonnya.
- **Semakan Telegram memakai klien MTProto, bukan apl Telegram.** Akaun sebenar (milik penulis) dipandu Telethon di pelayan,
  dan halaman Mini App dimuat dengan data pelancaran Telegram sebenar dalam WebKit, bukan di dalam apl Telegram. Tiada bayaran
  dibuat dari dalam Mini App: bayaran yang diukur ialah dompet demo, skrin Send Gram Wallet dan TON Connect dari Keeper Web dalam
  pelayar.
- **Demo bergantung pada indeks pihak ketiga.** Lunas melihat bayaran bila indeks testnet TON Center memilikinya. Bila indeks itu
  lewat, `PAID` lewat sebanyak itu juga dan kanta memapar "lewat" dan bukan `PAID`.
- **Alamat kedai yang ditampal tidak disahkan** milik penjual.
- Pratonton pelayar bukan cermin mata, dan mod luar talian ialah simulasi. Butiran dalam [`docs/demo-notes.md`](docs/demo-notes.md).

## Permintaan ciri

Tiga perkara yang kami temui semasa membina: [`docs/feature-requests.md`](docs/feature-requests.md) (Inggeris).

## Susun atur repo

Sama seperti [README Inggeris](README.md#repository-layout).

## What existed before Nov 23

Pelan bertulis dan nota kajian (peraturan acara, bacaan dokumen SDK dan TON Connect). Tiada kod. Repo dicipta semasa
hackathon; komit pertama ialah `889cbf8` pada 2026-11-26 14:54 UTC, dan semua kod ditulis selepas itu.

## AI disclosure

Lunas dirancang dan dibina dengan Claude Code, termasuk skil rasmi everything-evenhub dari Even Realities sebagai rujukan SDK.
Video demo dinaratorkan dengan klon AI suara saya sendiri (ElevenLabs). Tiada model bahasa berjalan di dalam produk: amaun
dihurai dengan peraturan tetap dan bayaran dipadan dengan kod tepat. Setiap angka dalam README ini dari docs/measured.md.
Lanjut dalam [`AI_USAGE.md`](AI_USAGE.md).

## Lesen

MIT. Lihat [`LICENSE`](LICENSE).
