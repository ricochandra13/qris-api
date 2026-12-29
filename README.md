# QRIS API

[![CI](https://github.com/ricochandra13/qris-api/actions/workflows/ci.yml/badge.svg)](https://github.com/ricochandra13/qris-api/actions/workflows/ci.yml)

API kecil untuk membaca QRIS, mengubah QRIS statis menjadi dinamis dengan nominal yang sudah terisi, dan membuat gambar QR-nya. Dibuat dengan Node.js dan Fastify.

Sudah terpasang di **https://qris-api-gules.vercel.app**, dan dokumentasinya bisa dibuka di [`/docs`](https://qris-api-gules.vercel.app/docs). Endpoint QRIS di sana memerlukan [kunci API](#kunci-api).

API ini hanya mengolah teks QRIS. Ia tidak memproses pembayaran, tidak menyimpan data, dan tidak mencatat isi QRIS ke log.

## Menjalankan

Perlu Node.js 22.13 atau 24 ke atas.

```bash
git clone https://github.com/ricochandra13/qris-api.git
cd qris-api
npm install
npm start
```

Server berjalan di `http://127.0.0.1:3000`. Dokumentasi yang bisa langsung dicoba ada di `/docs`.

Dengan Docker:

```bash
docker build -t qris-api .
docker run -p 3000:3000 -e API_KEYS="nama:sidik" qris-api
```

## Kunci API

Setiap pemakai mendapat kunci sendiri. Buat dengan:

```bash
npm run key -- toko-saya
```

Perintah itu menampilkan dua hal:

- Kunci untuk pemakainya, diawali `qris_`. Kunci ini hanya tampil sekali.
- Pasangan `nama:sidik` untuk variabel `API_KEYS` di server. Server hanya menyimpan sidik SHA-256, bukan kuncinya.

Kalau pemakainya lebih dari satu, pisahkan pasangannya dengan koma. Untuk mencabut kunci, hapus pasangannya lalu jalankan ulang server.

Kirim kunci lewat header `Authorization: Bearer <kunci>`. Di `/docs`, tekan **Authorize** lalu tempel kuncinya.

Saat dijalankan lokal tanpa `API_KEYS`, semua endpoint terbuka. Dengan `NODE_ENV=production`, server menolak menyala kalau `API_KEYS` kosong. Image Docker sudah memakai setelan produksi.

## Endpoint

| Metode | Alamat | Kegunaan |
| --- | --- | --- |
| `POST` | `/v1/qris/parse` | Membaca merchant, nominal, dan biaya layanan |
| `POST` | `/v1/qris/dynamic` | Mengisi nominal dan biaya layanan, lalu menghitung ulang checksum |
| `POST` | `/v1/qris/image` | Membuat gambar QR dalam PNG atau SVG |
| `GET` | `/health` | Mengecek apakah layanan hidup |

### Mengubah menjadi dinamis

Merchant di contoh ini karangan, bukan QRIS sungguhan.

```bash
curl http://127.0.0.1:3000/v1/qris/dynamic \
  -H "authorization: Bearer $QRIS_API_KEY" \
  -H 'content-type: application/json' \
  -d '{
    "qris": "00020101021126380015ID.CO.CONTOH.WW021500000000000000051440014ID.CO.QRIS.WWW0215ID00000000000000303UMI5204581253033605802ID5911TOKO CONTOH6006BEKASI6105171116304B7AB",
    "amount": 15000,
    "fee": { "type": "fixed", "value": 2500 }
  }'
```

```json
{
  "qris": "00020101021226380015ID.CO.CONTOH.WW021500000000000000051440014ID.CO.QRIS.WWW0215ID00000000000000303UMI520458125303360540515000550202560425005802ID5911TOKO CONTOH6006BEKASI61051711163042024",
  "type": "dynamic",
  "merchant": {
    "name": "TOKO CONTOH",
    "city": "BEKASI",
    "postalCode": "17111",
    "categoryCode": "5812",
    "nmid": "ID0000000000000",
    "criteria": "UMI"
  },
  "amount": 15000,
  "fee": {
    "type": "fixed",
    "value": 2500
  }
}
```

`fee` tidak wajib. Pakai `fixed` untuk rupiah, atau `percent` untuk persen, dari 0.01 sampai 99.99.

### Membuat gambar

```bash
curl http://127.0.0.1:3000/v1/qris/image \
  -H "authorization: Bearer $QRIS_API_KEY" \
  -H 'content-type: application/json' \
  -d '{ "qris": "...", "format": "png", "scale": 8 }' \
  -o qris.png
```

`format` bisa `png` atau `svg`. `scale` adalah lebar satu titik QR dalam piksel, dari 2 sampai 20.

## Kesalahan

Semua kesalahan memakai bentuk yang sama:

```json
{
  "error": {
    "code": "INVALID_CHECKSUM",
    "message": "Checksum QRIS tidak cocok. Kemungkinan ada karakter yang hilang atau berubah."
  }
}
```

| Status | Kode | Artinya |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | Isian kurang, salah jenis, atau tidak dikenal |
| 401 | `UNAUTHORIZED` | Kunci API tidak ada atau salah |
| 404 | `NOT_FOUND` | Alamatnya tidak ada |
| 413 | `INVALID_REQUEST` | Isi permintaan lebih dari 8 KB |
| 422 | `MALFORMED_PAYLOAD` | Teks QRIS terpotong atau tidak terbaca |
| 422 | `NOT_QRIS` | Kode QR pembayaran, tapi bukan QRIS rupiah |
| 422 | `INVALID_CHECKSUM` | Ada karakter yang hilang atau berubah |
| 422 | `INVALID_AMOUNT`, `INVALID_FEE` | Nominal atau biaya di luar batas |
| 429 | `TOO_MANY_REQUESTS` | Melewati batas permintaan per menit |

## Pengaturan

| Variabel | Bawaan | Kegunaan |
| --- | --- | --- |
| `API_KEYS` | kosong | Daftar `nama:sidik`, dipisah koma. Wajib diisi di produksi |
| `HOST` | `127.0.0.1` | Alamat yang didengarkan server |
| `PORT` | `3000` | Port server |
| `RATE_LIMIT_MAX` | `60` | Batas permintaan per menit untuk tiap kunci, atau tiap alamat IP kalau tanpa kunci |
| `TRUST_PROXY` | `false` | Isi `true` hanya kalau server ada di belakang reverse proxy, supaya IP pengunjung terbaca benar |

Hitungan batas permintaan disimpan di memori tiap proses. Kalau server berjalan di beberapa proses sekaligus, masing-masing menghitung sendiri.

## Memasang di Vercel

Repo ini bisa langsung dipasang di Vercel, dan server akan berjalan di Singapura. Isi dua variabel sebelum memasangnya:

- `API_KEYS` dengan pasangan dari `npm run key`
- `TRUST_PROXY` dengan `true`, supaya batas permintaan memakai IP pengunjung, bukan IP Vercel

Perubahan variabel baru berlaku setelah dipasang ulang, termasuk saat menambah atau mencabut kunci.

## Struktur

```
src/qris.js             membaca dan menyusun data QRIS, tanpa ketergantungan ke HTTP
src/schemas.js          aturan isian dan bentuk jawaban, sekaligus sumber dokumentasi
src/auth.js             memeriksa kunci API
src/api.js              endpoint, batas permintaan, dan penanganan kesalahan
src/server.js           membaca pengaturan lalu menjalankan server
scripts/create-key.js   membuat kunci API baru
test/                   uji untuk data QRIS, endpoint, dan server
```

Jalankan ujinya dengan `npm test`. Format datanya mengikuti EMV QRCPS Merchant-Presented Mode v1.1, dan contoh checksum dari dokumen itu ikut diuji.

Mau mencobanya langsung di browser? Lihat [QRIS Converter](https://ricochandra13.github.io/qris-converter-vuejs/), yang memakai aturan yang sama.

## Lisensi

[MIT](LICENSE)
