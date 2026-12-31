"""Alat baca-saja milik agen. Tidak ada alat yang bisa mengirim pesan, menahan dana, atau menutup kasus.

Tiap alat mengembalikan nilai:
  wajar       data mendukung transaksi
  janggal     data tidak mendukung transaksi
  data_kurang data rujukan tidak cukup
  dijawab     ada jawaban berlampiran yang hanya bisa dinilai manusia
  informasi   hanya keterangan tambahan (ALAT_INFO); tidak ikut menentukan kesimpulan
"""
from dataclasses import dataclass, field

from . import konfigurasi as k
from .konteks import Konteks, bil, rp


@dataclass
class Jawaban:
    """Klarifikasi dari pencatat. Angka hanya dipakai bila disertai lampiran."""
    teks: str = ""
    data: dict = field(default_factory=dict)
    ada_lampiran: bool = False

    def angka(self, nama: str):
        return self.data.get(nama) if self.ada_lampiran else None


def _hasil(nilai, ringkas, pertanyaan="", **data):
    return {"nilai": nilai, "ringkas": ringkas, "pertanyaan": pertanyaan, "data": data}


def _belum_selesai(j: Jawaban | None, ringkas: str, pertanyaan: str, **data):
    if j and j.ada_lampiran:
        return _hasil("dijawab", ringkas + " Jawaban berlampiran sudah masuk dan perlu dibaca pengawas.", **data)
    if j:
        ringkas += " Jawaban tidak disertai lampiran, jadi belum mengubah hasil."
    return _hasil("janggal", ringkas, pertanyaan, **data)


def kueri_harga_acuan(t, c: Konteks, j: Jawaban | None):
    a, (pasar, n) = c.acuan_untuk(t), c.harga_pembanding(t)
    data = dict(harga=t.harga_satuan, acuan=a.harga if a else None, sumber=a.sumber if a else None,
                median_vendor_lain=pasar, jumlah_pembanding=n)
    tanya = f"Mohon kirim spesifikasi {t.barang} dan penawaran pembanding dari vendor lain untuk harga {rp(t.harga_satuan)} per {t.satuan}."
    if a and t.harga_satuan <= a.harga * k.AMBANG_RASIO_HARGA:
        return _hasil("wajar", f"Harga {rp(t.harga_satuan)} masih dalam batas {bil(k.AMBANG_RASIO_HARGA)}× acuan {rp(a.harga)}.", **data)
    if n >= 2 and t.harga_satuan <= pasar * 1.15:
        return _hasil("wajar", f"Harga {rp(t.harga_satuan)} sejalan dengan median {n} pembelian dari vendor lain ({rp(pasar)})"
                      + (f", walau di atas acuan {rp(a.harga)}." if a else "."), **data)
    if j and (p := j.angka("harga_pembanding")):
        data["harga_pembanding_jawaban"] = p
        if t.harga_satuan <= p * 1.15:
            return _hasil("wajar", f"Penawaran pembanding pada jawaban ({rp(p)}) mendukung harga {rp(t.harga_satuan)}. Isi lampiran tetap perlu dilihat pengawas.", **data)
        return _hasil("janggal", f"Harga {rp(t.harga_satuan)} masih {bil(round(t.harga_satuan / p, 2))}× penawaran pembanding pada jawaban ({rp(p)}).", tanya, **data)
    if not a:
        if j:
            return _belum_selesai(j, "Harga acuan tidak tersedia.", tanya, **data)
        return _hasil("data_kurang", f"Tidak ada harga acuan untuk {t.barang} per {t.satuan}.", tanya, **data)
    return _belum_selesai(j, f"Harga {rp(t.harga_satuan)} adalah {bil(round(t.harga_satuan / a.harga, 2))}× acuan {rp(a.harga)}; selisih seluruhnya {rp((t.harga_satuan - a.harga) * t.jumlah)}.", tanya, **data)


def kueri_kebutuhan_penerima(t, c: Konteks, j: Jawaban | None):
    a, terdaftar = c.acuan_untuk(t), c.penerima.get(t.unit_id)
    orang = (j.angka("jumlah_penerima") if j else None) or t.jumlah_penerima
    tanya = f"Mohon jelaskan kebutuhan {bil(t.jumlah)} {t.satuan} {t.barang} dan lampirkan daftar penerima."
    data = dict(jumlah=t.jumlah, penerima=orang, terdaftar=terdaftar)
    if not orang or not a or not a.kebutuhan_per_orang:
        if j:
            return _belum_selesai(j, "Kebutuhan tidak bisa dihitung.", tanya, **data)
        return _hasil("data_kurang", "Jumlah penerima atau kebutuhan per orang tidak tercatat.", tanya, **data)
    butuh = a.kebutuhan_per_orang * orang
    data["kebutuhan"] = butuh
    if j is None and terdaftar and orang > terdaftar * k.TOLERANSI_JUMLAH:
        return _hasil("janggal", f"Tercatat {orang:g} penerima, sedangkan yang terdaftar {terdaftar}.", tanya, **data)
    if t.jumlah <= butuh * k.TOLERANSI_JUMLAH:
        if j and orang > (terdaftar or orang):
            return _belum_selesai(j, f"Dengan {bil(orang)} penerima jumlahnya sesuai, tetapi yang terdaftar {terdaftar}.", tanya, **data)
        return _hasil("wajar", f"{bil(t.jumlah)} {t.satuan} sesuai kebutuhan {bil(orang)} penerima ({bil(round(butuh, 1))} {t.satuan}).", **data)
    return _belum_selesai(j, f"{bil(t.jumlah)} {t.satuan} untuk {bil(orang)} penerima; kebutuhan acuan {bil(round(butuh, 1))}. Kelebihan senilai {rp((t.jumlah - butuh) * t.harga_satuan)}.", tanya, **data)


def hitung_biaya_per_penerima(t, c: Konteks, j: Jawaban | None):
    rh, rk = c.rasio_harga(t), c.rasio_kebutuhan(t)
    tanya = f"Mohon jelaskan pilihan harga dan jumlah untuk {t.barang}, beserta penawaran vendor dan daftar penerima."
    if rh is None or rk is None:
        if j:
            return _belum_selesai(j, "Biaya per penerima tidak bisa dibandingkan.", tanya)
        return _hasil("data_kurang", "Biaya per penerima tidak bisa dibandingkan karena data acuan belum lengkap.", tanya)
    pasar, n = c.harga_pembanding(t)
    acuan = max(c.acuan_untuk(t).harga, pasar if n >= 2 else 0, (j.angka("harga_pembanding") if j else None) or 0)
    rh = t.harga_satuan / acuan
    biaya = t.total / t.jumlah_penerima
    data = dict(rasio_harga=round(rh, 3), rasio_jumlah=round(rk, 3), rasio_gabungan=round(rh * rk, 3), biaya_per_penerima=round(biaya))
    if rh * rk <= 1.2:
        return _hasil("wajar", f"Biaya {rp(biaya)} per penerima, {bil(round(rh * rk, 2))}× acuan; masih wajar.", **data)
    return _belum_selesai(j, f"Harga {bil(round(rh, 2))}× dan jumlah {bil(round(rk, 2))}× acuan membuat biaya per penerima {bil(round(rh * rk, 2))}× acuan ({rp(biaya)}).", tanya, **data)


def cari_nota_serupa(t, c: Konteks, j: Jawaban | None):
    b, lain = c.bukti_sah(t), c.nota_serupa(t)
    if not lain:
        if not b:
            return _hasil("data_kurang", "Data nota belum ada, jadi tidak bisa dibandingkan.", "Mohon unggah nota transaksi ini.")
        return _hasil("wajar", f"Nota {b.nomor_nota or t.kode_bukti} tidak ditemukan pada transaksi lain.", nomor_nota=b.nomor_nota)
    data = dict(nomor_nota=b.nomor_nota if b else None,
                ditemukan=[{"kode": x.kode, "tanggal": str(x.tanggal), "total": x.total, "alasan": s} for x, s in lain])
    x, alasan = lain[0]
    ringkas = f"Serupa dengan {', '.join(x.kode for x, _ in lain)} ({x.tanggal:%d/%m/%Y}, {rp(x.total)}): {alasan}."
    baru = j.angka("nomor_nota") if j else None
    if baru and b and baru.strip().lower() != (b.nomor_nota or "").strip().lower() \
            and not c.per_nota.get((" ".join(baru.lower().split()), " ".join(b.vendor.lower().split()))):
        return _hasil("wajar", f"Jawaban melampirkan nota asli bernomor {baru}, yang belum dipakai transaksi lain. Isi lampiran tetap perlu dilihat pengawas.", nomor_nota_jawaban=baru, **data)
    return _belum_selesai(j, ringkas, f"Mohon unggah nota asli untuk {t.kode} dan jelaskan kemiripannya dengan {x.kode}.", **data)


def cocokkan_transfer(t, c: Konteks, j: Jawaban | None):
    b, d = c.bukti_sah(t), c.selisih_transfer(t)
    if d is None:
        return _hasil("data_kurang", "Nominal transfer tidak tercatat.", "Mohon unggah bukti transfer transaksi ini.")
    kembali = (j.angka("nominal_pengembalian") if j else None) or 0
    data = dict(transfer=b.nominal_transfer, pengembalian_tercatat=b.nominal_pengembalian, pengembalian_jawaban=kembali,
                total_transaksi=sum(x.total for x in c.per_bukti[b.kode]), selisih=d - kembali)
    if abs(d - kembali) <= k.TOLERANSI_TRANSFER:
        return _hasil("wajar", f"Pengembalian {rp(kembali)} pada jawaban menutup selisih. Isi lampiran tetap perlu dilihat pengawas." if kembali
                      else "Nominal transfer cocok dengan total transaksi.", **data)
    sisa = d - kembali
    return _belum_selesai(j, f"Transfer {rp(b.nominal_transfer)} {'lebih' if sisa > 0 else 'kurang'} {rp(abs(sisa))} dari total transaksi.",
                          f"Mohon kirim bukti pengembalian atau penjelasan selisih {rp(abs(sisa))} pada {t.kode}.", **data)


def kueri_transaksi_vendor(t, c: Konteks, j: Jawaban | None):
    g, dekat = c.kelompok_pecah(t), c.sekitar_vendor(t)
    daftar = [{"kode": x.kode, "tanggal": str(x.tanggal), "barang": x.barang, "total": x.total} for x in (g or dekat)[:20]]
    if not g:
        return _hasil("wajar", f"{len(dekat)} transaksi ke {t.vendor} dalam 7 hari; tidak membentuk pola pemecahan.", transaksi=daftar)
    return _belum_selesai(j, f"{len(g)} transaksi ke {t.vendor} pada {g[0].tanggal:%d/%m}–{g[-1].tanggal:%d/%m/%Y} berjumlah {rp(sum(x.total for x in g))}, masing-masing di bawah batas persetujuan {rp(k.BATAS_PERSETUJUAN)}.",
                          f"Mohon kirim dasar persetujuan untuk {len(g)} transaksi ke {t.vendor} ({', '.join(x.kode for x in g)}) dan alasan pembeliannya tidak digabung.", transaksi=daftar)


def cek_anggaran(t, c: Konteks, j: Jawaban | None):
    a, pakai = c.anggaran_untuk(t), c.kumulatif[t.id]
    if a is None:
        return _hasil("data_kurang", f"Pagu {t.kategori} untuk unit ini tidak tercatat.", f"Mohon kirim dokumen pagu untuk kategori {t.kategori}.")
    data = dict(pagu=a, terpakai=pakai)
    if pakai <= a:
        return _hasil("wajar", f"Belanja {t.kategori} {rp(pakai)} masih dalam pagu {rp(a)}.", **data)
    return _belum_selesai(j, f"Belanja {t.kategori} mencapai {rp(pakai)}, melewati pagu {rp(a)} sebesar {rp(pakai - a)}.",
                          f"Mohon kirim persetujuan perubahan pagu {t.kategori} sebesar {rp(pakai - a)}.", **data)


def cek_kelengkapan_bukti(t, c: Konteks, j: Jawaban | None):
    b, benar = c.bukti_sah(t), t.jumlah * t.harga_satuan
    masalah, tanya = [], []
    if abs(benar - t.total) > k.TOLERANSI_RUPIAH:
        masalah.append(f"Perkalian menghasilkan {rp(benar)}, tetapi tercatat {rp(t.total)}.")
        tanya.append(f"Mohon koreksi atau jelaskan selisih {rp(abs(benar - t.total))} antara perkalian dan total {t.kode}.")
    if not b and not (j and j.angka("nomor_nota")):
        masalah.append("Nota yang sudah dikonfirmasi belum ada.")
        tanya.append(f"Mohon unggah nota {t.kode} senilai {rp(t.total)}.")
    if not masalah:
        return _hasil("wajar", "Nota tersedia dan perhitungannya cocok." if b else f"Jawaban melampirkan nota {j.data['nomor_nota']}. Isi lampiran tetap perlu dilihat pengawas.")
    if j:
        return _belum_selesai(j, " ".join(masalah), " ".join(tanya))
    return _hasil("data_kurang" if not b else "janggal", " ".join(masalah), " ".join(tanya))


ALAT = {
    "kueri_harga_acuan": (kueri_harga_acuan, "Bandingkan harga satuan dengan harga acuan dan median harga dari vendor lain."),
    "kueri_kebutuhan_penerima": (kueri_kebutuhan_penerima, "Bandingkan jumlah barang dengan kebutuhan per orang dan penerima terdaftar."),
    "hitung_biaya_per_penerima": (hitung_biaya_per_penerima, "Hitung efek gabungan harga dan jumlah terhadap biaya per penerima. Cocok untuk sinyal dari model."),
    "cari_nota_serupa": (cari_nota_serupa, "Cari transaksi lain dengan nomor atau isi nota yang sama."),
    "cocokkan_transfer": (cocokkan_transfer, "Cocokkan nominal transfer dan pengembalian dengan total transaksi."),
    "kueri_transaksi_vendor": (kueri_transaksi_vendor, "Lihat transaksi ke vendor yang sama dalam tanggal berdekatan."),
    "cek_anggaran": (cek_anggaran, "Bandingkan belanja kumulatif kategori dengan pagu."),
    "cek_kelengkapan_bukti": (cek_kelengkapan_bukti, "Periksa keberadaan nota dan kebenaran perkalian."),
}


def cari_harga_pasar_internet(barang: str, satuan: str, c: Konteks, klien=None) -> dict:
    """Perkiraan harga pasar dari internet (Gemini + Google Search grounding), sebagai pembanding TAMBAHAN.

    Hanya memberi informasi: nilainya selalu 'informasi', jadi tidak ikut menentukan keluaran, usulan, atau pagar.
    Tidak pernah memunculkan galat. Bila kunci kosong, klien tidak ada, kena batas laju, kehabisan waktu (> BATAS_WAKTU_PENCARIAN),
    atau jawabannya tidak bersumber, hasilnya status 'fallback_lokal' dengan angka dari tabel harga_acuan.
    """
    barang, satuan = " ".join(str(barang or "").split())[:120], " ".join(str(satuan or "").split())[:40]
    lokal = c.acuan_nama(barang, satuan)
    harga_lokal = lokal.harga if lokal else None

    def cadangan(alasan: str):
        ringkas = (f"Pencarian internet tidak dipakai ({alasan}). Memakai harga acuan lokal {rp(harga_lokal)} per {satuan}."
                   if lokal else f"Pencarian internet tidak dipakai ({alasan}), dan harga acuan lokal untuk {barang} per {satuan} tidak ada.")
        return _hasil("informasi", ringkas, status="fallback_lokal", barang=barang, satuan=satuan, rentang_harga_bawah=harga_lokal,
                      rentang_harga_atas=harga_lokal, estimasi_median=harga_lokal, sumber_url=[], sumber_judul=[],
                      acuan_lokal=harga_lokal, sumber_lokal=lokal.sumber if lokal else None, alasan_fallback=alasan)

    if not k.GEMINI_API_KEY:
        return cadangan("kunci API belum diatur")
    if klien is None:
        return cadangan("pencarian internet tidak aktif pada mode ini")
    try:
        h = klien.cari_harga_pasar(barang, satuan)
    except Exception as e:  # alat ini tidak boleh menghentikan pemeriksaan, apa pun penyebabnya
        return cadangan(str(e).rstrip(".") if type(e).__name__ == "GalatLLM" else "terjadi kesalahan saat mencari")
    banding = f" Acuan lokal: {rp(harga_lokal)}." if lokal else ""
    return _hasil("informasi", f"Internet memperkirakan {barang} per {satuan} sekitar {rp(h['estimasi_median'])} "
                  f"(rentang {rp(h['rentang_harga_bawah'])} sampai {rp(h['rentang_harga_atas'])}, {len(h['sumber_url'])} sumber web).{banding} "
                  "Hanya pembanding tambahan; tidak mengubah kesimpulan.",
                  status="berhasil", barang=barang, satuan=satuan, acuan_lokal=harga_lokal, sumber_lokal=lokal.sumber if lokal else None, **h)


# Alat informasi: bukan tes atas satu transaksi dan tidak ikut menentukan kesimpulan.
ALAT_INFO = {
    "cari_harga_pasar_internet": (cari_harga_pasar_internet,
                                  "Cari perkiraan harga pasar barang di internet (Google Search). Hanya pembanding tambahan; pakai untuk sinyal harga. Bila gagal, hasilnya harga acuan lokal."),
}


def masalah(nilai: dict[str, str]) -> set[str]:
    """Alat yang menemukan sesuatu, tanpa menghitung dua kali akar masalah yang sama."""
    ada = {a for a, n in nilai.items() if n != "wajar"}
    if ada & {"kueri_harga_acuan", "kueri_kebutuhan_penerima"}:
        ada.discard("hitung_biaya_per_penerima")
    if "cek_kelengkapan_bukti" in ada:  # nota yang tidak ada otomatis tidak bisa dibandingkan
        ada -= {a for a in ("cari_nota_serupa", "cocokkan_transfer") if nilai.get(a) == "data_kurang"}
    return ada


# Tes minimum untuk tiap sinyal. Agen LLM boleh menambah, tetapi tidak boleh menyimpulkan 'terjelaskan' tanpa ini.
ALAT_WAJIB = {
    "harga_tinggi": "kueri_harga_acuan", "jumlah_berlebih": "kueri_kebutuhan_penerima", "nota_ganda": "cari_nota_serupa",
    "selisih_transfer": "cocokkan_transfer", "transaksi_pecah": "kueri_transaksi_vendor", "lewat_anggaran": "cek_anggaran",
    "hitungan_salah": "cek_kelengkapan_bukti", "bukti_kurang": "cek_kelengkapan_bukti", "pola_tidak_biasa": "hitung_biaya_per_penerima",
}
