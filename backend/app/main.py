import json
from contextlib import asynccontextmanager
from datetime import date

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from . import akun, aksi, demo, ekspor, gemini, konfigurasi as k, layanan
from .audit import catat, periksa_rantai
from .basisdata import (Bukti, HargaAcuan, Anggaran, Klarifikasi, LogAgen, Pemeriksaan, Penerima, Pengguna,
                        Persetujuan, Sesi, Temuan, Transaksi, sekarang, siapkan_tabel)

from .impor import KOLOM, GalatImpor, angka, impor
from .keamanan import ambil_db, pengguna_aktif, wajib_peran
from .model import META, muat_model


@asynccontextmanager
async def hidup(_: FastAPI):
    k.periksa_produksi()
    siapkan_tabel()
    with Sesi() as db:
        if k.MODE_DEMO:
            demo.pastikan_akun(db)
            if n := demo.isi_bila_kosong(db):
                catat(db, "sistem", "data", f"Data demo dimuat ({n} transaksi).")
        akun.pastikan_admin(db)
        layanan.pulihkan(db)
    muat_model()
    yield


app = FastAPI(title="antinyawit", version="1.1.0", lifespan=hidup,
              **({"docs_url": None, "redoc_url": None, "openapi_url": None} if k.PRODUKSI else {}))
if k.ASAL_CORS:
    app.add_middleware(CORSMiddleware, allow_origins=k.ASAL_CORS, allow_methods=["*"], allow_headers=["*"])

app.include_router(akun.rute)
app.include_router(ekspor.rute)

pencatat, pengawas, pembaca_audit = wajib_peran("pencatat"), wajib_peran("pengawas"), wajib_peran("pengawas", "admin")
MAKS_KIRIMAN = k.MAKS_UKURAN_GAMBAR + 1024 * 1024


@app.middleware("http")
async def kepala_aman(req: Request, lanjut):
    if req.method in ("POST", "PATCH", "PUT"):
        panjang = req.headers.get("content-length", "")
        if "transfer-encoding" in req.headers or (panjang.isdigit() and int(panjang) > MAKS_KIRIMAN):
            return JSONResponse({"detail": "Kiriman terlalu besar. Maksimal 6 MB per berkas."}, 413)
    r = await lanjut(req)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if req.url.path not in ("/docs", "/redoc"):  # hanya ada di luar produksi dan memuat berkas dari CDN
        r.headers["Content-Security-Policy"] = ("default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                                                "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
    if req.url.scheme == "https":
        r.headers["Strict-Transport-Security"] = "max-age=31536000"
    if req.url.path.startswith("/api/"):
        r.headers.setdefault("Cache-Control", "no-store")
    else:  # nama berkas di /assets memuat sidik isinya, jadi boleh disimpan selamanya
        r.headers["Cache-Control"] = "public, max-age=31536000, immutable" if req.url.path.startswith("/assets/") and r.status_code == 200 else "no-cache"
    return r


@app.exception_handler(aksi.AksiDitolak)
async def _ditolak(_, e):
    return JSONResponse({"detail": str(e)}, 409)


@app.exception_handler(layanan.Bentrok)
async def _bentrok(_, e):
    return JSONResponse({"detail": str(e)}, 409)


@app.exception_handler(GalatImpor)
async def _impor(_, e):
    return JSONResponse({"detail": "Berkas belum disimpan. Perbaiki lalu unggah lagi.", "daftar": e.daftar[:50], "jumlah_galat": len(e.daftar)}, 422)


def _ambil(db: Session, kelas, id_: int):
    o = db.get(kelas, id_)
    if not o:
        raise HTTPException(404, "Data tidak ditemukan.")
    return o


def _baris(o, *buang) -> dict:
    return {c.name: getattr(o, c.name) for c in o.__table__.columns if c.name not in ("isi_berkas", *buang)}


# ---------- masuk ----------
@app.get("/api/info")
def info():
    return {"mode_demo": k.MODE_DEMO, "llm_tersedia": gemini.tersedia(), "model_llm": k.GEMINI_MODEL if gemini.tersedia() else None}


@app.get("/api/sehat")
def sehat(db: Session = Depends(ambil_db)):
    db.execute(text("SELECT 1"))
    return {"ok": True}


@app.post("/api/demo/muat")
def muat_demo(p: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    if not k.MODE_DEMO:
        raise HTTPException(404, "Mode demo tidak aktif.")
    if demo.data_asli_ada(db):
        raise HTTPException(409, "Sudah ada akun kerja di sini. Data demo tidak dimuat agar data asli tidak terhapus.")
    if db.scalar(select(Pemeriksaan.id).where(Pemeriksaan.status == "berjalan")) or db.scalar(select(Temuan.id).where(Temuan.status == "diperiksa_ulang")):
        raise HTTPException(409, "Tunggu pemeriksaan selesai.")
    n = demo.muat_ulang(db)
    catat(db, p.username, "data", f"Data kerja diganti dengan data demo ({n} transaksi).")
    return {"transaksi": n}


# ---------- data ----------
@app.get("/api/data")
def data(_: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    jumlah = {n: db.scalar(select(func.count(c.id))) for n, c in
              (("anggaran", Anggaran), ("harga_acuan", HargaAcuan), ("penerima", Penerima), ("bukti", Bukti), ("transaksi", Transaksi))}
    return {"jumlah": jumlah, "kolom": {j: {"wajib": w, "opsional": o} for j, (w, o) in KOLOM.items()}}


@app.get("/api/transaksi")
def daftar_transaksi(cari: str = "", halaman: int = Query(1, ge=1), _: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    q = select(Transaksi)
    if cari.strip():
        s = f"%{cari.strip().lower()}%"
        q = q.where(func.lower(Transaksi.barang).like(s) | func.lower(Transaksi.vendor).like(s) | func.lower(Transaksi.kode).like(s))
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    baris = db.scalars(q.order_by(Transaksi.tanggal.desc(), Transaksi.id.desc()).offset((halaman - 1) * 50).limit(50))
    return {"total": total, "baris": [{**_baris(t), "unit_kerja": t.unit.nama} for t in baris]}


@app.post("/api/unggah/{jenis}")
def unggah(jenis: str, berkas: UploadFile = File(...), p: Pengguna = Depends(pencatat), db: Session = Depends(ambil_db)):
    if jenis not in KOLOM:
        raise HTTPException(404, "Jenis data tidak dikenal.")
    n = impor(db, jenis, berkas.file.read(k.MAKS_UKURAN_CSV + 1), berkas.filename or "tanpa-nama.csv")
    catat(db, p.username, "data", f"{n} baris {jenis.replace('_', ' ')} diunggah.", data={"berkas": berkas.filename})
    return {"baris": n}


class Pembatalan(BaseModel):
    alasan: str = Field(min_length=5, max_length=300)


@app.post("/api/transaksi/{id_}/batalkan")
def batalkan_transaksi(id_: int, d: Pembatalan, p: Pengguna = Depends(pencatat), db: Session = Depends(ambil_db)):
    """Membuang baris yang salah unggah. Isinya tetap tersimpan di jejak audit."""
    t = _ambil(db, Transaksi, id_)
    if db.scalar(select(Pemeriksaan.id).where(Pemeriksaan.status == "berjalan")):
        raise HTTPException(409, "Tunggu pemeriksaan selesai.")
    if any(x.transaksi_id == id_ or t.kode in x.terkait for x in db.scalars(select(Temuan))):
        raise HTTPException(409, f"{t.kode} sudah menjadi bagian dari temuan. Jelaskan lewat klarifikasi.")
    isi = {**_baris(t), "unit_kerja": t.unit.nama}
    db.delete(t)
    catat(db, p.username, "data", f"Transaksi {t.kode} dibatalkan: {d.alasan.strip()}", data=isi)
    return {"ok": True}


def _baca_berkas(f: UploadFile, pdf: bool) -> tuple[bytes, str]:
    """Jenis berkas ditentukan dari isinya, bukan dari nama atau header kiriman."""
    isi = f.file.read(k.MAKS_UKURAN_GAMBAR + 1)
    if len(isi) > k.MAKS_UKURAN_GAMBAR:
        raise HTTPException(413, "Ukuran berkas maksimal 6 MB.")
    if isi.startswith(b"\x89PNG\r\n\x1a\n"):
        return isi, "image/png"
    if isi.startswith(b"\xff\xd8\xff"):
        return isi, "image/jpeg"
    if isi[:4] == b"RIFF" and isi[8:12] == b"WEBP":
        return isi, "image/webp"
    if pdf and isi.startswith(b"%PDF-"):
        return isi, "application/pdf"
    raise HTTPException(415, "Gunakan gambar PNG, JPG, atau WebP" + (", atau PDF." if pdf else "."))


@app.get("/api/bukti")
def daftar_bukti(_: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    q = select(Bukti).order_by((Bukti.status_baca == "dikonfirmasi"), Bukti.id.desc()).limit(300)
    return [_baris(b) for b in db.scalars(q)]


@app.post("/api/bukti/gambar")
def unggah_nota(berkas: UploadFile = File(...), kode: str = Form(..., min_length=1, max_length=60), p: Pengguna = Depends(pencatat),
                db: Session = Depends(ambil_db)):
    kode = kode.strip()
    b = db.scalar(select(Bukti).where(Bukti.kode == kode))
    if b and b.nama_berkas:
        raise HTTPException(409, f"Bukti {kode} sudah punya gambar.")
    isi, tipe = _baca_berkas(berkas, pdf=False)
    hasil, pesan = None, "Baca otomatis tidak aktif. Isi data nota secara manual."
    if gemini.tersedia():
        try:
            hasil, pesan = gemini.Gemini().baca_nota(isi, tipe), "Periksa hasil baca, lalu konfirmasi."
        except gemini.GalatLLM as e:
            pesan = f"{e} Isi data nota secara manual."
    if not b:
        b = Bukti(kode=kode)
        db.add(b)
    b.status_baca, b.hasil_baca = "perlu_konfirmasi", hasil
    b.nama_berkas, b.tipe_berkas, b.isi_berkas = (berkas.filename or "nota")[:200], tipe, isi
    db.flush()
    catat(db, p.username, "data", f"Gambar nota {kode} diunggah; menunggu konfirmasi.", data={"hasil_baca": hasil})
    return {**_baris(b), "pesan": pesan}


class KonfirmasiNota(BaseModel):
    nomor_nota: str = Field("", max_length=80)
    vendor: str = Field(min_length=1, max_length=160)
    tanggal: date | None = None
    total_nota: float = Field(ge=0, le=1e13)
    nominal_transfer: float | None = Field(None, ge=0, le=1e13)
    nominal_pengembalian: float = Field(0, ge=0, le=1e13)


@app.post("/api/bukti/{id_}/konfirmasi")
def konfirmasi_nota(id_: int, d: KonfirmasiNota, p: Pengguna = Depends(pencatat), db: Session = Depends(ambil_db)):
    b = _ambil(db, Bukti, id_)
    if b.status_baca == "dikonfirmasi":
        raise HTTPException(409, "Nota ini sudah dikonfirmasi.")
    for n, v in d.model_dump().items():
        setattr(b, n, v)
    b.status_baca = "dikonfirmasi"
    catat(db, p.username, "data", f"Hasil baca nota {b.kode} dikonfirmasi.",
          data={"hasil_baca": b.hasil_baca, "dikonfirmasi": d.model_dump(mode="json")})
    return _baris(b)


def _kirim_berkas(o):
    if not o.nama_berkas:
        raise HTTPException(404, "Tidak ada berkas.")
    jenis = "attachment" if o.tipe_berkas == "application/pdf" else "inline"
    return Response(o.isi_berkas, media_type=o.tipe_berkas, headers={"Content-Disposition": jenis, "Cache-Control": "private, no-store"})


@app.get("/api/bukti/{id_}/berkas")
def berkas_bukti(id_: int, _: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    return _kirim_berkas(_ambil(db, Bukti, id_))


# ---------- pemeriksaan ----------
class Mulai(BaseModel):
    instruksi: str = Field(min_length=3, max_length=500)
    mode: str = Field("aturan", pattern="^(llm|aturan)$")


class Mode(BaseModel):
    mode: str = Field("aturan", pattern="^(llm|aturan)$")


def _cek_mode(mode: str):
    if mode == "llm" and not gemini.tersedia():
        raise HTTPException(400, "Mode AI memerlukan GEMINI_API_KEY di server.")


@app.post("/api/pemeriksaan", status_code=201)
def mulai(d: Mulai, p: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    _cek_mode(d.mode)
    return _baris(layanan.mulai(db, d.instruksi.strip(), d.mode, p.username))


@app.post("/api/pemeriksaan/{id_}/lanjutkan")
def lanjutkan(id_: int, d: Mode, p: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    _cek_mode(d.mode)
    layanan.lanjutkan(db, _ambil(db, Pemeriksaan, id_), d.mode, p.username)
    return {"ok": True}


@app.get("/api/pemeriksaan/terakhir")
def terakhir(_: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    p = db.scalar(select(Pemeriksaan).order_by(Pemeriksaan.id.desc()).limit(1))
    if not p:
        return None
    log = db.scalars(select(LogAgen).where(LogAgen.pemeriksaan_id == p.id, LogAgen.aktor.in_(["agen", "sistem"])).order_by(LogAgen.id.desc()).limit(200)).all()
    return {**_baris(p), "log": [_baris(x, "hash", "hash_sebelum", "data") for x in reversed(log)]}


# ---------- temuan ----------
def _temuan(t: Temuan) -> dict:
    return {**_baris(t), "transaksi": {**_baris(t.transaksi), "unit_kerja": t.transaksi.unit.nama}}


@app.get("/api/temuan")
def daftar_temuan(_: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    usulan = dict(db.execute(select(Persetujuan.temuan_id, func.count()).where(Persetujuan.status == "menunggu").group_by(Persetujuan.temuan_id)).all())
    return [{**_temuan(t), "usulan_menunggu": usulan.get(t.id, 0)} for t in db.scalars(select(Temuan).order_by(Temuan.prioritas.desc(), Temuan.id))]


@app.get("/api/temuan/{id_}")
def rinci_temuan(id_: int, _: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    t = _ambil(db, Temuan, id_)
    urut = lambda kelas: db.scalars(select(kelas).where(kelas.temuan_id == id_).order_by(kelas.id)).all()
    b = db.scalar(select(Bukti).where(Bukti.kode == t.transaksi.kode_bukti)) if t.transaksi.kode_bukti else None
    return {**_temuan(t), "persetujuan": [_baris(x) for x in urut(Persetujuan)], "klarifikasi": [_baris(x) for x in urut(Klarifikasi)],
            "log": [_baris(x, "hash", "hash_sebelum") for x in urut(LogAgen)], "bukti": _baris(b) if b else None}


class Keputusan(BaseModel):
    keputusan: str = Field(pattern="^(setujui|tolak)$")
    aksi: str | None = None
    isi: str | None = Field(None, max_length=2000)
    catatan: str = Field("", max_length=1000)


class Tindakan(BaseModel):
    aksi: str
    isi: str = Field("", max_length=2000)


@app.post("/api/persetujuan/{id_}/putuskan")
def putuskan(id_: int, d: Keputusan, p: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    x = _ambil(db, Persetujuan, id_)
    aksi.putuskan(db, x, p.username, d.keputusan, d.aksi, d.isi, d.catatan)
    return {"ok": True}


@app.post("/api/persetujuan/{id_}/jalankan")
def jalankan(id_: int, _: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    """Pintu langsung ke pelaksanaan aksi. Selalu menolak usulan yang belum disetujui."""
    aksi.jalankan(db, _ambil(db, Persetujuan, id_))
    return {"ok": True}


@app.post("/api/temuan/{id_}/tindakan")
def tindakan(id_: int, d: Tindakan, p: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    aksi.tindakan_pengawas(db, _ambil(db, Temuan, id_), p.username, d.aksi, d.isi)
    return {"ok": True}


@app.post("/api/temuan/{id_}/coba-lagi")
def coba_lagi(id_: int, d: Mode, p: Pengguna = Depends(pengawas), db: Session = Depends(ambil_db)):
    _cek_mode(d.mode)
    if db.execute(update(Temuan).where(Temuan.id == id_, Temuan.status == "gagal").values(status="diperiksa_ulang", galat=None)).rowcount != 1:
        raise HTTPException(409, "Kasus ini tidak sedang gagal.")
    catat(db, p.username, "instruksi", "Pemeriksaan ulang dicoba lagi.", temuan_id=id_, data={"mode": d.mode})
    layanan.mulai_periksa_ulang(db, db.get(Temuan, id_), d.mode)
    return {"ok": True}


# ---------- klarifikasi ----------
@app.get("/api/klarifikasi")
def daftar_klarifikasi(_: Pengguna = Depends(pencatat), db: Session = Depends(ambil_db)):
    q = select(Klarifikasi, Temuan).join(Temuan, Temuan.id == Klarifikasi.temuan_id).order_by(Klarifikasi.dijawab.is_not(None), Klarifikasi.id.desc())
    # Pencatat melihat pertanyaan dan transaksinya, bukan penilaian internal agen.
    return [{**_baris(x), "transaksi": {**_baris(t.transaksi), "unit_kerja": t.transaksi.unit.nama},
             "sinyal": [s["kode"] for s in t.sinyal], "ditutup": t.status == "ditutup"} for x, t in db.execute(q)]


@app.post("/api/klarifikasi/{id_}/jawab")
def jawab(id_: int, jawaban: str = Form(..., min_length=3, max_length=2000), harga_pembanding: str = Form(""),
          jumlah_penerima: str = Form(""), nominal_pengembalian: str = Form(""), nomor_nota: str = Form("", max_length=80),
          berkas: UploadFile | None = File(None), p: Pengguna = Depends(pencatat), db: Session = Depends(ambil_db)):
    x = _ambil(db, Klarifikasi, id_)
    t = db.get(Temuan, x.temuan_id)
    d = {}
    for n, v in (("harga_pembanding", harga_pembanding), ("jumlah_penerima", jumlah_penerima), ("nominal_pengembalian", nominal_pengembalian)):
        if v.strip():
            try:
                d[n] = angka(v)
            except ValueError as e:
                raise HTTPException(422, f"{n.replace('_', ' ').capitalize()}: {e}.") from None
            if d[n] <= 0:
                raise HTTPException(422, f"{n.replace('_', ' ').capitalize()} harus lebih dari 0.")
    if nomor_nota.strip():
        d["nomor_nota"] = nomor_nota.strip()
    nama = tipe = isi = None
    if berkas and berkas.filename:
        isi, tipe = _baca_berkas(berkas, pdf=True)
        nama = berkas.filename[:200]
    if t.status == "ditutup":
        raise HTTPException(409, "Kasus ini sudah ditutup.")
    klaim = db.execute(update(Klarifikasi).where(Klarifikasi.id == id_, Klarifikasi.dijawab.is_(None)).values(
        jawaban=jawaban.strip(), data_jawaban=d, nama_berkas=nama, tipe_berkas=tipe, isi_berkas=isi, dijawab_oleh=p.username, dijawab=sekarang()))
    if klaim.rowcount != 1:
        db.rollback()
        raise HTTPException(409, "Klarifikasi ini sudah dijawab.")
    t.status = "diperiksa_ulang"
    catat(db, p.username, "jawaban", f"Jawaban klarifikasi {t.transaksi.kode} diterima" + (" beserta lampiran." if nama else " tanpa lampiran."),
          pemeriksaan_id=t.pemeriksaan_id, temuan_id=t.id, data={"jawaban": jawaban.strip(), **d, "berkas": nama})
    layanan.mulai_periksa_ulang(db, t, db.get(Pemeriksaan, t.pemeriksaan_id).mode if gemini.tersedia() else "aturan")
    return {"ok": True}


@app.get("/api/klarifikasi/{id_}/berkas")
def berkas_klarifikasi(id_: int, _: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    return _kirim_berkas(_ambil(db, Klarifikasi, id_))


# ---------- audit dan evaluasi ----------
@app.get("/api/audit")
def audit(sebelum: int | None = None, jenis: str = "", _: Pengguna = Depends(pembaca_audit), db: Session = Depends(ambil_db)):
    q = select(LogAgen).order_by(LogAgen.id.desc()).limit(100)
    if sebelum:
        q = q.where(LogAgen.id < sebelum)
    if jenis:
        q = q.where(LogAgen.jenis == jenis)
    return [_baris(x) for x in db.scalars(q)]


@app.get("/api/audit/periksa")
def audit_periksa(_: Pengguna = Depends(pembaca_audit), db: Session = Depends(ambil_db)):
    return periksa_rantai(db)


@app.get("/api/evaluasi")
def evaluasi(_: Pengguna = Depends(pengguna_aktif)):
    agen = k.AKAR / "docs" / "evaluasi_agen.json"
    return {"deteksi": json.loads(META.read_text(encoding="utf-8")),
            "agen": json.loads(agen.read_text(encoding="utf-8")) if agen.exists() else None}


ANTARMUKA = k.AKAR / "frontend" / "dist"
if ANTARMUKA.exists():
    app.mount("/", StaticFiles(directory=ANTARMUKA, html=True), name="antarmuka")
