"""Rujukan dan indeks transaksi di memori. Dipakai bersama oleh aturan, model, alat agen, dan evaluasi."""
from collections import defaultdict
from datetime import timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .basisdata import Anggaran, Bukti, HargaAcuan, Penerima, Transaksi


def rp(n: float | None) -> str:
    return "-" if n is None else ("-" if n < 0 else "") + "Rp" + f"{abs(n):,.0f}".replace(",", ".")


def bil(n: float) -> str:
    return f"{n:,.2f}".rstrip("0").rstrip(".").translate(str.maketrans(",.", ".,"))


def _n(s: str) -> str:
    return " ".join((s or "").lower().split())


class Konteks:
    def __init__(self, transaksi, anggaran, acuan, penerima, bukti):
        self.transaksi = sorted(transaksi, key=lambda t: (t.tanggal, t.id))
        self.anggaran = defaultdict(float)
        for a in anggaran:
            self.anggaran[(a.unit_id, _n(a.kategori))] += a.nominal
        self.acuan = {(_n(a.barang), _n(a.satuan)): a for a in acuan}
        self.penerima = defaultdict(int)
        for p in penerima:
            self.penerima[p.unit_id] += p.jumlah_terdaftar
        self.bukti = {b.kode: b for b in bukti}
        self.per_bukti = defaultdict(list)
        self.per_barang = defaultdict(list)
        self.per_unit_vendor = defaultdict(list)
        for t in self.transaksi:
            if t.kode_bukti:
                self.per_bukti[t.kode_bukti].append(t)
            self.per_barang[(_n(t.barang), _n(t.satuan))].append(t)
            self.per_unit_vendor[(t.unit_id, _n(t.vendor))].append(t)
        self.per_nota = defaultdict(list)
        for b in bukti:
            if b.status_baca == "dikonfirmasi" and _n(b.nomor_nota):
                self.per_nota[(_n(b.nomor_nota), _n(b.vendor))].append(b)
        self.kumulatif, jalan = {}, defaultdict(float)
        for t in self.transaksi:
            jalan[(t.unit_id, _n(t.kategori))] += t.total
            self.kumulatif[t.id] = jalan[(t.unit_id, _n(t.kategori))]

    @classmethod
    def dari_db(cls, db: Session) -> "Konteks":
        return cls(db.scalars(select(Transaksi)).all(), db.scalars(select(Anggaran)).all(),
                   db.scalars(select(HargaAcuan)).all(), db.scalars(select(Penerima)).all(),
                   db.scalars(select(Bukti)).all())

    # --- harga
    def acuan_untuk(self, t) -> HargaAcuan | None:
        return self.acuan.get((_n(t.barang), _n(t.satuan)))

    def acuan_nama(self, barang: str, satuan: str) -> HargaAcuan | None:
        return self.acuan.get((_n(barang), _n(satuan)))

    def rasio_harga(self, t) -> float | None:
        a = self.acuan_untuk(t)
        return t.harga_satuan / a.harga if a else None

    def harga_pembanding(self, t) -> tuple[float | None, int]:
        """Median harga barang yang sama dari vendor lain dalam waktu berdekatan."""
        j = timedelta(days=k.JENDELA_PEMBANDING_HARI)
        lain = [x.harga_satuan for x in self.per_barang[(_n(t.barang), _n(t.satuan))]
                if _n(x.vendor) != _n(t.vendor) and abs(x.tanggal - t.tanggal) <= j]
        return (median(lain), len(lain)) if lain else (None, 0)

    # --- jumlah
    def rasio_kebutuhan(self, t) -> float | None:
        a = self.acuan_untuk(t)
        if not a or not a.kebutuhan_per_orang or not t.jumlah_penerima:
            return None
        return t.jumlah / (a.kebutuhan_per_orang * t.jumlah_penerima)

    # --- bukti
    def bukti_sah(self, t) -> Bukti | None:
        b = self.bukti.get(t.kode_bukti) if t.kode_bukti else None
        return b if b and b.status_baca == "dikonfirmasi" else None

    def selisih_transfer(self, t) -> float | None:
        """Uang keluar bersih dikurangi total semua transaksi pada bukti yang sama."""
        b = self.bukti_sah(t)
        if not b or b.nominal_transfer is None:
            return None
        return b.nominal_transfer - (b.nominal_pengembalian or 0) - sum(x.total for x in self.per_bukti[b.kode])

    def nota_serupa(self, t) -> list[tuple[object, str]]:
        """Transaksi lain yang memakai nomor nota sama, atau isi yang persis sama dalam waktu dekat."""
        hasil, b = {}, self.bukti_sah(t)
        if b and _n(b.nomor_nota):
            for lain in self.per_nota[(_n(b.nomor_nota), _n(b.vendor))]:
                if lain.kode != b.kode:
                    for x in self.per_bukti[lain.kode]:
                        hasil[x.id] = (x, "nomor nota dan vendor sama")
        jendela = timedelta(days=k.JENDELA_NOTA_HARI)
        for x in self.per_unit_vendor[(t.unit_id, _n(t.vendor))]:
            if (x.id != t.id and x.id not in hasil and abs(x.tanggal - t.tanggal) <= jendela and x.total == t.total
                    and x.jumlah == t.jumlah and _n(x.barang) == _n(t.barang) and x.kode_bukti and t.kode_bukti
                    and x.kode_bukti != t.kode_bukti):
                bx = self.bukti_sah(x)
                # Pembelian rutin yang identik wajar bila kedua nomor nota tercatat dan berbeda.
                if not (b and bx and _n(b.nomor_nota) and _n(bx.nomor_nota)):
                    hasil[x.id] = (x, "barang, jumlah, dan total sama; nomor nota tidak bisa dibandingkan")
        return list(hasil.values())

    # --- pola vendor
    def sekitar_vendor(self, t, hari: int = k.JENDELA_PECAH_HARI) -> list:
        j = timedelta(days=hari)
        return [x for x in self.per_unit_vendor[(t.unit_id, _n(t.vendor))] if abs(x.tanggal - t.tanggal) <= j]

    def kelompok_pecah(self, t) -> list:
        """Minimal 3 transaksi berdekatan, masing-masing sedikit di bawah batas, tetapi totalnya melewati batas."""
        batas = k.BATAS_PERSETUJUAN
        if not 0.5 * batas <= t.total < batas:
            return []
        calon = [x for x in self.per_unit_vendor[(t.unit_id, _n(t.vendor))] if 0.5 * batas <= x.total < batas]
        terbaik = []
        for awal in calon:
            g = [x for x in calon if timedelta(0) <= x.tanggal - awal.tanggal <= timedelta(days=k.JENDELA_PECAH_HARI)]
            if t in g and len(g) > len(terbaik):
                terbaik = g
        return terbaik if len(terbaik) >= 3 else []

    # --- anggaran
    def anggaran_untuk(self, t) -> float | None:
        return self.anggaran.get((t.unit_id, _n(t.kategori)))

    def melewati_anggaran(self, t) -> bool:
        """Benar hanya untuk transaksi yang pertama kali membuat pagu terlampaui."""
        a = self.anggaran_untuk(t)
        return a is not None and self.kumulatif[t.id] - t.total <= a < self.kumulatif[t.id]
