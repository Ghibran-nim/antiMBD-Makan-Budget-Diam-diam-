"""Deteksi: aturan pasti ditambah model outlier. Keduanya hanya menandai, tidak menyimpulkan."""
from . import konfigurasi as k
from .konteks import Konteks, bil, rp

LABEL = {
    "harga_tinggi": "Harga di atas acuan", "jumlah_berlebih": "Jumlah melebihi kebutuhan",
    "nota_ganda": "Nota dipakai lebih dari sekali", "selisih_transfer": "Transfer tidak sama dengan nota",
    "transaksi_pecah": "Transaksi berdekatan di bawah batas", "lewat_anggaran": "Pagu anggaran terlampaui",
    "hitungan_salah": "Perkalian tidak cocok", "bukti_kurang": "Bukti belum lengkap",
    "pola_tidak_biasa": "Pola tidak biasa menurut model",
}
BOBOT = {"nota_ganda": 4, "selisih_transfer": 3, "transaksi_pecah": 3, "harga_tinggi": 3, "jumlah_berlebih": 3,
         "lewat_anggaran": 2, "hitungan_salah": 2, "bukti_kurang": 1, "pola_tidak_biasa": 1}


def aturan(t, c: Konteks) -> tuple[list[dict], list]:
    s, terkait = [], []

    def tambah(kode, pesan):
        s.append({"kode": kode, "label": LABEL[kode], "sumber": "aturan", "pesan": pesan})

    if abs(t.jumlah * t.harga_satuan - t.total) > k.TOLERANSI_RUPIAH:
        tambah("hitungan_salah", f"{bil(t.jumlah)} × {rp(t.harga_satuan)} seharusnya {rp(t.jumlah * t.harga_satuan)}, tercatat {rp(t.total)}.")
    if not t.kode_bukti:
        tambah("bukti_kurang", "Transaksi tidak mencantumkan ID bukti.")
    elif not c.bukti_sah(t):
        b = c.bukti.get(t.kode_bukti)
        tambah("bukti_kurang", f"Bukti {t.kode_bukti} " + ("belum dikonfirmasi pengguna." if b else "tidak ada di data bukti."))
    r = c.rasio_harga(t)
    if r is not None and r > k.AMBANG_RASIO_HARGA:
        tambah("harga_tinggi", f"{rp(t.harga_satuan)} per {t.satuan}, {bil(round(r, 2))}× harga acuan.")
    q, terdaftar = c.rasio_kebutuhan(t), c.penerima.get(t.unit_id)
    if q is not None and q > k.TOLERANSI_JUMLAH:
        tambah("jumlah_berlebih", f"{bil(t.jumlah)} {t.satuan} untuk {t.jumlah_penerima} penerima, {bil(round(q, 2))}× kebutuhan acuan.")
    elif t.jumlah_penerima and terdaftar and t.jumlah_penerima > terdaftar * k.TOLERANSI_JUMLAH:
        tambah("jumlah_berlebih", f"Tercatat {t.jumlah_penerima} penerima, sedangkan yang terdaftar {terdaftar}.")
    # Tandai yang belakangan saja, supaya satu kejadian tidak menjadi dua kasus.
    serupa = [x for x, _ in c.nota_serupa(t) if (x.tanggal, x.id) < (t.tanggal, t.id)]
    if serupa:
        tambah("nota_ganda", f"Nota serupa sudah dipakai pada {', '.join(x.kode for x in serupa)}.")
        terkait += serupa
    d = c.selisih_transfer(t)
    if d is not None and abs(d) > k.TOLERANSI_TRANSFER and c.per_bukti[t.kode_bukti][0].id == t.id:
        tambah("selisih_transfer", f"Transfer bersih {'lebih' if d > 0 else 'kurang'} {rp(abs(d))} dari total transaksi.")
    g = c.kelompok_pecah(t)
    if g and g[0].id == t.id:
        tambah("transaksi_pecah", f"{len(g)} transaksi ke {t.vendor} dalam {k.JENDELA_PECAH_HARI} hari, total {rp(sum(x.total for x in g))}; batas persetujuan {rp(k.BATAS_PERSETUJUAN)}.")
        terkait += g[1:]
    if c.melewati_anggaran(t):
        tambah("lewat_anggaran", f"Belanja {t.kategori} menjadi {rp(c.kumulatif[t.id])} dari pagu {rp(c.anggaran_untuk(t))}.")
    return s, [x for i, x in enumerate(terkait) if x not in terkait[:i]]


def deteksi(c: Konteks, model=None, pilih=None) -> list[dict]:
    calon = [t for t in c.transaksi if pilih is None or pilih(t)]
    skor = model.skor(calon, c) if model and calon else [None] * len(calon)
    hasil = []
    for t, nilai in zip(calon, skor):
        s, terkait = aturan(t, c)
        # Bila aturan harga atau jumlah sudah menyala, sinyal model hanya mengulang hal yang sama.
        sudah = any(x["kode"] in ("harga_tinggi", "jumlah_berlebih") for x in s)
        if nilai is not None and nilai >= model.ambang and not sudah:
            fitur, pesan = model.jelaskan(t, c)
            s.append({"kode": "pola_tidak_biasa", "label": LABEL["pola_tidak_biasa"], "sumber": "model",
                      "pesan": pesan, "fitur": fitur})
        hasil.append({"transaksi": t, "sinyal": s, "terkait": terkait, "skor": nilai,
                      "prioritas": sum(BOBOT[x["kode"]] for x in s)})
    return hasil
