"""Membaca CSV: semua baris valid disimpan, atau tidak sama sekali."""
import csv
import hashlib
import io
import math
import re
from datetime import date, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .basisdata import (Anggaran, Bukti, HargaAcuan, Penerima, Transaksi, Unggahan, UnitKerja)


class GalatImpor(Exception):
    def __init__(self, daftar: list[str]):
        self.daftar = daftar
        super().__init__("; ".join(daftar[:3]))


def angka(teks: str) -> float:
    """Menerima 1250000, 1.250.000, 1.250.000,50, 1,250,000 dan Rp 1.250.000."""
    t = re.sub(r"(?i)rp\.?|\s", "", teks)
    if not re.fullmatch(r"-?[\d.,]*\d[\d.,]*", t):
        raise ValueError(f"'{teks}' bukan angka")
    if "." in t and "," in t:
        desimal = max(t.rfind("."), t.rfind(","))
        t = re.sub(r"[.,]", "", t[:desimal]) + "." + t[desimal + 1:]
    elif re.fullmatch(r"-?[1-9]\d{0,2}([.,]\d{3})+", t):
        t = re.sub(r"[.,]", "", t)
    else:
        t = t.replace(",", ".")
    nilai = float(t)
    if not math.isfinite(nilai) or abs(nilai) > 1e13:
        raise ValueError(f"'{teks}' di luar jangkauan")
    return nilai


def tanggal(teks: str) -> date:
    for f in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(teks.strip(), f).date()
        except ValueError:
            pass
    raise ValueError(f"tanggal '{teks}' harus YYYY-MM-DD atau DD/MM/YYYY")


KOLOM = {  # jenis: (wajib, opsional)
    "anggaran": (["unit_kerja", "kategori", "nominal"], []),
    "transaksi": (["tanggal", "unit_kerja", "kategori", "barang", "jumlah", "satuan", "harga_satuan",
                   "total", "vendor", "metode_bayar"],
                  ["id_transaksi", "jumlah_penerima", "id_bukti", "keterangan"]),
    "harga_acuan": (["barang", "satuan", "harga"], ["kebutuhan_per_orang", "sumber"]),
    "penerima": (["unit_kerja", "jumlah_terdaftar"], ["keterangan"]),
    "bukti": (["id_bukti", "nomor_nota", "vendor", "total_nota"],
              ["tanggal", "nominal_transfer", "nominal_pengembalian"]),
}
PANJANG = {"unit_kerja": 120, "kategori": 80, "barang": 160, "satuan": 40, "vendor": 160, "metode_bayar": 40,
           "id_transaksi": 60, "id_bukti": 60, "keterangan": 200, "sumber": 200, "nomor_nota": 80}


def baca_csv(isi: bytes, jenis: str) -> list[dict]:
    if len(isi) > k.MAKS_UKURAN_CSV:
        raise GalatImpor(["Berkas lebih dari 5 MB."])
    try:
        teks = isi.decode("utf-8-sig")
    except UnicodeDecodeError:
        teks = isi.decode("cp1252", errors="replace")
    kepala = teks.split("\n", 1)[0]
    pemisah = max(",;\t", key=kepala.count)
    pembaca = csv.DictReader(io.StringIO(teks), delimiter=pemisah)
    nama = [re.sub(r"\W+", "_", (n or "").strip().lower()).strip("_") for n in pembaca.fieldnames or []]
    pembaca.fieldnames = nama
    kurang = [w for w in KOLOM[jenis][0] if w not in nama]
    if kurang:
        raise GalatImpor([f"Kolom wajib tidak ada: {', '.join(kurang)}."])
    baris = []
    for b in pembaca:
        bersih = {kunci: (v or "").strip() for kunci, v in b.items() if isinstance(kunci, str) and not isinstance(v, list)}
        if any(bersih.values()):
            baris.append(bersih)
    if not baris:
        raise GalatImpor(["Berkas tidak berisi data."])
    if len(baris) > k.MAKS_BARIS_CSV:
        raise GalatImpor([f"Maksimal {k.MAKS_BARIS_CSV} baris per berkas."])
    return baris


def impor(db: Session, jenis: str, isi: bytes, nama_berkas: str) -> int:
    """Menambahkan data ke sesi tanpa commit; pemanggil yang mencatat audit dan commit."""
    sidik = hashlib.sha256(isi).hexdigest()
    if db.scalar(select(Unggahan.id).where(Unggahan.sidik == sidik, Unggahan.jenis == jenis)):
        raise GalatImpor(["Berkas yang sama persis sudah pernah diunggah."])
    baris = baca_csv(isi, jenis)
    unit = {u.nama.lower(): u for u in db.scalars(select(UnitKerja))}
    galat, objek = [], []

    def ambil_unit(nama: str) -> UnitKerja:
        if nama.lower() not in unit:
            unit[nama.lower()] = UnitKerja(nama=nama)
            db.add(unit[nama.lower()])
            db.flush()
        return unit[nama.lower()]

    kode_ada: set[str] = set()
    if jenis in ("transaksi", "bukti"):
        kode_ada = set(db.scalars(select(Transaksi.kode if jenis == "transaksi" else Bukti.kode)))
    urut = len(kode_ada)

    for i, b in enumerate(baris, start=2):
        try:
            for w in KOLOM[jenis][0]:
                if not b.get(w) and not (jenis == "bukti" and w == "nomor_nota"):
                    raise ValueError(f"kolom {w} kosong")
            for kolom, maks in PANJANG.items():
                if len(b.get(kolom, "")) > maks:
                    raise ValueError(f"kolom {kolom} lebih dari {maks} karakter")

            def num(kolom, minimum=0.0, wajib=True):
                if not b.get(kolom):
                    if wajib:
                        raise ValueError(f"kolom {kolom} kosong")
                    return None
                v = angka(b[kolom])
                if v < minimum:
                    raise ValueError(f"{kolom} tidak boleh kurang dari {minimum:g}")
                return v

            if jenis == "anggaran":
                objek.append(Anggaran(unit_id=ambil_unit(b["unit_kerja"]).id, kategori=b["kategori"], nominal=num("nominal")))
            elif jenis == "harga_acuan":
                objek.append(HargaAcuan(barang=b["barang"], satuan=b["satuan"], harga=num("harga", 1),
                                        kebutuhan_per_orang=num("kebutuhan_per_orang", 0.0001, False),
                                        sumber=b.get("sumber", "")))
            elif jenis == "penerima":
                objek.append(Penerima(unit_id=ambil_unit(b["unit_kerja"]).id,
                                      jumlah_terdaftar=int(num("jumlah_terdaftar")), keterangan=b.get("keterangan", "")))
            elif jenis == "bukti":
                kode = b["id_bukti"]
                if kode in kode_ada:
                    raise ValueError(f"id_bukti {kode} sudah ada")
                kode_ada.add(kode)
                objek.append(Bukti(kode=kode, nomor_nota=b["nomor_nota"], vendor=b["vendor"],
                                   tanggal=tanggal(b["tanggal"]) if b.get("tanggal") else None,
                                   total_nota=num("total_nota"), nominal_transfer=num("nominal_transfer", 0, False),
                                   nominal_pengembalian=num("nominal_pengembalian", 0, False) or 0))
            else:
                kode = b.get("id_transaksi", "")
                if not kode:
                    urut += 1
                    while f"TRX-{urut:04d}" in kode_ada:
                        urut += 1
                    kode = f"TRX-{urut:04d}"
                elif kode in kode_ada:
                    raise ValueError(f"id_transaksi {kode} sudah ada")
                kode_ada.add(kode)
                penerima = num("jumlah_penerima", 0, False)
                objek.append(Transaksi(
                    kode=kode, tanggal=tanggal(b["tanggal"]), unit_id=ambil_unit(b["unit_kerja"]).id,
                    kategori=b["kategori"], barang=b["barang"], jumlah=num("jumlah", 0.0001), satuan=b["satuan"],
                    harga_satuan=num("harga_satuan"), total=num("total"), vendor=b["vendor"],
                    jumlah_penerima=int(penerima) if penerima else None, metode_bayar=b["metode_bayar"].lower(),
                    kode_bukti=b.get("id_bukti", ""), keterangan=b.get("keterangan", "")))
        except ValueError as e:
            galat.append(f"Baris {i}: {e}.")
    if galat:
        db.rollback()
        raise GalatImpor(galat)
    # Data rujukan bersifat menggantikan; transaksi dan bukti bersifat menambah.
    pengganti = {"anggaran": Anggaran, "harga_acuan": HargaAcuan, "penerima": Penerima}.get(jenis)
    if pengganti:
        db.execute(delete(pengganti))
    db.add_all(objek)
    db.add(Unggahan(jenis=jenis, sidik=sidik, nama_berkas=nama_berkas[:200], baris=len(objek)))
    if pengganti:  # rujukan lama boleh diunggah kembali setelah diganti
        db.execute(delete(Unggahan).where(Unggahan.jenis == jenis, Unggahan.sidik != sidik))
    db.flush()
    return len(objek)
