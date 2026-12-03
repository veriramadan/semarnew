# smatpren-web

Aplikasi web akun SmartFren prabayar: login OTP, cek pulsa dan paket, lalu checkout dengan QRIS atau potong pulsa.

Harga, saldo, dan status transaksi selalu dibaca dari server SmartFren.

Aplikasi live: <https://sf.2ez.top/>

## Fitur

- Login nomor HP + OTP, login email, logout, dan sesi yang diperpanjang otomatis.
- Cookie sesi `HttpOnly`, `SameSite=Lax`, terenkripsi AES-GCM; token tidak pernah masuk `localStorage` atau JavaScript halaman.
- Dashboard saldo, status akun, paket aktif beserta manfaatnya, paket yang direkomendasikan, dan aktivitas terakhir.
- Katalog 196 paket nyata dengan pencarian, filter kategori, dan harga dari server.
- Menu **All SKU**: 196 SKU awal dari katalog CSV, pencarian, filter kategori, dan pagination server 12 per halaman.
- Section **Hot SKU** di beranda dan halaman All SKU; setiap kartu langsung membuka checkout.
- Input kode SKU untuk melihat detail dan membeli paket, termasuk kode yang hanya tersedia lewat `getPackageDetail`.
- Dashboard admin `/admin`: login password, CRUD SKU, dan pengurutan Hot SKU. Perubahan disimpan di D1.
- Checkout QRIS lewat Paggr (`/v3/options`, `/order`, `/v2/status`) dengan QR, referensi, hitung mundur, dan polling status.
- Checkout potong pulsa lewat `buyPackageByBalance`; saldo divalidasi server, bukan diblokir di klien.
- Riwayat transaksi hanya menampilkan status yang dikirim server; item tanpa status diberi label netral **Tanpa status**.
- Menu **Tukar Poin** (`/poin`): saldo SmartPoin, katalog hadiah dengan filter kategori dan pagination, detail hadiah, serta penukaran poin dengan konfirmasi.
- Kartu **Klaim poin harian** di `/poin`: check-in 7 hari berturut-turut, hadiah poin harian, dan bonus hari ke-7.
- Panel **Respons SmartFren** di hasil checkout menampilkan body JSON asli dari QRIS, status pembayaran, pulsa, atau error upstream.
- Mode demo tanpa akun dan tanpa uang: OTP `123456`, saldo contoh Rp 50.000, QRIS lunas otomatis setelah beberapa detik.
- Tema terang/gelap, layout 320px ke atas, dan Cloudflare Pages Functions.

## Struktur

```text
smatpren-web/
  functions/
    api/[[path]].ts       # catch-all /api
    _middleware.ts        # security headers + CSP
    lib/
      api.ts              # router endpoint
      admin.ts            # password + cookie admin
      sku-store.ts         # SKU store D1/memory, schema, seed
      sku-seed.ts          # seed 196 SKU hasil impor CSV
      d1.ts                # tipe D1 minimal
      auth.ts             # OTP, email, refresh token
      catalog.ts          # akun, katalog, riwayat
      payments.ts         # Paggr QRIS + buyPackageByBalance
      rewards.ts          # katalog hadiah SmartPoin + tukar poin
      daily.ts            # check-in poin harian
      session.ts          # cookie AES-GCM
      demo.ts             # fixture demo
  src/                    # UI Vite + TypeScript
    views/skus.ts         # All SKU + Hot SKU
    views/rewards.ts      # Tukar Poin + klaim poin harian
    styles/rewards.css    # kartu poin, hadiah, check-in
    views/admin.ts        # dashboard admin
  scripts/import-skus.mjs # impor ulang cli/data/skus.csv ke seed TS
  shared/types.ts         # kontrak data frontend/backend
  test/                   # bun test
  public/                 # aset statis, font, QR demo
  DESIGN.md               # sistem desain dan state matrix
  wrangler.toml
```

## Menjalankan Lokal (Demo)

Butuh Node 22+ dan npm untuk build/deploy. Test memakai Bun 1.4+.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run build
npm run pages:dev
```

Buka `http://localhost:8788`. Gunakan nomor apa pun yang valid, misalnya `0881000000001`, lalu kode OTP `123456`.

Halaman baru:

- `http://localhost:8788/sku` — All SKU + Hot SKU (perlu login demo).
- `http://localhost:8788/poin` — Tukar Poin dan klaim poin harian (perlu login demo).
- `http://localhost:8788/admin` — dashboard admin. Di mode demo tanpa `ADMIN_PASSWORD`, password fallback adalah `admin12345`.

D1 lokal dibuat otomatis di `.wrangler/state`; tabel dan seed 196 SKU dibuat saat request pertama.

Untuk mengembangkan UI dengan hot reload:

```sh
# terminal 1
npm run build && npm run pages:dev

# terminal 2
npm run dev
```

Vite mem-proxy `/api` ke `http://127.0.0.1:8788`. Kedua server bind `0.0.0.0`, jadi bisa dibuka dari perangkat LAN lewat IP mesin. Hanya gunakan di jaringan tepercaya; di mode nyata endpoint pembelian ikut terbuka.

## Environment

| Variabel | Wajib | Arti |
|---|---|---|
| `SESSION_SECRET` | ya untuk mode nyata | Kunci enkripsi cookie sesi, minimal 16 karakter. Gunakan nilai acak panjang. |
| `DEMO_MODE` | tidak | `1` memakai fixture, tanpa panggilan SmartFren dan tanpa transaksi nyata. Kosong berarti mode nyata. |
| `SF2_LANG` | tidak | Bahasa request ke SmartFren, default `id`. |
| `SF2_LOCATION` | tidak | Override lokasi untuk pembelian pulsa; default dari `subinfo`. |
| `ADMIN_PASSWORD` | ya untuk admin di mode nyata | Password dashboard admin, minimal 8 karakter. Di mode demo tanpa nilai ini, fallback `admin12345`. |
| `DB` | ya untuk persistensi | Binding D1 di `wrangler.toml`. Tanpa binding, app memakai store memori per isolate (perubahan tidak bertahan). |

Mode demo tetap berjalan tanpa `SESSION_SECRET` untuk kenyamanan lokal, tetapi mode nyata menolak start tanpa secret.

## Data SKU dan Dashboard Admin

- Seed awal berasal dari `cli/data/skus.csv` (196 baris, 8 di antaranya subkategori `Paling Dicari Warga` menjadi Hot SKU awal).
- Impor ulang setelah CSV berubah:

  ```sh
  bun scripts/import-skus.mjs ../cli/data/skus.csv
  npm run build
  ```

- Tabel `skus` dibuat dengan `CREATE TABLE IF NOT EXISTS` dan diisi seed saat request pertama. Seed memakai `INSERT OR IGNORE`, jadi tidak menimpa data yang sudah diedit admin.
### Membuat database D1

D1 menyimpan katalog SKU dan perubahan admin. Tanpa binding `DB`, aplikasi memakai memori per isolate dan perubahan hilang saat isolate berganti.

1. Login ke Cloudflare dari terminal:

   ```sh
   npx wrangler login
   ```

2. Buat database D1:

   ```sh
   npx wrangler d1 create smatpren-skus
   ```

   Output berisi `database_id`. Lihat daftar database kapan saja:

   ```sh
   npx wrangler d1 list
   ```

3. Buka `wrangler.toml`, ganti placeholder pada blok `[[d1_databases]]`:

   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "smatpren-skus"
   database_id = "<database_id-dari-output>"
   ```

   `binding = "DB"` harus tetap; kode membaca `env.DB`. Deploy gagal bila `database_id` masih placeholder.

4. Lokal:
   - `npm run pages:dev` memakai D1 lokal di `.wrangler/state`.
   - Tabel dan 196 seed dibuat otomatis pada request SKU pertama. Login demo lalu buka `/sku`.
   - Cek isi database lokal:

     ```sh
     npx wrangler d1 execute smatpren-skus --local --command "SELECT COUNT(*) AS total FROM skus;"
     ```

   Jika tabel belum ada, buka `/sku` sekali agar schema dibuat.

5. Production:
   - Deploy dengan `npm run build && npx wrangler pages deploy dist`.
   - Kunjungi `/sku` setelah login agar schema dan seed dibuat di D1 remote.
   - Verifikasi:

     ```sh
     npx wrangler d1 execute smatpren-skus --remote --command "SELECT COUNT(*) AS total FROM skus;"
     ```

   Untuk deploy lewat integrasi Git/dashboard, pastikan binding `DB` di Pages project juga mengarah ke database `smatpren-skus` (Settings → Functions → D1 database bindings). `wrangler.toml` dipakai untuk deploy CLI.

- Dashboard admin memakai cookie `HttpOnly`, `SameSite=Strict`, AES-GCM, berlaku 12 jam. Rate limit login 5 percobaan per 10 menit di mode nyata (60 di demo); semua tulisan admin menolak origin lintas situs.
- Di mode nyata tanpa `ADMIN_PASSWORD`, form admin dinonaktifkan dengan pesan konfigurasi. Tidak ada password default di mode nyata.
- Tanpa binding D1, `SkuStore` memakai memori per isolate: halaman tetap bisa dibaca dan diedit, tetapi perubahan hilang saat isolate berganti.
- Kode SKU dapat diubah saat edit; kode lama diganti dan kode bentrok ditolak `409 SKU_EXISTS`.
- Input **Mode pembelian** tidak lagi ditampilkan. Nilai lama tetap tersimpan; SKU baru memakai nilai kosong.

## Deploy ke Cloudflare Pages

### Wrangler CLI

Jalankan dari root repo (bukan dari dalam `dist/`), supaya folder `functions/` ikut ter-deploy:

```sh
npm install
npm run check
npm run build
```

Set secret sekali per project. `SESSION_SECRET` minimal 16 karakter acak dan sebaiknya jangan diganti setelah dipakai (mengganti nilai ini membatalkan semua sesi lama); `ADMIN_PASSWORD` minimal 8 karakter:

```sh
npx wrangler pages secret put SESSION_SECRET --project-name smatpren-web
npx wrangler pages secret put ADMIN_PASSWORD --project-name smatpren-web
npx wrangler pages secret list --project-name smatpren-web
```

Deploy hasil build:

```sh
npx wrangler pages deploy dist --project-name smatpren-web --branch main
```

Secret dan variabel environment dibaca Functions saat deployment dibuat. Setelah menambah atau mengubah secret (`SESSION_SECRET`, `ADMIN_PASSWORD`, `DEMO_MODE`), deploy ulang; tanpa itu deployment yang sedang aktif tetap memakai binding lama.

Pastikan database D1 `smatpren-skus` sudah dibuat dan `database_id` di `wrangler.toml` sudah diganti (lihat [Membuat database D1](#membuat-database-d1)). Schema dan seed dibuat otomatis saat request pertama.

Verifikasi setelah deploy:

```sh
curl -s https://smatpren-web.pages.dev/api/config   # demo:false untuk mode nyata
```

Lalu login lewat OTP, buka `/poin` (saldo, katalog hadiah, klaim harian), dan cek `/admin` dengan `ADMIN_PASSWORD`.

Untuk demo publik, set `DEMO_MODE=1` di dashboard Pages lalu deploy ulang. Untuk produksi dengan akun nyata, set `DEMO_MODE=0` atau hapus variabelnya dan pasang `SESSION_SECRET` acak; QRIS dan potong pulsa langsung aktif.

### Git Integration

- Framework preset: **Vite**
- Build command: `npm run build`
- Build output directory: `dist`
- Node version: 22
- Functions terdeteksi otomatis dari folder `functions/`.
- Tambahkan `SESSION_SECRET` dan `ADMIN_PASSWORD` di Settings → Variables and Secrets sebelum deploy pertama. Setiap kali secret berubah, buat deployment baru (Deployments → Retry deployment) agar Functions memakai nilai terbaru.

`wrangler.toml` sudah menetapkan `pages_build_output_dir = "./dist"`.

## Keamanan dan Batas

- Mode nyata langsung membuat order QRIS dan mendebit pulsa; tidak ada flag tambahan yang harus dinyalakan.
- Penukaran poin bersifat final: poin berkurang dan hadiah diproses server. Pastikan hadiah dan biaya poin di layar konfirmasi sebelum menukar.
- Check-in poin harian hanya bisa diklaim sekali per hari; server menentukan status dan hadiah berikutnya.
- Pastikan paket dan nominal di layar konfirmasi sebelum membayar. Order QRIS yang sudah dibayar dan debit pulsa tidak bisa dibatalkan dari aplikasi ini.
- Rate limit OTP, login admin, pembelian, tukar poin, dan check-in disimpan per isolate, bukan di KV/D1. Isolate baru mereset hitungan.
- Mode demo tidak menyimpan riwayat atau perubahan saldo SmartFren antar request. Data SKU dan Hot SKU tetap disimpan di D1 bila binding tersedia.
- Admin memakai password terpisah dari sesi SmartFren. Jangan set `ADMIN_PASSWORD` pendek; minimal 8 karakter, gunakan nilai acak panjang.
- Perubahan admin langsung terlihat di halaman publik dan tidak punya undo. Hapus SKU menghapusnya dari All SKU dan Hot SKU.
- CSP membatasi script ke origin sendiri; gambar QR eksternal diizinkan lewat `img-src https:`.
- Token SmartFren hanya berada di cookie terenkripsi dan di memori request. Tidak ada logging token.

## Endpoint

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/config` | mode demo dan versi |
| GET | `/api/session` | status sesi, refresh bila perlu |
| POST | `/api/auth/otp/request` | kirim OTP |
| POST | `/api/auth/otp/verify` | verifikasi OTP + set cookie |
| POST | `/api/auth/logout` | hapus cookie |
| GET | `/api/account` | saldo, status, offer |
| GET | `/api/active-plan` | paket aktif dan manfaatnya (perlu sesi) |
| GET | `/api/packages` | katalog |
| GET | `/api/packages/:code` | detail paket |
| GET | `/api/checkout/quote?code=` | harga, saldo, metode |
| POST | `/api/checkout/qris` | buat order QRIS |
| GET | `/api/checkout/status?reference=` | status QRIS |
| POST | `/api/checkout/pulsa` | debit pulsa |
| GET | `/api/history` | riwayat transaksi |
| GET | `/api/rewards/summary` | saldo SmartPoin untuk kartu dashboard |
| GET | `/api/rewards?page=&category=` | katalog hadiah + poin (perlu sesi) |
| GET | `/api/rewards/daily` | status check-in poin harian |
| POST | `/api/rewards/daily/claim` | klaim poin harian |
| GET | `/api/rewards/:id` | detail hadiah + kelayakan tukar |
| POST | `/api/rewards/:id/redeem` | tukar poin dengan hadiah |
| GET | `/api/skus?page=&q=&category=` | All SKU, pagination server (perlu sesi) |
| GET | `/api/skus/hot` | Hot SKU terurut (perlu sesi) |
| GET | `/api/admin/session` | status login admin + konfigurasi |
| POST | `/api/admin/login` | password admin, set cookie |
| POST | `/api/admin/logout` | hapus cookie admin |
| GET | `/api/admin/skus` | daftar SKU untuk admin |
| POST | `/api/admin/skus` | tambah SKU |
| PUT | `/api/admin/skus/:code` | ubah SKU |
| DELETE | `/api/admin/skus/:code` | hapus SKU |
| GET | `/api/admin/hot` | daftar Hot SKU |
| PUT | `/api/admin/hot` | simpan urutan Hot SKU |

## Verifikasi

```sh
npm run typecheck
npm test        # membutuhkan Bun 1.4+
npm run build
npx wrangler pages functions build --outdir .wrangler/functions-build
```

Test mencakup seal/tamper cookie, rotasi refresh token, normalizer katalog, body Paggr `/order` nyata, gate status pulsa, fixture demo, alur HTTP demo (login → sesi → quote → QRIS → pulsa → logout), seed 196 SKU/8 Hot SKU, pagination dan pencarian, CRUD admin, urutan Hot SKU, serta guard admin (401, password salah, 503 saat belum dikonfigurasi, cross-origin 403).

Akun uji nyata: login OTP diverifikasi lewat web dengan nomor uji operator, sesi bertahan setelah reload, cookie tidak terbaca `document.cookie`, quote memakai saldo dan katalog asli, dan QRIS nyata berhasil membuat order yang bisa dipindai. Debit pulsa nyata ditolak server karena saldo uji Rp 0.

## Kredit

- Font Manrope (OFL) — `public/fonts/OFL.txt`.
- Ikon dari [Lucide](https://lucide.dev) (ISC), digambar sebagai SVG inline.
