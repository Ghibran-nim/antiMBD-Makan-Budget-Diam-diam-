"""Gerbang persetujuan. Satu-satunya tempat aksi berdampak dijalankan."""
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .audit import catat
from .basisdata import Klarifikasi, Persetujuan, Temuan, sekarang

AKSI = {"kirim_klarifikasi": "Klarifikasi dikirim ke pencatat", "tahan_dana": "Dana ditandai ditahan",
        "teruskan": "Kasus diteruskan untuk pemeriksaan lanjut", "tutup_kasus": "Kasus ditutup"}
PERLU_ISI = {"kirim_klarifikasi", "teruskan", "tutup_kasus"}


class AksiDitolak(Exception):
    pass


def jalankan(db: Session, p: Persetujuan, awal: dict | None = None) -> None:
    """Menolak apa pun yang belum disetujui manusia, dari mana pun fungsi ini dipanggil."""
    if p.status != "disetujui" or not p.diputuskan_oleh or p.dijalankan:
        raise AksiDitolak("Aksi ditolak: belum ada persetujuan pengawas yang berlaku.")
    t = db.get(Temuan, p.temuan_id)
    if p.aksi == "kirim_klarifikasi":
        db.add(Klarifikasi(temuan_id=t.id, persetujuan_id=p.id, pertanyaan=p.isi))
        t.status = "menunggu_jawaban"
    elif p.aksi == "tahan_dana":
        t.dana_ditahan = True
    elif p.aksi == "teruskan":
        t.status = "diteruskan"
    elif p.aksi == "tutup_kasus":
        t.status, t.dana_ditahan = "ditutup", False
    if p.aksi in ("teruskan", "tutup_kasus"):
        kedaluwarsakan(db, t.id)
    p.dijalankan = sekarang()
    catat(db, p.diputuskan_oleh, "aksi", f"{AKSI[p.aksi]} untuk {t.transaksi.kode}.", pemeriksaan_id=t.pemeriksaan_id,
          temuan_id=t.id, data={"persetujuan_id": p.id, "aksi": p.aksi, "isi": p.isi, "catatan": p.catatan, **(awal or {})})


def kedaluwarsakan(db: Session, temuan_id: int) -> None:
    db.execute(update(Persetujuan).where(Persetujuan.temuan_id == temuan_id, Persetujuan.status == "menunggu")
               .values(status="kedaluwarsa"))


def _cek_boleh(db: Session, t: Temuan, aksi: str) -> None:
    if aksi not in AKSI:
        raise AksiDitolak("Aksi tidak dikenal.")
    if t.status in ("ditutup", "antre", "diperiksa_ulang"):
        raise AksiDitolak("Kasus sudah ditutup." if t.status == "ditutup" else "Agen masih memeriksa kasus ini.")
    if aksi == "kirim_klarifikasi" and db.scalar(
            select(Klarifikasi.id).where(Klarifikasi.temuan_id == t.id, Klarifikasi.dijawab.is_(None))):
        raise AksiDitolak("Klarifikasi sebelumnya masih menunggu jawaban.")
    if aksi == "tahan_dana" and t.dana_ditahan:
        raise AksiDitolak("Dana sudah ditandai ditahan.")


def putuskan(db: Session, p: Persetujuan, username: str, keputusan: str, aksi: str | None, isi: str | None, catatan: str) -> None:
    t = db.get(Temuan, p.temuan_id)
    aksi, isi = aksi or p.aksi, (p.isi if isi is None else isi).strip()
    if keputusan == "tolak":
        if not catatan.strip():
            raise AksiDitolak("Tulis alasan penolakan.")
    else:
        _cek_boleh(db, t, aksi)
        if aksi in PERLU_ISI and not isi:
            raise AksiDitolak("Isi pesan atau alasan tidak boleh kosong.")
    diubah = keputusan != "tolak" and (aksi != p.aksi or isi != p.isi)
    # Klaim atomik: dua klik bersamaan tidak menjalankan aksi dua kali.
    klaim = db.execute(update(Persetujuan).where(Persetujuan.id == p.id, Persetujuan.status == "menunggu").values(
        status="ditolak" if keputusan == "tolak" else "disetujui", diputuskan_oleh=username, diputuskan=sekarang(),
        catatan=catatan.strip(), diubah=diubah, **({} if keputusan == "tolak" else {"aksi": aksi, "isi": isi})))
    if klaim.rowcount != 1:
        db.rollback()
        raise AksiDitolak("Usulan ini sudah diputuskan atau tidak berlaku lagi.")
    awal = {"aksi_awal": p.aksi, "isi_awal": p.isi_awal} if diubah else {}
    db.refresh(p)
    if keputusan == "tolak":
        catat(db, username, "keputusan", f"Usulan {p.aksi.replace('_', ' ')} ditolak: {catatan.strip()}",
              pemeriksaan_id=t.pemeriksaan_id, temuan_id=t.id, data={"persetujuan_id": p.id})
        return
    jalankan(db, p, awal)


def tindakan_pengawas(db: Session, t: Temuan, username: str, aksi: str, isi: str) -> None:
    """Pengawas bertindak tanpa usulan agen; tetap tercatat sebagai persetujuan."""
    _cek_boleh(db, t, aksi)
    if aksi in PERLU_ISI and not isi.strip():
        raise AksiDitolak("Isi pesan atau alasan tidak boleh kosong.")
    p = Persetujuan(temuan_id=t.id, aksi=aksi, isi=isi.strip(), isi_awal=isi.strip(), diusulkan_oleh=username,
                    status="disetujui", diputuskan_oleh=username, diputuskan=sekarang())
    db.add(p)
    db.flush()
    jalankan(db, p)
