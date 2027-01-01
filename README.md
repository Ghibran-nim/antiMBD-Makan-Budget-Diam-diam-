<p align="center"><img src="frontend/public/logo.svg" width="96" alt="Logo antinyawit: nota belanja bergambar pohon sawit"></p>

# antinyawit

Agen pemeriksa pengeluaran organisasi. Aplikasi menemukan transaksi yang perlu dijelaskan, menyelidikinya dengan alat yang sesuai, lalu menyerahkan keputusan kepada pengawas. antinyawit tidak memvonis korupsi dan tidak menjatuhkan sanksi.

Karya tim **titut penakluk gdgoc** untuk Tech League 2026, cabang Software Development.

## Fitur utama

- **Deteksi berlapis.** Aturan pasti (harga, jumlah, nota ganda, selisih transfer, transaksi terpecah, pagu) dan model Isolation Forest yang dilatih sendiri.
- **Agen yang bertindak.** Memecah tugas, memilih dari 8 alat kueri, menyusun temuan beserta bukti, lalu memeriksa ulang setelah ada jawaban.
- **Gerbang persetujuan.** Klarifikasi, penandaan dana, penerusan, dan penutupan kasus hanya berjalan setelah disetujui pengawas.
- **Jejak audit berantai.** Perubahan pada catatan lama dapat diketahui.
- **Siap dipakai organisasi.** Peran pencatat, pengawas, dan admin; kelola pengguna; ekspor CSV; PostgreSQL.

## Teknologi

| Bagian | Pilihan | Alasan |
| --- | --- | --- |
| Antarmuka | React + Vite | Hasil build statis, bisa dilayani langsung oleh backend |
| Backend | FastAPI | Satu bahasa dengan model; validasi masukan bawaan |
| Basis data | SQLite lokal, PostgreSQL lewat `DATABASE_URL` | Lokal tanpa pemasangan; skema sama. Berkas disimpan di basis data, jadi tidak hilang saat server diganti |
| Model | Isolation Forest | Cukup dilatih dengan transaksi normal, tanpa label kecurangan |
| Agen | Gemini *function calling*, dengan cadangan mode aturan | Demo tetap berjalan saat kuota habis |


Versi dependensi dikunci di `backend/requirements.txt` dan `frontend/package-lock.json`.

## Prasyarat

- Python 3.12 atau lebih baru dan Node.js 22 atau lebih baru, **atau** Docker.
- Opsional: PostgreSQL (misalnya Supabase) dan kunci API Gemini.

## Environment variables

| Nama | Wajib | Isi |
| --- | --- | --- |
| `SECRET_KEY` | di server | Teks acak minimal 32 karakter untuk menandatangani sesi |
| `DATABASE_URL` | di server | `postgresql://...`; kosong = SQLite lokal |
| `ADMIN_SANDI` | saat pertama | Kata sandi awal akun `admin`, minimal 12 karakter, wajib diganti saat masuk |
| `MODE_DEMO` | tidak | `1` membuka akun demo tanpa kata sandi dan mengisi data fiktif; bawaan `0` |
| `GEMINI_API_KEY` | tidak | Kosong = mode aturan, data nota diisi manual |
| `GEMINI_MODEL` | tidak | Model Gemini yang dipakai agen |
| `BATAS_PERSETUJUAN` | tidak | Batas nominal yang butuh persetujuan, bawaan 5000000 |
| `MAKS_LANGKAH_AGEN` | tidak | Batas langkah agen per kasus, bawaan 6 |
| `ASAL_CORS` | tidak | Alamat antarmuka bila dipisah dari backend |

Di container (`PRODUKSI=1`), aplikasi menolak mulai bila pengaturan wajib belum lengkap. Contoh ada di `.env.example`.

## Memulai

### Di komputer sendiri

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1
```

Linux atau macOS:

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm ci && npm run build)
MODE_DEMO=1 .venv/bin/uvicorn app.main:app --app-dir backend --port 8000
```

Buka http://localhost:8000. Mode demo aktif dan datanya langsung terisi.

### Mengaktifkan AI

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1 -Gemini
```

Perintah ini meminta kunci API, memeriksanya, lalu menyimpannya di `.env`. Di sistem lain, isi `GEMINI_API_KEY` di `.env`. Dalam mode AI, data kasus yang diselidiki dan gambar nota dikirim ke Google; pastikan organisasi mengizinkannya.

### Memakai Supabase

Di Windows, dengan ID proyek dari alamat dashboard Supabase:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1 -Supabase ID_PROYEK
```

Perintah ini meminta kata sandi database, mencari pooler yang tepat, membuat 13 tabel, dan mengisi data demo bila masih kosong. Alamatnya disimpan di `.env`, jadi berikutnya cukup jalankan `mulai.ps1`. Wilayah selain Singapura: `python -m app.hubungkan ID_PROYEK WILAYAH` dari folder `backend`.

Semua tabel memakai Row Level Security dan haknya dicabut dari peran `anon` dan `authenticated`, sehingga tidak bisa dibaca lewat API publik Supabase. Hanya backend yang mengaksesnya.

### Deploy ke Render

1. Di Render, pilih **New > Blueprint**, lalu hubungkan repositori ini. `render.yaml` membuat dua layanan:
   - `antinyawit-demo`: data fiktif, tanpa login, tidak butuh database. Kembali seperti semula setiap dimulai ulang.
   - `antinyawit`: pemakaian sungguhan. Isi `DATABASE_URL` dengan alamat **Session pooler** dari tombol **Connect** di Supabase.
2. Setelah `antinyawit` berjalan, salin nilai `ADMIN_SANDI` dari tab **Environment**. Masuk sebagai `admin`, ganti kata sandinya, lalu tambahkan pencatat dan pengawas.

Hapus layanan yang tidak dipakai dari `render.yaml`. Paket gratis tidur setelah 15 menit tanpa kunjungan dan butuh sekitar satu menit untuk bangun; naikkan `plan` untuk pemakaian harian.

Gunakan database baru untuk layanan kerja. Bila database pernah diisi data demo, kosongkan dulu dari folder `backend`: `python -m app.kelola kosongkan-demo`.

### Hosting di server sendiri

Isi `SECRET_KEY`, `ADMIN_SANDI`, dan `SANDI_DB` di `.env`, lalu:

```bash
docker compose up -d --build
```

Aplikasi hanya terbuka di `127.0.0.1:8000`. Pasang Caddy atau Nginx di depannya untuk HTTPS. Cadangan data: `docker compose exec db pg_dump -U antinyawit antinyawit > cadangan.sql`.

Jalankan **satu worker** saja, karena kunci jejak audit dan antrean pemeriksaan berada di memori proses.

## Contoh pemakaian

1. Masuk sebagai **pengawas**, lalu klik **Periksa**. Dari 62 transaksi, 12 ditandai. Batang berwarna pada grafik membuka kasusnya.
2. Buka **Temuan**, pilih *Nasi kotak* (TRX-049). Klik **Ubah**, sunting pertanyaannya, lalu **Setujui perubahan**.
3. Buka tab baru dan masuk sebagai **pencatat**. Jawab klarifikasi, isi harga pembanding `39.500`, dan lampirkan gambar atau PDF.
4. Kembali ke tab pengawas, tab **Perlu keputusan**: kasus menjadi *Terjelaskan* dan agen mengusulkan penutupan. Klik **Setujui penutupan**.
5. Pilih *Brosur* (TRX-052), kasus nota ganda. Teruskan lewat **Ubah**, dengan aksi *Teruskan kasus*.
6. Buka **Jejak audit**, lalu klik **Periksa keutuhan**.

| Kode | Kasus demo |
| --- | --- |
| TRX-049 | Harga jauh di atas acuan, ternyata sah setelah dijelaskan |
| TRX-050 | Jumlah melebihi penerima |
| TRX-048 | Pagu terlampaui |
| TRX-052 | Nota yang sama dipakai dua kali |
| TRX-053 | Transfer lebih besar dari nota |
| TRX-054 | Tiga pembelian berdekatan di bawah batas persetujuan |
| TRX-057 | Harga dan jumlah sama-sama di bawah ambang; hanya model yang menandai |
| TRX-058, 059 | Nota tidak ada; perkalian salah |
| TRX-060 s.d. 062 | Harga di atas acuan, tetapi vendor lain juga memberi harga serupa |

## Format CSV

Contoh lengkap ada di `data/demo`. Pemisah koma atau titik koma, tanggal `YYYY-MM-DD` atau `DD/MM/YYYY`, dan angka `1250000` atau `1.250.000` diterima. Bila satu baris salah, seluruh berkas ditolak beserta daftar barisnya.

## Akun demo

Tidak ada kata sandi. Saat `MODE_DEMO=1`, halaman masuk menampilkan dua tombol:

| Tombol | Hak |
| --- | --- |
| Masuk sebagai pengawas | Memeriksa, memutuskan usulan, membaca jejak audit |
| Masuk sebagai pencatat | Mengunggah data, menjawab klarifikasi |

Akun demo tidak bisa dipakai saat `MODE_DEMO=0`, dan data demo tidak bisa dimuat bila sudah ada akun kerja.

## Arsitektur

```mermaid
flowchart LR
  UI[React] --> API[FastAPI]
  API --> D[Aturan + Isolation Forest]
  D --> A[Agen]
  A <--> T[8 alat baca-saja]
  A --> U[Usulan aksi]
  U --> G{Gerbang persetujuan}
  G -- disetujui pengawas --> X[Klarifikasi / tahan dana / teruskan / tutup]
  X --> P[Jawaban pencatat] --> A
  API & A & G --> L[(Basis data + jejak audit)]
```

| Berkas di `backend/app` | Isi |
| --- | --- |
| `deteksi.py`, `model.py`, `konteks.py` | Aturan, model, dan hitungan bersama |
| `alat.py` | Alat agen |
| `agen.py` | Perulangan agen, kesimpulan, pagar pengaman |
| `aksi.py` | Gerbang persetujuan, satu-satunya tempat aksi dijalankan |
| `layanan.py` | Pemeriksaan di latar belakang, lanjut setelah gagal |
| `audit.py` | Jejak audit berantai |
| `akun.py`, `keamanan.py` | Masuk, peran, kelola pengguna, pencabutan sesi |
| `ekspor.py` | Laporan CSV |

## Kendali manusia dan pengamanan

- Agen tidak punya alat untuk mengirim, menahan, atau menutup. Agen hanya membuat usulan; `aksi.jalankan` menolak apa pun yang belum disetujui pengawas.
- Pengawas dapat menyetujui, mengubah, atau menolak. Isi awal usulan tetap tersimpan.
- Peran dipisah: pencatat mengunggah dan menjawab, pengawas memeriksa dan memutuskan. Pemeriksaan peran dilakukan di backend.
- Model bahasa boleh lebih berhati-hati daripada hasil alat, tetapi tidak boleh lebih longgar. Tes wajib yang terlewat dijalankan otomatis, dan kalimat yang menuduh diganti ringkasan netral.
- Isi nota dan keterangan dikirim ke model sebagai data. Kalaupun model terpengaruh, pagar di atas dan gerbang persetujuan tetap berlaku.
- Agen dibatasi 6 langkah per kasus.
- Angka pada jawaban pencatat hanya dihitung bila ada lampiran. Sistem **tidak memeriksa keaslian lampiran**; pengawas harus membukanya.
- Admin mengelola akun, tetapi tidak bisa membuka kasus. Mengganti peran, menonaktifkan akun, atau mengganti kata sandi langsung mengakhiri sesi lama.
- Kata sandi disimpan sebagai hash scrypt. Masuk dihentikan 15 menit setelah 5 kali gagal. Lupa kata sandi admin: `python -m app.kelola atur-ulang-sandi admin` dari folder `backend`.
- Transaksi yang salah unggah bisa dibatalkan selama belum menjadi temuan; isinya tetap tersimpan di jejak audit.

## Evaluasi

500 transaksi uji sintetis, 62 di antaranya anomali. Ambang dipilih di data validasi yang terpisah.

| Versi | Precision | Recall | Salah tuduh |
| --- | --- | --- | --- |
| Aturan saja | 0,710 | 0,790 | 4,6% |
| Aturan + model | 0,716 | 0,935 | 5,3% |

Yang perlu disampaikan jujur saat presentasi:

- Data dibuat dengan pembangkit yang ditulis bersama aturannya, jadi angkanya kemungkinan lebih baik daripada di dunia nyata. Mintalah anggota yang tidak membuat model menyusun kasus uji tambahan.
- Kenaikan recall hampir seluruhnya datang dari satu jenis anomali: harga dan jumlah yang masing-masing masih di bawah ambang.
- Versi pertama model memakai lima fitur dan tidak menambah manfaat apa pun. Tiga fitur yang sudah dicakup aturan dibuang berdasarkan data validasi, toleransi transfer dinaikkan ke Rp6.500, lalu kumpulan uji diganti dengan benih baru sebelum dinilai lagi.
- Pemilihan alat 20/20 adalah hasil mode aturan, yang memakai pemetaan tetap. **Mode AI belum dinilai** karena membutuhkan kunci API.

Mengulang evaluasi, dari folder `backend`:

```bash
python -m skrip.latih_evaluasi
python -m skrip.evaluasi_agen --llm   # memakai kuota Gemini
```

## Pengujian

```bash
# dari folder backend
pip install -r requirements-dev.txt
python -m pytest
```

GitHub Actions menjalankan seluruh uji di SQLite dan PostgreSQL, membangun container, lalu memastikan aplikasi dapat dimulai dan dimasuki. Untuk mengulang di PostgreSQL sendiri, isi `UJI_DATABASE_URL` dengan database kosong khusus uji; **isinya akan ditimpa**.

Mode AI diuji dengan server Gemini tiruan: pemilihan alat, model yang mencoba membebaskan kasus, kalimat menuduh, batas langkah, dan kuota habis.

## Lisensi dan ucapan terima kasih

Hak cipta © 2026 tim titut penakluk gdgoc. Panitia Tech League 2026 boleh memublikasikan karya ini untuk dokumentasi dan promosi nonkomersial dengan mencantumkan nama tim.

Pustaka pihak ketiga: React, Vite, FastAPI, SQLAlchemy, Pydantic (MIT); Uvicorn, HTTPX, scikit-learn, NumPy, joblib, python-dotenv (BSD); python-multipart (Apache-2.0); Psycopg (LGPL-3.0); huruf Hanken Grotesk (OFL-1.1). Layanan: Gemini API dan Supabase. Rujukan desain dicatat di [docs/desain.md](docs/desain.md). Seluruh data contoh fiktif.
