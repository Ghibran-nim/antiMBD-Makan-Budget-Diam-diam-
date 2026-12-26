"""Pembangkit data fiktif: kumpulan latih/validasi/uji dan berkas demo."""
import random
from datetime import date, timedelta

from .basisdata import Anggaran, Bukti, HargaAcuan, Penerima, Transaksi
from .konteks import Konteks

# barang, satuan, kategori, harga acuan, kebutuhan per orang
KATALOG = [
    ("Nasi kotak", "kotak", "Konsumsi", 25000, 1), ("Snack box", "kotak", "Konsumsi", 12000, 1),
    ("Air mineral 600 ml", "botol", "Konsumsi", 3500, 2), ("Kopi dan teh", "gelas", "Konsumsi", 6000, 1),
    ("Kaos panitia", "buah", "Perlengkapan", 65000, 1), ("Tas peserta", "buah", "Perlengkapan", 35000, 1),
    ("Lanyard dan kartu", "set", "Perlengkapan", 9000, 1), ("Buku catatan", "buah", "Perlengkapan", 15000, 1),
    ("Pulpen", "buah", "Perlengkapan", 4000, 1), ("Sertifikat cetak", "lembar", "Cetak", 7000, 1),
    ("Modul pelatihan", "buah", "Cetak", 28000, 1), ("Brosur", "lembar", "Cetak", 2500, 2),
    ("Tiket bus", "orang", "Transportasi", 90000, 1), ("Paket obat P3K", "paket", "Kesehatan", 85000, 0.05),
    ("Kursi lipat sewa", "buah", "Sewa", 8000, 1), ("Meja sewa", "buah", "Sewa", 25000, 0.25),
]
UNIT = ["Divisi Acara", "Divisi Logistik", "Divisi Konsumsi", "Divisi Humas", "Divisi Pendidikan",
        "Divisi Kesehatan", "Divisi Sosial", "Divisi Olahraga"]
VENDOR = [f"{a} {b}" for a in ("Toko", "CV", "UD") for b in
          ("Sumber Rejeki", "Maju Bersama", "Karya Mandiri", "Berkah Jaya", "Sinar Abadi", "Tunas Harapan")]
JENIS_ANOMALI = ["harga", "jumlah", "nota_ganda", "selisih", "pecah", "halus"]


def acuan() -> list[HargaAcuan]:
    return [HargaAcuan(barang=b, satuan=s, harga=h, kebutuhan_per_orang=q, sumber="Survei harga fiktif")
            for b, s, _, h, q in KATALOG]


class _Pembuat:
    def __init__(self, benih: int, mulai: date, hari: int):
        self.r, self.mulai, self.hari = random.Random(benih), mulai, hari
        self.t, self.b, self.label = [], [], {}

    def tambah(self, *, unit=None, barang=None, vendor=None, tgl=None, orang=None, rh=None, rq=None, total=None,
               selisih=0.0, nomor=None, label="normal"):
        r = self.r
        nama, satuan, kat, harga, butuh = barang or r.choice(KATALOG)
        orang = orang or r.randint(20, 180)
        rh = r.lognormvariate(0, 0.08) if rh is None else rh
        rq = r.uniform(0.65, 1.06) if rq is None else rq
        harga_s = max(100, round(harga * rh / 100) * 100)
        jumlah = max(1, round(orang * butuh * rq))
        if total:
            jumlah = max(1, round(total / harga_s))
            orang = max(1, round(jumlah / butuh / r.uniform(0.85, 1.0)))
        i = len(self.t) + 1
        vendor = vendor or r.choice(VENDOR)
        tgl = tgl or self.mulai + timedelta(days=r.randrange(self.hari))
        nilai = jumlah * harga_s
        kode = f"B{i:05d}"
        t = Transaksi(id=i, kode=f"T{i:05d}", tanggal=tgl, unit_id=unit if unit is not None else r.randrange(len(UNIT)),
                      kategori=kat, barang=nama, jumlah=jumlah, satuan=satuan, harga_satuan=harga_s, total=nilai,
                      vendor=vendor, jumlah_penerima=orang, metode_bayar="transfer", kode_bukti=kode, keterangan="")
        self.t.append(t)
        self.b.append(Bukti(kode=kode, nomor_nota=nomor or f"N-{r.randrange(10**7):07d}", vendor=vendor, tanggal=tgl,
                            total_nota=nilai, nominal_transfer=nilai + round(nilai * selisih), nominal_pengembalian=0,
                            status_baca="dikonfirmasi"))
        self.label[i] = label
        return t

    def normal(self):
        r, p = self.r, self.r.random()
        if p < 0.05:  # mahal yang sah: spesifikasi lebih baik atau pesanan mendadak
            self.tambah(rh=r.uniform(1.15, 1.5), rq=r.uniform(0.7, 1.0))
        elif p < 0.08:  # stok cadangan yang wajar
            self.tambah(rq=r.uniform(1.05, 1.15))
        elif p < 0.11:  # biaya admin transfer
            t = self.tambah()
            self.b[-1].nominal_transfer = t.total + r.choice([500, 1000, 2500, 6500])
        else:
            self.tambah()

    def anomali(self, jenis: str):
        r = self.r
        if jenis == "harga":
            self.tambah(rh=r.uniform(1.25, 2.4), label=jenis)
        elif jenis == "jumlah":
            self.tambah(rq=r.uniform(1.08, 2.5), label=jenis)
        elif jenis == "selisih":
            self.tambah(selisih=r.uniform(0.01, 0.25), label=jenis)
        elif jenis == "halus":  # tiap ukuran masih di bawah ambang aturan
            self.tambah(rh=r.uniform(1.18, 1.29), rq=r.uniform(1.04, 1.1), orang=r.randint(120, 260), label=jenis)
        elif jenis == "nota_ganda":
            i = r.randrange(len(self.t))
            a, b = self.t[i], self.b[i]
            barang = next(x for x in KATALOG if x[0] == a.barang)
            self.tambah(unit=a.unit_id, barang=barang, vendor=a.vendor, tgl=a.tanggal + timedelta(days=r.randint(1, 20)),
                        orang=a.jumlah_penerima, rh=a.harga_satuan / barang[3],
                        rq=a.jumlah / (barang[4] * a.jumlah_penerima), nomor=b.nomor_nota, label=jenis)
        else:
            unit, vendor, barang = r.randrange(len(UNIT)), r.choice(VENDOR), r.choice(KATALOG[:8])
            tgl = self.mulai + timedelta(days=r.randrange(self.hari - 8))
            for j in range(3):
                self.tambah(unit=unit, vendor=vendor, barang=barang, tgl=tgl + timedelta(days=j * r.randint(1, 3)),
                            total=r.uniform(3.2e6, 4.8e6), label=jenis)

    def konteks(self) -> Konteks:
        r, pagu = self.r, {}
        for t in self.t:
            pagu[(t.unit_id, t.kategori)] = pagu.get((t.unit_id, t.kategori), 0) + t.total
        ang = [Anggaran(unit_id=u, kategori=kat, nominal=n * r.uniform(1.05, 1.4)) for (u, kat), n in pagu.items()]
        orang = [Penerima(unit_id=u, jumlah_terdaftar=100000) for u in range(len(UNIT))]
        return Konteks(self.t, ang, acuan(), orang, self.b)


def buat_kumpulan(nama: str) -> dict:
    """latih: 3.000 normal. validasi dan uji: masing-masing 500 dengan sekitar 12% anomali."""
    benih = {"latih": 101, "validasi": 202, "uji": 404}[nama]
    if nama == "latih":
        p = _Pembuat(benih, date(2025, 1, 1), 1500)
        for _ in range(3000):
            p.normal()
    else:
        p = _Pembuat(benih, date(2026, 1, 1), 250)
        isi = [j for j in JENIS_ANOMALI for _ in range(4 if j == "pecah" else 10)]
        for _ in range(500 - len(isi) - 8):  # tiap kelompok pecah menambah 3 baris
            p.normal()
        for j in isi:
            p.anomali(j)
    return {"konteks": p.konteks(), "label": p.label}


def buat_kasus_agen(benih: int, n: int = 1500) -> dict:
    """Data untuk model agen: anomali lebih sering, bisa bertumpuk, dan datanya tidak selalu lengkap."""
    p, r = _Pembuat(benih, date(2026, 1, 1), 300), random.Random(benih + 1)
    while len(p.t) < n:
        if len(p.t) > 30 and r.random() < 0.18:
            p.anomali(r.choice(JENIS_ANOMALI))
        else:
            p.normal()
    for t, b in zip(p.t, p.b):
        x = r.random()
        if x < 0.02:
            t.kode_bukti, p.label[t.id] = "", "bukti_kurang"
        elif x < 0.04:
            t.total = round(t.total * r.uniform(1.05, 1.3))
            b.nominal_transfer, p.label[t.id] = t.total, "hitungan"
        elif x < 0.06:
            b.nominal_transfer, p.label[t.id] = t.total * r.uniform(1.03, 1.3), "selisih"
        elif x < 0.07:
            t.jumlah_penerima = None
    c = p.konteks()
    for kunci in r.sample(sorted(c.anggaran), 6):  # sebagian pagu terlampaui
        c.anggaran[kunci] *= r.uniform(0.6, 0.8)
    for kunci in r.sample(sorted(c.acuan), 1):  # satu barang tanpa harga acuan
        del c.acuan[kunci]
    return {"konteks": c, "label": p.label}
