"""Agen penyelidik satu kasus.

Dua perencana memakai alat yang sama:
  model   model yang dilatih sendiri (otak.py) memilih tes berikutnya dari hasil tes sebelumnya
  aturan  pemetaan tetap dari sinyal ke alat, sebagai pembanding
Model hanya menentukan APA yang diperiksa. Kesimpulan disusun dari hasil alat, dan agen hanya menghasilkan
USULAN aksi. Pelaksanaannya ada di aksi.py, di balik gerbang persetujuan.
"""
from .alat import ALAT, ALAT_WAJIB, Jawaban, masalah
from .konteks import Konteks
from .otak import fitur_kasus


def gabungkan(tes: list, sinyal: list, sudah_dijawab: bool) -> dict:
    """Kesimpulan dari hasil alat. Sengaja berupa aturan yang bisa dijelaskan, bukan keluaran model."""
    ada = masalah({x["alat"]: x["hasil"]["nilai"] for x in tes})
    nilai = [x["hasil"]["nilai"] for x in tes if x["alat"] in ada]
    if not ada:
        keluaran = "terjelaskan"
    elif sudah_dijawab or nilai.count("janggal") >= 2 or any(
            s["kode"] == "nota_ganda" for s in sinyal) and "janggal" in nilai:
        keluaran = "perlu_ditinjau"
    else:
        keluaran = "butuh_bukti"
    penting = [x["hasil"] for x in tes if x["alat"] in ada] or [x["hasil"] for x in tes]
    unik = lambda daftar: list(dict.fromkeys(d for d in daftar if d))
    return {"keluaran": keluaran, "ringkasan": " ".join(unik(h["ringkas"] for h in penting)),
            "pertanyaan": " ".join(unik(h["pertanyaan"] for h in penting))}


def usulkan_aksi(hasil: dict, tes: list, sudah_dijawab: bool, dana_ditahan: bool) -> list[dict]:
    nilai = {x["alat"]: x["hasil"]["nilai"] for x in tes}
    if hasil["keluaran"] == "terjelaskan":
        return [{"aksi": "tutup_kasus", "isi": hasil["ringkasan"], "alasan": "Semua tes mendukung transaksi ini."}]
    if sudah_dijawab:
        if "janggal" in nilai.values() or "data_kurang" in nilai.values():
            return [{"aksi": "teruskan", "isi": hasil["ringkasan"], "alasan": "Jawaban belum menyelesaikan kejanggalan."}]
        return []  # hanya manusia yang bisa menilai isi lampiran
    usul = [{"aksi": "kirim_klarifikasi", "isi": hasil["pertanyaan"], "alasan": "Bukti tambahan dari pencatat dapat menjawab temuan ini."}]
    if not dana_ditahan and "janggal" in (nilai.get("cari_nota_serupa"), nilai.get("cocokkan_transfer")):
        usul.append({"aksi": "tahan_dana", "isi": "Tandai dana transaksi ini ditahan sampai klarifikasi selesai.",
                     "alasan": "Ada kemungkinan pembayaran ganda atau berbeda dari nota."})
    return usul


def selidiki(t, sinyal: list, c: Konteks, jawaban: Jawaban | None = None, otak=None, log=lambda *a, **k: None) -> dict:
    """Mengembalikan keluaran, ringkasan, pertanyaan, dan daftar tes. Pemanggil yang menyimpan."""
    tes: list[dict] = []

    def panggil(nama: str) -> None:
        hasil = ALAT[nama][0](t, c, jawaban)
        tes.append({"alat": nama, "transaksi": t.kode, "hasil": hasil})
        log("alat", f"{nama}({t.kode}) → {hasil['nilai'].replace('_', ' ')}. {hasil['ringkas']}", {"alat": nama, "transaksi": t.kode, "hasil": hasil})

    if otak:
        kasus = fitur_kasus(t, sinyal, c)
        while pilihan := otak.pilih(kasus, {x["alat"]: x["hasil"]["nilai"] for x in tes}, jawaban is not None):
            nama, peluang = pilihan
            log("model", f"Model memilih {nama}; perkiraan peluang menemukan sesuatu {peluang:.0%}.", {"alat": nama, "peluang": round(peluang, 3)})
            panggil(nama)

    # Tes minimum untuk tiap sinyal selalu dijalankan, sehingga model tidak bisa meloloskan kasus dengan melewatkannya.
    selesai = {x["alat"] for x in tes}
    terlewat = [n for n in dict.fromkeys(ALAT_WAJIB[s["kode"]] for s in sinyal) if n not in selesai]
    if otak and terlewat:
        log("pagar", f"Tes wajib yang tidak dipilih model tetap dijalankan: {', '.join(terlewat)}.", {})
    for n in terlewat:
        panggil(n)
    return {**gabungkan(tes, sinyal, jawaban is not None), "tes": tes}
