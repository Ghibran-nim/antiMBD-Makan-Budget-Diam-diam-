# antiMBD (Makan Budget Diam-diam)

Agen pemeriksa pengeluaran organisasi. Aplikasi menemukan transaksi yang perlu dijelaskan, menyelidikinya dengan alat yang sesuai, lalu menyerahkan keputusan kepada pengawas. antiMBD tidak memvonis korupsi dan tidak menjatuhkan sanksi.

## Menjalankan

Butuh Python 3.12+ dan Node 22+. Di Windows:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1
```

Di Linux atau macOS:

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm ci && npm run build)
.venv/bin/uvicorn app.main:app --app-dir backend --port 8000
```

Buka http://localhost:8000. Dua tombol di halaman masuk adalah akun demo.

### AI yang dilatih sendiri

Semua model dilatih di proyek ini, berjalan lokal, dan tidak membutuhkan kunci API atau kuota. Data pengeluaran tidak dikirim ke layanan AI luar.

| Model | Tugas | Dilatih dengan |
| --- | --- | --- |
| Isolation Forest | Menandai gabungan harga dan jumlah yang tidak biasa | 3.000 transaksi normal sintetis |
| Random Forest pemilih tes | Menentukan tes berikutnya dari hasil tes sebelumnya, dan kapan berhenti | 3.060 kasus sintetis beserta hasil kedelapan tesnya |
| Random Forest pengurut | Menentukan kasus yang diperiksa lebih dulu | Kasus yang sama |

Bobotnya ada di `backend/app/*.joblib`. Untuk melatih ulang, jalankan dari folder `backend`:

```bash
python -m skrip.latih_evaluasi   # detektor
python -m skrip.latih_agen       # agen, sekitar 1 menit
```

Kesimpulan, ringkasan, dan pertanyaan disusun dari hasil tes dengan aturan yang bisa dijelaskan, bukan ditulis model. Data nota diisi pengguna sambil melihat gambarnya. Mode **Aturan tetap** disediakan sebagai pembanding.

### Memakai Supabase

Di Windows, dengan ID proyek dari alamat dashboard Supabase:

```powershell
powershell -ExecutionPolicy Bypass -File mulai.ps1 -Supabase ID_PROYEK
```

Perintah ini meminta kata sandi database, mencari pooler yang tepat, membuat 13 tabel, dan mengisi data demo bila masih kosong. Alamatnya disimpan di `.env`, jadi berikutnya cukup jalankan `mulai.ps1`. Wilayah selain Singapura: `python -m app.hubungkan ID_PROYEK WILAYAH` dari folder `backend`.

Semua tabel memakai Row Level Security dan haknya dicabut dari peran `anon` dan `authenticated`, sehingga tidak bisa dibaca lewat API publik Supabase. Hanya backend yang mengaksesnya.

## Skenario demo

1. Masuk sebagai **pengawas**, klik **Muat data demo**, lalu **Periksa**. Dari 62 transaksi, 12 ditandai.
2. Buka **Temuan**, pilih *Nasi kotak* (TRX-049). Klik **Ubah**, sunting pertanyaannya, lalu **Setujui perubahan**.
3. Buka tab baru dan masuk sebagai **pencatat**. Jawab klarifikasi, isi harga pembanding `39.500`, dan lampirkan gambar atau PDF.
4. Kembali ke tab pengawas: kasus menjadi *Terjelaskan* dan agen mengusulkan penutupan. Klik **Setujui**.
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

| Bagian | Pilihan | Alasan |
| --- | --- | --- |
| Antarmuka | React + Vite | Hasil build statis, bisa dilayani langsung oleh backend |
| Backend | FastAPI | Satu bahasa dengan model; validasi masukan bawaan |
| Basis data | SQLite lokal, PostgreSQL lewat `DATABASE_URL` | Lokal tanpa pemasangan; skema sama. Berkas disimpan di basis data, jadi tidak hilang saat server diganti |
| Model | Isolation Forest | Cukup dilatih dengan transaksi normal, tanpa label kecurangan |
| Agen | Random Forest pemilih tes, dilatih sendiri | Tanpa biaya dan kuota, data tidak keluar, dan setiap pilihan punya angka peluang yang tercatat |

| Berkas di `backend/app` | Isi |
| --- | --- |
| `deteksi.py`, `model.py`, `konteks.py` | Aturan, model, dan hitungan bersama |
| `alat.py` | Alat agen |
| `otak.py` | Model agen: fitur, pelatihan, pemilihan tes |
| `agen.py` | Perulangan agen, kesimpulan, pagar pengaman |
| `aksi.py` | Gerbang persetujuan, satu-satunya tempat aksi dijalankan |
| `layanan.py` | Pemeriksaan di latar belakang, lanjut setelah gagal |
| `audit.py` | Jejak audit berantai |

## Kendali manusia dan pengamanan

- Agen tidak punya alat untuk mengirim, menahan, atau menutup. Agen hanya membuat usulan; `aksi.jalankan` menolak apa pun yang belum disetujui pengawas.
- Pengawas dapat menyetujui, mengubah, atau menolak. Isi awal usulan tetap tersimpan.
- Peran dipisah: pencatat mengunggah dan menjawab, pengawas memeriksa dan memutuskan. Pemeriksaan peran dilakukan di backend.
- Model hanya memilih apa yang diperiksa. Tes wajib untuk setiap sinyal selalu dijalankan, jadi model yang keliru tidak bisa meloloskan kasus.
- Model dibatasi 6 tes per kasus.
- Angka pada jawaban pencatat hanya dihitung bila ada lampiran. Sistem **tidak memeriksa keaslian lampiran**; pengawas harus membukanya.

## Format CSV

Contoh lengkap ada di `data/demo`. Pemisah koma atau titik koma, tanggal `YYYY-MM-DD` atau `DD/MM/YYYY`, dan angka `1250000` atau `1.250.000` diterima. Bila satu baris salah, seluruh berkas ditolak beserta daftar barisnya.

## Evaluasi

500 transaksi uji sintetis, 62 di antaranya anomali. Ambang dipilih di data validasi yang terpisah.

| Versi | Precision | Recall | Salah tuduh |
| --- | --- | --- | --- |
| Aturan saja | 0,710 | 0,790 | 4,6% |
| Aturan + model | 0,716 | 0,935 | 5,3% |

Pemilihan tes pada 1.079 kasus uji sintetis:

| Pemilih | Masalah terungkap | Tes per kasus | Tes yang berguna |
| --- | --- | --- | --- |
| Aturan tetap | 89,8% | 1,06 | 96,5% |
| **Model terlatih** | **96,0%** | 1,14 | 96,7% |
| Semua tes dijalankan | 100% | 8,00 | 14,3% |

Kelebihan model datang dari masalah tambahan yang tidak disebut sinyal, misalnya pagu yang sudah lama terlampaui pada kasus nota ganda.

Yang perlu disampaikan jujur saat presentasi:

- Data dibuat dengan pembangkit yang ditulis bersama aturannya, jadi angkanya kemungkinan lebih baik daripada di dunia nyata. Mintalah anggota yang tidak membuat model menyusun kasus uji tambahan.
- Kenaikan recall hampir seluruhnya datang dari satu jenis anomali: harga dan jumlah yang masing-masing masih di bawah ambang.
- Versi pertama model memakai lima fitur dan tidak menambah manfaat apa pun. Tiga fitur yang sudah dicakup aturan dibuang berdasarkan data validasi, toleransi transfer dinaikkan ke Rp6.500, lalu kumpulan uji diganti dengan benih baru sebelum dinilai lagi.

- Pengurut mencapai AUC 0,98, tetapi label dan datanya berasal dari pembangkit yang sama. Anggap itu bukti bahwa pelatihannya berjalan, bukan ukuran di dunia nyata.
- Hasil pertama model agen adalah 97% berbanding 64%, dan ternyata menghitung akar masalah yang sama dua kali. Definisinya diperbaiki, model dilatih ulang, dan kumpulan uji diganti.

Mengulang evaluasi, dari folder `backend`:

```bash
python -m skrip.latih_evaluasi
python -m skrip.latih_agen
```

## Pengujian

```bash
# dari folder backend
pip install -r requirements-dev.txt
python -m pytest
```

Seluruh uji juga lulus di PostgreSQL 16. Untuk mengulanginya, isi `UJI_DATABASE_URL` dengan database kosong khusus uji; **isinya akan ditimpa**.

Termasuk uji bahwa model yang rusak sekalipun tidak bisa meloloskan kasus.

## Deployment

`Dockerfile` memuat antarmuka dan backend dalam satu layanan; `render.yaml` siap dipakai di Render. Isi `DATABASE_URL` dengan alamat **Session pooler** dari tombol **Connect** di Supabase. Jalankan satu worker saja, karena kunci jejak audit berada di memori proses.

Untuk data sungguhan, atur `MODE_DEMO=0` dan buat akun dari folder `backend`:

```bash
python -m app.kelola tambah-pengguna USERNAME "Nama Lengkap" pengawas
```
