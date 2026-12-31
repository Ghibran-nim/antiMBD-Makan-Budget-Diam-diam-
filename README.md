# antiMBD (Makan Budget Diam-diam)

> Agen AI pemeriksa pengeluaran organisasi: menemukan transaksi yang perlu dijelaskan, menyelidikinya dengan alat, lalu menyerahkan keputusan kepada manusia.

antiMBD **tidak memvonis korupsi dan tidak menjatuhkan sanksi**. Agen hanya menilai dan mengusulkan; setiap aksi berdampak (kirim klarifikasi, tahan dana, teruskan, tutup kasus) baru berjalan setelah pengawas menyetujuinya, dan semuanya tercatat di jejak audit yang tahan ubah.

Dibuat untuk Tech League 2026.

## Daftar isi

1. [Project Header](#antimbd-makan-budget-diam-diam) (bagian ini)
2. [Key Features](#2-key-features)
3. [Tech Stack](#3-tech-stack)
4. [System Prerequisites](#4-system-prerequisites)
5. [Environment Variables](#5-environment-variables)
6. [Getting Started](#6-getting-started)
7. [Usage Example](#7-usage-example)
8. [Demo Credentials](#8-demo-credentials)
9. [License & Acknowledgments](#9-license--acknowledgments)

## 2. Key Features

- **Deteksi hibrida.** Delapan aturan pasti (harga di atas acuan, jumlah melebihi kebutuhan, nota ganda, selisih transfer, transaksi dipecah, pagu terlampaui, perkalian salah, bukti kurang) ditambah model **Isolation Forest** untuk pola yang lolos dari tiap aturan.
- **Agen dengan *function calling*.** Gemini memilih dan memanggil **9 alat baca-saja**, termasuk `cari_harga_pasar_internet` yang memakai **Google Search grounding** untuk perkiraan harga pasar dengan tautan sumber asli. Alat ini hanya informasi tambahan dan **selalu punya cadangan**: tanpa kunci API, kena batas laju, atau lebih dari 8 detik, hasilnya otomatis memakai tabel `harga_acuan` lokal (`status: fallback_lokal`).
- **Human-in-the-Loop sungguhan.** Agen tidak punya alat untuk bertindak. Ia hanya membuat usulan; `aksi.jalankan` menolak apa pun yang belum disetujui pengawas. Pengawas dapat menyetujui, mengubah (isi awal tetap tersimpan), atau menolak dengan alasan.
- **Jejak eksekusi agen (Agent Trace).** Tiap alat yang dipanggil tampil sebagai timeline bernomor, lengkap dengan perbandingan angka, tautan sumber internet yang bisa diklik, kesimpulan agen, dan gerbang persetujuan.
- **Baca nota dari foto.** Gemini membaca gambar nota; hasilnya baru dipakai setelah dikonfirmasi pencatat.
- **Siklus klarifikasi.** Pertanyaan agen sampai ke pencatat, jawaban berlampiran memicu pemeriksaan ulang otomatis.
- **Jejak audit berantai SHA-256.** Mengubah atau menghapus satu baris merusak hash baris berikutnya; keutuhan bisa diperiksa dari antarmuka.
- **Pagar pengaman.** Model boleh lebih berhati-hati daripada hasil alat, tidak boleh lebih longgar; tes wajib yang terlewat dijalankan otomatis; kalimat yang menuduh diganti ringkasan netral; agen dibatasi 6 langkah per kasus.
- **Tetap jalan tanpa AI.** Mode aturan berjalan tanpa kunci API atau saat layanan AI gagal.

## 3. Tech Stack

```mermaid
flowchart LR
  UI[React] --> API[FastAPI]
  API --> D[Aturan + Isolation Forest]
  D --> A[Agen]
  A <--> T[9 alat baca-saja]
  T -.-> W[(Google Search grounding)]
  A --> U[Usulan aksi]
  U --> G{Gerbang persetujuan}
  G -- disetujui pengawas --> X[Klarifikasi / tahan dana / teruskan / tutup]
  X --> P[Jawaban pencatat] --> A
  API & A & G --> L[(Basis data + jejak audit)]
```

| Bagian | Pilihan | Alasan |
| --- | --- | --- |
| Antarmuka | React 19 + Vite 8 | Hasil build statis, bisa dilayani langsung oleh backend |
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2, `httpx` | Satu bahasa dengan model; validasi masukan bawaan |
| Basis data | SQLite lokal, PostgreSQL/Supabase lewat `DATABASE_URL` | Lokal tanpa pemasangan; skema sama. Berkas disimpan di basis data |
| Model ML | scikit-learn `IsolationForest` | Cukup dilatih dengan transaksi normal, tanpa label kecurangan |
| AI | **Google Gemini REST API** (`generateContent`): function calling, baca gambar nota, Google Search grounding. Model bawaan `gemini-2.5-flash` | Dipanggil langsung lewat `httpx`, tanpa SDK |
| Deployment | Docker, Render | `Dockerfile` dan `render.yaml` siap pakai |
| Pengujian | pytest, Gemini tiruan (`httpx.MockTransport`) | Semua uji berjalan tanpa jaringan dan tanpa kunci API |

| Berkas di `backend/app` | Isi |
| --- | --- |
| `deteksi.py`, `model.py`, `konteks.py` | Aturan, model, dan hitungan bersama |
| `alat.py` | 8 alat tes transaksi + alat informasi `cari_harga_pasar_internet` |
| `agen.py` | Perulangan agen, kesimpulan, pagar pengaman |
| `gemini.py` | Klien REST Gemini: function calling, baca nota, pencarian harga |
| `aksi.py` | Gerbang persetujuan, satu-satunya tempat aksi dijalankan |
| `layanan.py` | Pemeriksaan di latar belakang, lanjut setelah gagal |
| `audit.py` | Jejak audit berantai |

### Dari mana harga pembanding berasal

| Sumber | Dipakai oleh | Catatan |
| --- | --- | --- |
| Tabel `harga_acuan` (CSV) | `kueri_harga_acuan`, aturan harga tinggi | Batas wajar 1,30× |
| Median transaksi vendor lain, ±45 hari | `kueri_harga_acuan` | Minimal 2 pembanding |
| Angka pada jawaban pencatat | `kueri_harga_acuan` | Hanya dihitung bila ada lampiran |
| Pencarian internet (Google Search grounding) | `cari_harga_pasar_internet` | **Informasi tambahan**, tidak ikut menentukan keluaran atau usulan. Hasil tanpa sumber web ditolak karena hanya tebakan model |

## 4. System Prerequisites

| Kebutuhan | Keterangan |
| --- | --- |
| Python | 3.12 atau lebih baru |
| Node.js | 22 atau lebih baru (untuk membangun antarmuka) |
| Sistem operasi | Windows (ada skrip `mulai.ps1`), Linux, atau macOS |
| Kunci API Gemini | *Opsional.* Buat gratis di [Google AI Studio](https://aistudio.google.com/apikey). Tanpa kunci, aplikasi berjalan dalam mode aturan |
| PostgreSQL / Supabase | *Opsional.* Bawaannya SQLite lokal |
| Docker | *Opsional,* untuk deployment |
| Koneksi internet | Hanya untuk mode AI dan pencarian harga |

> **Privasi.** Dalam mode AI, data kasus yang diselidiki, gambar nota, dan nama barang yang dicari harganya dikirim ke Google. Pakai data fiktif untuk demo.

## 5. Environment Variables

Salin `.env.example` menjadi `.env`. Berkas `.env` tidak ikut ke git. Variabel yang sudah ada di lingkungan lebih diutamakan daripada isi `.env`.

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `SECRET_KEY` | acak tiap start | Penandatangan token masuk. **Wajib** diisi di server agar sesi tidak hangus saat restart |
| `DATABASE_URL` | SQLite `antimbd.db` | `postgresql://...` untuk PostgreSQL/Supabase |
| `GEMINI_API_KEY` | kosong | Kosong = mode aturan, nota diisi manual, alat internet memakai data lokal |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Model Gemini API publik; harus mendukung function calling dan Google Search grounding |
| `GEMINI_URL` | `https://generativelanguage.googleapis.com/v1beta` | Alamat dasar API (diganti hanya untuk pengujian) |
| `MODE_DEMO` | `1` | `1` menyediakan akun dan data demo; ubah ke `0` untuk data sungguhan |
| `BATAS_PERSETUJUAN` | `5000000` | Batas persetujuan (Rp) untuk mendeteksi transaksi yang dipecah |
| `MAKS_LANGKAH_AGEN` | `6` | Batas pemanggilan alat per kasus |
| `ASAL_CORS` | kosong | Alamat antarmuka bila dipisah dari backend |
| `PORT` | `8000` | Port server (`mulai.ps1` dan Docker) |
| `ANTIMBD_VENV` | `~\.antimbd\venv` | Lokasi venv untuk `mulai.ps1` |
| `UJI_DATABASE_URL` | SQLite sementara | PostgreSQL **kosong** khusus uji; isinya akan ditimpa |

Batas waktu pencarian internet adalah 8 detik (`BATAS_WAKTU_PENCARIAN` di `backend/app/konfigurasi.py`).

## 6. Getting Started

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1
```

Linux atau macOS:

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm ci && npm run build)
.venv/bin/uvicorn app.main:app --app-dir backend --port 8000
```

Buka <http://localhost:8000>. Dua tombol di halaman masuk adalah akun demo.

### Mengaktifkan AI (Gemini)

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1 -Gemini
```

Perintah ini meminta kunci API, memeriksanya, lalu menyimpannya di `.env`. Di sistem lain, isi `GEMINI_API_KEY` di `.env`. Setelah itu pilihan **AI** muncul di halaman Pemeriksaan.

### Memakai Supabase

Dengan ID proyek dari alamat dashboard Supabase:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1 -Supabase ID_PROYEK
```

Perintah ini meminta kata sandi database, mencari pooler yang tepat, membuat 13 tabel, dan mengisi data demo bila masih kosong. Alamatnya disimpan di `.env`. Wilayah selain Singapura: `python -m app.hubungkan ID_PROYEK WILAYAH` dari folder `backend`.

Semua tabel memakai Row Level Security dan haknya dicabut dari peran `anon` dan `authenticated`, sehingga tidak bisa dibaca lewat API publik Supabase. Hanya backend yang mengaksesnya.

### Pengujian

```bash
# dari folder backend
pip install -r requirements-dev.txt
python -m pytest
```

Mode AI dan alat pencarian internet diuji dengan server Gemini tiruan: pemilihan alat, model yang mencoba membebaskan kasus, kalimat menuduh, batas langkah, kuota habis, batas waktu, hasil tanpa sumber, dan fallback ke data lokal. Seluruh uji juga lulus di PostgreSQL 16 (isi `UJI_DATABASE_URL`).

### Deployment

`Dockerfile` memuat antarmuka dan backend dalam satu layanan; `render.yaml` siap dipakai di Render. Isi `DATABASE_URL` dengan alamat **Session pooler** dari tombol **Connect** di Supabase. Jalankan **satu worker saja**, karena kunci jejak audit berada di memori proses.

## 7. Usage Example

Skenario demo lengkap (data fiktif, 62 transaksi):

1. Masuk sebagai **pengawas**, klik **Muat data demo**, pilih mode **AI** (atau *Aturan*), lalu **Periksa transaksi**. Dari 62 transaksi, 12 ditandai.
2. Buka **Temuan**, pilih *Nasi kotak* (TRX-049). Pada panel **Jejak eksekusi agen** terlihat urutan alat yang dipanggil. Dalam mode AI, langkah **Harga pasar di internet** menampilkan median, rentang, dan tautan sumber yang bisa diklik; bila internet tidak tersedia, langkah itu menampilkan lencana *Cadangan: data lokal*.
3. Perhatikan lencana kuning **Menunggu persetujuan pengawas**. Klik **Ubah usulan**, sunting pertanyaannya, lalu **Setujui perubahan**.
4. Di tab baru, masuk sebagai **pencatat**. Jawab klarifikasi, isi harga pembanding `39.500`, dan lampirkan gambar atau PDF.
5. Kembali ke tab pengawas: kasus menjadi *Terjelaskan* dan agen mengusulkan penutupan. Klik **Setujui penutupan**.
6. Pilih *Brosur* (TRX-052), kasus nota ganda. Teruskan lewat **Ubah usulan**, dengan aksi *Teruskan kasus*.
7. Buka **Jejak audit**, lalu klik **Periksa keutuhan**.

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

Contoh hasil alat `cari_harga_pasar_internet` (bagian `data` pada jejak):

```json
{
  "status": "berhasil",
  "rentang_harga_bawah": 30000,
  "rentang_harga_atas": 45000,
  "estimasi_median": 38000,
  "sumber_url": ["https://..."],
  "acuan_lokal": 25000
}
```

Saat gagal, `status` menjadi `fallback_lokal`, ketiga angka berisi harga acuan lokal, `sumber_url` kosong, dan `alasan_fallback` menjelaskan penyebabnya.

### Format CSV

Contoh lengkap ada di `data/demo`. Pemisah koma atau titik koma, tanggal `YYYY-MM-DD` atau `DD/MM/YYYY`, dan angka `1250000` atau `1.250.000` diterima. Bila satu baris salah, seluruh berkas ditolak beserta daftar barisnya.

### Kendali manusia dan pengamanan

- Agen tidak punya alat untuk mengirim, menahan, atau menutup. Agen hanya membuat usulan; `aksi.jalankan` menolak apa pun yang belum disetujui pengawas.
- Peran dipisah: pencatat mengunggah dan menjawab, pengawas memeriksa dan memutuskan. Pemeriksaan peran dilakukan di backend.
- Isi nota dan keterangan dikirim ke model sebagai data. Pencarian internet hanya boleh memakai nama barang dan satuan yang ada pada kasus, dan hanya angka serta tautan dari metadata grounding yang dipakai; teks halaman web tidak diteruskan ke agen.
- Angka pada jawaban pencatat hanya dihitung bila ada lampiran. Sistem **tidak memeriksa keaslian lampiran**; pengawas harus membukanya.

### Evaluasi

500 transaksi uji sintetis, 62 di antaranya anomali. Ambang dipilih di data validasi yang terpisah.

| Versi | Precision | Recall | Salah tuduh |
| --- | --- | --- | --- |
| Aturan saja | 0,710 | 0,790 | 4,6% |
| Aturan + model | 0,716 | 0,935 | 5,3% |

Yang perlu disampaikan jujur:

- Data dibuat dengan pembangkit yang ditulis bersama aturannya, jadi angkanya kemungkinan lebih baik daripada di dunia nyata.
- Kenaikan recall hampir seluruhnya datang dari satu jenis anomali: harga dan jumlah yang masing-masing masih di bawah ambang.
- Pemilihan alat 20/20 adalah hasil mode aturan, yang memakai pemetaan tetap. **Mode AI belum dinilai** karena membutuhkan kunci API. Alat pencarian internet tidak ikut dinilai karena sengaja tidak memengaruhi keluaran.

Mengulang evaluasi, dari folder `backend`:

```bash
python -m skrip.latih_evaluasi
python -m skrip.evaluasi_agen --llm   # memakai kuota Gemini
```

## 8. Demo Credentials

Akun demo **tidak memakai kata sandi** dan hanya aktif bila `MODE_DEMO=1` (bawaan).

| Akun | Username | Peran | Bisa |
| --- | --- | --- | --- |
| Pengawas Demo | `demo-pengawas` | `pengawas` | Menjalankan pemeriksaan, memutuskan usulan agen, melihat temuan dan jejak audit |
| Pencatat Demo | `demo-pencatat` | `pencatat` | Mengunggah CSV dan nota, mengonfirmasi hasil baca nota, menjawab klarifikasi |

**Cara berganti peran:**

- Di halaman masuk, klik **Masuk sebagai pengawas demo** atau **Masuk sebagai pencatat demo**.
- Sesi disimpan **per tab**, jadi buka dua tab untuk memakai dua peran sekaligus (seperti pada skenario demo). Untuk berganti di tab yang sama, klik **Keluar** di pojok kanan atas lalu masuk dengan peran lain.

**Tombol muat data demo:** masuk sebagai pengawas, buka halaman **Pemeriksaan**, lalu klik **Muat data demo**. Tombol ini mengganti semua transaksi, temuan, dan klarifikasi dengan data fiktif dari `data/demo` (jejak audit dipertahankan) dan meminta konfirmasi bila sudah ada data. Tombol hanya muncul saat `MODE_DEMO=1`.

**Untuk data sungguhan,** atur `MODE_DEMO=0` dan buat akun dari folder `backend`:

```bash
python -m app.kelola tambah-pengguna USERNAME "Nama Lengkap" pengawas
```

## 9. License & Acknowledgments

**Lisensi:** proyek ini dilisensikan di bawah [MIT License](LICENSE) (© 2026 Tim antiMBD).

**Ucapan terima kasih:**

- Penyelenggara **Tech League 2026**.
- [Google Gemini API](https://ai.google.dev/) untuk function calling, pembacaan gambar, dan Google Search grounding.
- [FastAPI](https://fastapi.tiangolo.com/), [SQLAlchemy](https://www.sqlalchemy.org/), dan [HTTPX](https://www.python-httpx.org/).
- [React](https://react.dev/) dan [Vite](https://vite.dev/), serta [Archivo](https://fontsource.org/fonts/archivo) dari Fontsource.
- [scikit-learn](https://scikit-learn.org/) untuk Isolation Forest.
- [Supabase](https://supabase.com/) dan [Render](https://render.com/) untuk basis data dan hosting.
- Semua data dalam `data/demo` adalah **fiktif**.
