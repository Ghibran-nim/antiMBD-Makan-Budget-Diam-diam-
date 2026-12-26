"""Menulis CSV demo ke data/demo:  python -m skrip.buat_demo   (semua nama dan angka fiktif)"""
import csv
import random
from datetime import date, timedelta

from app.konfigurasi import AKAR
from app.sintetis import KATALOG

R = random.Random(11)
KAT = {b[0]: b for b in KATALOG}
VENDOR = ["Toko Sumber Rejeki", "CV Karya Mandiri", "UD Berkah Jaya", "Toko Sinar Abadi", "CV Tunas Harapan", "Toko Maju Bersama"]
UNIT = {"Divisi Acara": 220, "Divisi Konsumsi": 260, "Divisi Logistik": 200, "Divisi Humas": 180, "Divisi Pendidikan": 160}
trx, bukti = [], []


def beli(tgl, unit, barang, jumlah, harga, vendor, orang, *, total=None, transfer=None, nomor=None, nota=True, ket=""):
    n = len(trx) + 1
    _, satuan, kategori, *_ = KAT[barang]
    total = jumlah * harga if total is None else total
    kode = f"NOTA-{n:03d}"
    trx.append([f"TRX-{n:03d}", tgl, unit, kategori, barang, jumlah, satuan, harga, total, vendor, orang, "transfer", kode if nota else "", ket])
    if nota:
        bukti.append([kode, nomor or f"{vendor.split()[1][:2].upper()}/{2600 + n}", vendor, tgl, total, transfer or total, 0])


def main():
    awal = date(2026, 9, 1)
    for i in range(48):
        barang = R.choice([b for b in KATALOG if b[0] != "Tiket bus"])
        unit = R.choice(list(UNIT))
        orang = R.randint(40, 150)
        harga = round(barang[3] * R.uniform(0.92, 1.07) / 100) * 100
        jumlah = max(1, round(orang * barang[4] * R.uniform(0.82, 0.99)))
        beli(awal + timedelta(days=i * 2), unit, barang[0], jumlah, harga, VENDOR[i % 6], orang)
    d = date
    # Bisa dijelaskan dengan penawaran pembanding (adegan "ternyata sah" di video)
    beli(d(2026, 10, 12), "Divisi Konsumsi", "Nasi kotak", 120, 41000, "Dapur Nusantara", 120, ket="Menu khusus tamu undangan")
    beli(d(2026, 10, 15), "Divisi Logistik", "Kaos panitia", 180, 66000, "CV Karya Mandiri", 100)
    # Nota yang sama dipakai dua kali
    beli(d(2026, 10, 18), "Divisi Humas", "Brosur", 300, 2500, "Toko Sinar Abadi", 160, nomor="SA/8841")
    beli(d(2026, 11, 3), "Divisi Humas", "Brosur", 300, 2500, "Toko Sinar Abadi", 160, nomor="SA/8841")
    # Transfer lebih besar dari nota
    beli(d(2026, 10, 21), "Divisi Acara", "Modul pelatihan", 100, 28500, "CV Tunas Harapan", 105, transfer=3850000)
    # Tiga pembelian berdekatan di bawah batas persetujuan Rp5 juta
    for hari, barang, jumlah, harga, orang in ((2, "Kaos panitia", 70, 65000, 72), (4, "Tas peserta", 130, 36000, 135), (6, "Kaos panitia", 72, 65000, 75)):
        beli(d(2026, 11, hari), "Divisi Acara", barang, jumlah, harga, "UD Berkah Jaya", orang)
    # Harga dan jumlah masing-masing di bawah ambang; hanya model yang menandai
    beli(d(2026, 11, 9), "Divisi Pendidikan", "Snack box", 163, 15300, "Toko Maju Bersama", 150)
    beli(d(2026, 11, 12), "Divisi Logistik", "Buku catatan", 90, 15000, "Toko Sumber Rejeki", 95, nota=False)
    beli(d(2026, 11, 14), "Divisi Pendidikan", "Sertifikat cetak", 140, 7000, "Toko Sinar Abadi", 145, total=1180000)
    # Harga pasar memang naik: tiga vendor memberi harga serupa
    for i, (v, h) in enumerate((("PO Lintas Kota", 121000), ("PO Mitra Wisata", 124000), ("PO Jaya Trans", 126000))):
        beli(d(2026, 11, 18 + i), "Divisi Acara", "Tiket bus", 38 + i, h, v, 42)

    tujuan = AKAR / "data" / "demo"
    tujuan.mkdir(parents=True, exist_ok=True)

    def tulis(nama, kepala, baris):
        with open(tujuan / f"{nama}.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(kepala)
            w.writerows(baris)

    pagu = {}
    for t in trx:
        pagu[(t[2], t[3])] = pagu.get((t[2], t[3]), 0) + t[8]
    # Satu pagu sengaja dibuat terlampaui
    lewat = ("Divisi Humas", "Cetak")
    tulis("anggaran", ["unit_kerja", "kategori", "nominal"],
          [[u, kat, round(n * (0.8 if (u, kat) == lewat else 1.25) / 1e5) * 100000] for (u, kat), n in sorted(pagu.items())])
    tulis("harga_acuan", ["barang", "satuan", "harga", "kebutuhan_per_orang", "sumber"],
          [[b, s, h, q, "Survei harga fiktif, Agustus 2026"] for b, s, _, h, q in KATALOG])
    tulis("penerima", ["unit_kerja", "jumlah_terdaftar", "keterangan"], [[u, n, "Peserta dan panitia"] for u, n in UNIT.items()])
    tulis("bukti", ["id_bukti", "nomor_nota", "vendor", "tanggal", "total_nota", "nominal_transfer", "nominal_pengembalian"], bukti)
    tulis("transaksi", ["id_transaksi", "tanggal", "unit_kerja", "kategori", "barang", "jumlah", "satuan", "harga_satuan", "total",
                        "vendor", "jumlah_penerima", "metode_bayar", "id_bukti", "keterangan"], trx)
    print(len(trx), "transaksi")


if __name__ == "__main__":
    main()
