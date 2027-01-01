"""Orkestrasi pemeriksaan di latar belakang. Tiap kasus disimpan begitu selesai, sehingga bisa dilanjutkan."""
import logging
import re
import threading

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from . import aksi, gemini
from .agen import selidiki, usulkan_aksi
from .alat import Jawaban
from .audit import catat
from .basisdata import Klarifikasi, Pemeriksaan, Persetujuan, Sesi, Temuan, Transaksi, UnitKerja, sekarang
from .deteksi import deteksi
from .konteks import Konteks
from .model import muat_model

logger = logging.getLogger("antinyawit")
_kunci_mulai = threading.Lock()
BULAN = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"]


class Bentrok(Exception):
    pass


def buat_llm(mode: str):
    """Dipisah agar pengujian bisa mengganti klien."""
    return gemini.Gemini() if mode == "llm" else None


def saring(db: Session, instruksi: str) -> tuple[dict, str]:
    """Mengenali unit, kategori, dan bulan yang disebut di instruksi."""
    teks = " " + re.sub(r"\W+", " ", instruksi.lower()) + " "
    ada = lambda s: f" {re.sub(r'\W+', ' ', s.lower()).strip()} " in teks
    unit = [u for u in db.scalars(select(UnitKerja)) if ada(u.nama)]
    # Nama unit dihapus dulu, supaya "Divisi Konsumsi" tidak ikut dianggap kategori "Konsumsi".
    for u in unit:
        teks = teks.replace(f" {re.sub(r'\W+', ' ', u.nama.lower()).strip()} ", " ")
    kategori = [x for x in db.scalars(select(Transaksi.kategori).distinct()) if ada(x)]
    bulan = [i + 1 for i, b in enumerate(BULAN) if ada(b)]
    bagian = [", ".join(u.nama for u in unit), ", ".join(kategori), ", ".join(BULAN[b - 1].capitalize() for b in bulan)]
    return ({"unit": [u.id for u in unit], "kategori": [x.lower() for x in kategori], "bulan": bulan},
            "; ".join(b for b in bagian if b) or "semua transaksi")


def _cocok(t, s: dict) -> bool:
    return ((not s["unit"] or t.unit_id in s["unit"]) and (not s["kategori"] or t.kategori.lower() in s["kategori"])
            and (not s["bulan"] or t.tanggal.month in s["bulan"]))


def mulai(db: Session, instruksi: str, mode: str, username: str) -> Pemeriksaan:
    with _kunci_mulai:
        if db.scalar(select(Pemeriksaan.id).where(Pemeriksaan.status == "berjalan")):
            raise Bentrok("Pemeriksaan lain masih berjalan.")
        if not db.scalar(select(func.count(Transaksi.id))):
            raise Bentrok("Belum ada transaksi. Unggah CSV transaksi lebih dulu.")
        p = Pemeriksaan(instruksi=instruksi, mode=mode, rencana=[], ringkasan={})
        db.add(p)
        db.flush()
        catat(db, username, "instruksi", instruksi, pemeriksaan_id=p.id, data={"mode": mode})
    _latar(_kerjakan, p.id)
    return p


def lanjutkan(db: Session, p: Pemeriksaan, mode: str, username: str) -> None:
    with _kunci_mulai:
        if db.scalar(select(Pemeriksaan.id).where(Pemeriksaan.status == "berjalan")):
            raise Bentrok("Pemeriksaan lain masih berjalan.")
        db.refresh(p)
        if p.status != "gagal":
            raise Bentrok("Hanya pemeriksaan yang terhenti yang bisa dilanjutkan.")
        p.status, p.galat, p.mode = "berjalan", None, mode
        catat(db, username, "instruksi", "Pemeriksaan dilanjutkan dari kasus terakhir.", pemeriksaan_id=p.id, data={"mode": mode})
    _latar(_kerjakan, p.id)


def _latar(fungsi, *arg) -> None:
    threading.Thread(target=fungsi, args=arg, daemon=True).start()


def _langkah(db, p: Pemeriksaan, nomor: int, status: str, hasil: str = "") -> None:
    p.rencana = [{**r, "status": status, "hasil": hasil or r["hasil"]} if i == nomor else r for i, r in enumerate(p.rencana)]
    if hasil:
        catat(db, "agen", "rencana", f"{p.rencana[nomor]['nama']}: {hasil}", pemeriksaan_id=p.id)
    else:
        db.commit()


def _kerjakan(pid: int) -> None:
    with Sesi() as db:
        p = db.get(Pemeriksaan, pid)
        try:
            _isi_pemeriksaan(db, p)
        except Exception as e:
            db.rollback()
            if not isinstance(e, gemini.GalatLLM):
                logger.exception("Pemeriksaan %s gagal", pid)
            p = db.get(Pemeriksaan, pid)
            p.status = "gagal"
            p.galat = str(e) if isinstance(e, gemini.GalatLLM) else "Terjadi kesalahan di server. Rinciannya ada di log server."
            catat(db, "sistem", "galat", f"Pemeriksaan terhenti: {p.galat}", pemeriksaan_id=pid)


def _isi_pemeriksaan(db: Session, p: Pemeriksaan) -> None:
    c = Konteks.dari_db(db)
    if not p.rencana:
        s, cakupan = saring(db, p.instruksi)
        nama = ["Baca data", "Cek kelengkapan", "Deteksi kejanggalan", "Selidiki tiap kasus", "Rangkum temuan"]
        p.rencana = [{"nama": n, "status": "menunggu", "hasil": ""} for n in nama]
        catat(db, "agen", "rencana", "Rencana: " + ", ".join(n.lower() for n in nama) + ".", pemeriksaan_id=p.id)
        pilihan = [t for t in c.transaksi if _cocok(t, s)]
        _langkah(db, p, 0, "selesai", f"{len(pilihan)} transaksi dibaca; cakupan {cakupan}.")
        kurang = [n for n, ada in (("anggaran", c.anggaran), ("harga acuan", c.acuan), ("penerima", c.penerima), ("bukti", c.bukti)) if not ada]
        tanpa = sum(not c.bukti_sah(t) for t in pilihan)
        belum = sum(b.status_baca != "dikonfirmasi" for b in c.bukti.values())
        _langkah(db, p, 1, "selesai", (f"Rujukan yang belum ada: {', '.join(kurang)}; tes terkait akan terbatas. " if kurang else "Semua rujukan tersedia. ")
                 + f"{tanpa} transaksi tanpa nota terkonfirmasi" + (f", {belum} hasil baca nota menunggu konfirmasi." if belum else "."))
        lama: dict[int, set] = {}
        for t in db.scalars(select(Temuan)):
            lama.setdefault(t.transaksi_id, set()).update(x["kode"] for x in t.sinyal)
        hasil = [h for h in deteksi(c, muat_model(), lambda t: _cocok(t, s)) if h["sinyal"]]
        baru = [h for h in hasil if not {x["kode"] for x in h["sinyal"]} <= lama.get(h["transaksi"].id, set())]
        for h in sorted(baru, key=lambda h: -h["prioritas"]):
            db.add(Temuan(pemeriksaan_id=p.id, transaksi_id=h["transaksi"].id, sinyal=h["sinyal"], skor_model=h["skor"],
                          terkait=[x.kode for x in h["terkait"]], prioritas=h["prioritas"]))
        dari_model = sum(any(x["sumber"] == "model" for x in h["sinyal"]) for h in baru)
        p.ringkasan = {"transaksi": len(pilihan), "ditandai": len(baru), "sudah_ada": len(hasil) - len(baru)}
        _langkah(db, p, 2, "selesai", f"{len(baru)} transaksi ditandai, {dari_model} di antaranya oleh model."
                 + (f" {len(hasil) - len(baru)} sudah punya kasus dan dilewati." if len(hasil) > len(baru) else ""))
    _langkah(db, p, 3, "berjalan")
    llm = buat_llm(p.mode)
    antre = db.scalars(select(Temuan).where(Temuan.pemeriksaan_id == p.id, Temuan.status == "antre").order_by(Temuan.prioritas.desc(), Temuan.id)).all()
    for t in antre:
        _selidiki_temuan(db, t, c, None, llm)
    n = {x: 0 for x in ("terjelaskan", "butuh_bukti", "perlu_ditinjau")}
    for x in db.scalars(select(Temuan.keluaran).where(Temuan.pemeriksaan_id == p.id)):
        n[x] += 1
    _langkah(db, p, 3, "selesai", f"{sum(n.values())} kasus diselidiki.")
    p.ringkasan = {**p.ringkasan, **n}
    p.status, p.selesai = "selesai", sekarang()
    _langkah(db, p, 4, "selesai", f"{n['terjelaskan']} terjelaskan, {n['butuh_bukti']} butuh bukti, {n['perlu_ditinjau']} perlu ditinjau. Menunggu keputusan pengawas.")


def _selidiki_temuan(db: Session, t: Temuan, c: Konteks, jawaban: Jawaban | None, llm) -> None:
    tx = next(x for x in c.transaksi if x.id == t.transaksi_id)
    terkait = [x for x in c.transaksi if x.kode in t.terkait]

    def log(jenis, pesan, data):
        catat(db, "agen", jenis, pesan, pemeriksaan_id=t.pemeriksaan_id, temuan_id=t.id, data=data)

    h = selidiki(tx, t.sinyal, terkait, c, jawaban, llm, log)
    t.keluaran, t.ringkasan, t.pertanyaan, t.bukti_tes = h["keluaran"], h["ringkasan"], h["pertanyaan"], h["tes"]
    t.status, t.galat = "menunggu_keputusan", None
    aksi.kedaluwarsakan(db, t.id)
    usul = usulkan_aksi(h, h["tes_utama"], jawaban is not None, t.dana_ditahan)
    for u in usul:
        db.add(Persetujuan(temuan_id=t.id, isi_awal=u["isi"], **u))
    log("usulan", f"{tx.kode}: {h['keluaran'].replace('_', ' ')}. " + (
        "Usulan: " + ", ".join(u["aksi"].replace("_", " ") for u in usul) + "; menunggu persetujuan." if usul
        else "Lampiran perlu dinilai pengawas; agen tidak mengusulkan aksi."), {})


def mulai_periksa_ulang(db: Session, t: Temuan, mode: str) -> None:
    """Pemanggil sudah mengubah status menjadi 'diperiksa_ulang' dan commit."""
    _latar(_periksa_ulang, t.id, mode)


def _periksa_ulang(tid: int, mode: str) -> None:
    with Sesi() as db:
        t = db.get(Temuan, tid)
        try:
            semua = db.scalars(select(Klarifikasi).where(Klarifikasi.temuan_id == tid, Klarifikasi.dijawab.is_not(None)).order_by(Klarifikasi.id)).all()
            data = {}
            for x in semua:
                if x.nama_berkas:  # angka tanpa lampiran tidak dipakai
                    data.update(x.data_jawaban)
            j = Jawaban("\n".join(x.jawaban for x in semua), data, any(x.nama_berkas for x in semua))
            _selidiki_temuan(db, t, Konteks.dari_db(db), j, buat_llm(mode))
        except Exception as e:
            db.rollback()
            if not isinstance(e, gemini.GalatLLM):
                logger.exception("Pemeriksaan ulang temuan %s gagal", tid)
            t = db.get(Temuan, tid)
            t.status = "gagal"
            t.galat = str(e) if isinstance(e, gemini.GalatLLM) else "Terjadi kesalahan di server."
            catat(db, "sistem", "galat", f"Pemeriksaan ulang terhenti: {t.galat}", pemeriksaan_id=t.pemeriksaan_id, temuan_id=tid)


def pulihkan(db: Session) -> None:
    """Pekerjaan yang terputus karena server mati dijadikan 'gagal' supaya bisa dilanjutkan."""
    a = db.execute(update(Pemeriksaan).where(Pemeriksaan.status == "berjalan").values(status="gagal", galat="Server dimulai ulang saat pemeriksaan berjalan."))
    b = db.execute(update(Temuan).where(Temuan.status == "diperiksa_ulang").values(status="gagal", galat="Server dimulai ulang saat pemeriksaan berjalan."))
    if a.rowcount or b.rowcount:
        catat(db, "sistem", "galat", "Pekerjaan yang terputus ditandai agar bisa dilanjutkan.")
    else:
        db.rollback()
