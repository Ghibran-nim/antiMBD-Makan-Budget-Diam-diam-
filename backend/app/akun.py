"""Masuk, kata sandi, dan kelola pengguna. Admin mengurus akun, tetapi tidak bisa memeriksa atau memutuskan kasus."""
import logging
import re
import secrets
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .audit import catat
from .basisdata import Pengguna
from .keamanan import ambil_db, buat_token, cocok_sandi, hash_sandi, pengguna_aktif, sesi_aktif, wajib_peran

rute = APIRouter(prefix="/api")
admin = wajib_peran("admin")
PERAN = "^(pencatat|pengawas|admin)$"
MIN_SANDI = 10


class Pembatas:
    """Jumlah gagal masuk per kunci dalam satu jendela waktu. Cukup di memori karena prosesnya satu."""
    JENDELA = 15 * 60

    def __init__(self):
        self.gagal: dict[tuple, list[float]] = defaultdict(list)

    def penuh(self, kunci: tuple, maks: int) -> bool:
        batas = time.monotonic() - self.JENDELA
        self.gagal[kunci] = [w for w in self.gagal[kunci] if w > batas]
        if not self.gagal[kunci]:
            del self.gagal[kunci]
            return False
        return len(self.gagal[kunci]) >= maks

    def catat(self, *kunci: tuple) -> None:
        if len(self.gagal) > 20_000:
            self.gagal.clear()
        for x in kunci:
            self.gagal[x].append(time.monotonic())


pembatas = Pembatas()


def pastikan_admin(db: Session) -> None:
    """Admin pertama dibuat dari ADMIN_SANDI, hanya bila belum ada admin."""
    if db.scalar(select(Pengguna.id).where(Pengguna.peran == "admin").limit(1)):
        return
    if k.ADMIN_SANDI:
        db.add(Pengguna(username="admin", nama="Administrator", peran="admin", sandi_hash=hash_sandi(k.ADMIN_SANDI), wajib_ganti=True))
        catat(db, "sistem", "akun", "Akun admin pertama dibuat dari ADMIN_SANDI.")
    elif not k.MODE_DEMO:
        logging.getLogger("uvicorn.error").warning("Belum ada admin. Isi ADMIN_SANDI (minimal 12 karakter), lalu mulai ulang.")


def _ringkas(p: Pengguna) -> dict:
    return {"id": p.id, "username": p.username, "nama": p.nama, "peran": p.peran, "aktif": p.aktif, "wajib_ganti": p.wajib_ganti,
            "demo": p.sandi_hash is None}


def _sesi(p: Pengguna) -> dict:
    return {"token": buat_token(p), "pengguna": _ringkas(p)}


# ---------- masuk ----------
class Masuk(BaseModel):
    username: str = Field(max_length=60)
    sandi: str = Field(max_length=200)


class MasukDemo(BaseModel):
    peran: str


@rute.post("/masuk")
def masuk(d: Masuk, req: Request, db: Session = Depends(ambil_db)):
    nama = d.username.strip().lower()
    alamat = req.client.host if req.client else "?"
    if pembatas.penuh((alamat, nama), 5) or pembatas.penuh((alamat,), 30) or pembatas.penuh(("akun", nama), 30):
        raise HTTPException(429, "Terlalu banyak percobaan. Coba lagi dalam 15 menit.")
    p = db.scalar(select(Pengguna).where(Pengguna.username == nama))
    if not cocok_sandi(d.sandi, p.sandi_hash if p else None) or not p.aktif:
        pembatas.catat((alamat, nama), (alamat,), ("akun", nama))
        if pembatas.penuh((alamat, nama), 5):
            catat(db, "sistem", "akun", "Percobaan masuk dihentikan sementara setelah 5 kali gagal.", data={"username": nama, "alamat": alamat})
        raise HTTPException(401, "Nama pengguna atau kata sandi salah.")
    pembatas.gagal.pop((alamat, nama), None)
    catat(db, p.username, "akun", "Masuk.")
    return _sesi(p)


@rute.post("/masuk-demo")
def masuk_demo(d: MasukDemo, db: Session = Depends(ambil_db)):
    p = db.scalar(select(Pengguna).where(Pengguna.username == f"demo-{d.peran}", Pengguna.aktif)) if k.MODE_DEMO else None
    if not p:
        raise HTTPException(404, "Akun demo tidak tersedia.")
    return _sesi(p)


@rute.get("/saya")
def saya(p: Pengguna = Depends(sesi_aktif)):
    return _ringkas(p)


class GantiSandi(BaseModel):
    lama: str = Field(max_length=200)
    baru: str = Field(min_length=MIN_SANDI, max_length=200)


@rute.post("/saya/sandi")
def ganti_sandi(d: GantiSandi, p: Pengguna = Depends(sesi_aktif), db: Session = Depends(ambil_db)):
    if p.sandi_hash is None:
        raise HTTPException(409, "Akun demo tidak memakai kata sandi.")
    if pembatas.penuh(("sandi", p.id), 5):
        raise HTTPException(429, "Terlalu banyak percobaan. Coba lagi dalam 15 menit.")
    if not cocok_sandi(d.lama, p.sandi_hash):
        pembatas.catat(("sandi", p.id))
        raise HTTPException(422, "Kata sandi lama salah.")
    if d.baru == d.lama or d.baru.lower() == p.username:
        raise HTTPException(422, "Pilih kata sandi yang berbeda dari yang lama dan dari nama pengguna.")
    p.sandi_hash, p.wajib_ganti, p.versi_sesi = hash_sandi(d.baru), False, p.versi_sesi + 1
    catat(db, p.username, "akun", "Kata sandi diganti. Sesi di perangkat lain diakhiri.")
    return _sesi(p)


@rute.post("/saya/keluar-semua")
def keluar_semua(p: Pengguna = Depends(pengguna_aktif), db: Session = Depends(ambil_db)):
    if p.sandi_hash is None:
        raise HTTPException(409, "Akun demo dipakai bersama, jadi sesinya tidak bisa diakhiri dari sini.")
    p.versi_sesi += 1
    catat(db, p.username, "akun", "Semua sesi diakhiri.")
    return {"ok": True}


# ---------- kelola pengguna ----------
class PenggunaBaru(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    nama: str = Field(min_length=2, max_length=120)
    peran: str = Field(pattern=PERAN)


class UbahPengguna(BaseModel):
    nama: str | None = Field(None, min_length=2, max_length=120)
    peran: str | None = Field(None, pattern=PERAN)
    aktif: bool | None = None


def _sandi_awal() -> str:
    return secrets.token_urlsafe(12)


@rute.get("/pengguna")
def daftar_pengguna(_: Pengguna = Depends(admin), db: Session = Depends(ambil_db)):
    return [_ringkas(p) for p in db.scalars(select(Pengguna).order_by(Pengguna.aktif.desc(), Pengguna.nama))]


@rute.post("/pengguna", status_code=201)
def tambah_pengguna(d: PenggunaBaru, a: Pengguna = Depends(admin), db: Session = Depends(ambil_db)):
    nama = d.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,59}", nama) or nama.startswith("demo-"):
        raise HTTPException(422, "Nama pengguna memakai huruf kecil, angka, titik, garis bawah, atau tanda hubung.")
    if db.scalar(select(Pengguna.id).where(Pengguna.username == nama)):
        raise HTTPException(409, f"Nama pengguna {nama} sudah dipakai.")
    sandi = _sandi_awal()
    p = Pengguna(username=nama, nama=d.nama.strip(), peran=d.peran, sandi_hash=hash_sandi(sandi), wajib_ganti=True)
    db.add(p)
    catat(db, a.username, "akun", f"Akun {nama} ditambahkan sebagai {d.peran}.")
    return {**_ringkas(p), "sandi_awal": sandi}


def _akun_lain(db: Session, id_: int, a: Pengguna) -> Pengguna:
    p = db.get(Pengguna, id_)
    if not p:
        raise HTTPException(404, "Pengguna tidak ditemukan.")
    if p.id == a.id:  # sekaligus menjamin selalu tersisa satu admin aktif
        raise HTTPException(409, "Akun Anda sendiri tidak bisa diubah dari sini.")
    if p.sandi_hash is None:
        raise HTTPException(409, "Akun demo diatur lewat MODE_DEMO.")
    return p


@rute.patch("/pengguna/{id_}")
def ubah_pengguna(id_: int, d: UbahPengguna, a: Pengguna = Depends(admin), db: Session = Depends(ambil_db)):
    p = _akun_lain(db, id_, a)
    ubah = {n: v for n, v in d.model_dump(exclude_none=True).items() if getattr(p, n) != v}
    if ubah:
        lama = {n: getattr(p, n) for n in ubah}
        for n, v in ubah.items():
            setattr(p, n, v)
        p.versi_sesi += 1  # hak lama tidak boleh tertinggal di sesi yang masih terbuka
        catat(db, a.username, "akun", f"Akun {p.username} diubah.", data={"sebelum": lama, "sesudah": ubah})
    return _ringkas(p)


@rute.post("/pengguna/{id_}/atur-ulang-sandi")
def atur_ulang(id_: int, a: Pengguna = Depends(admin), db: Session = Depends(ambil_db)):
    p = _akun_lain(db, id_, a)
    sandi = _sandi_awal()
    p.sandi_hash, p.wajib_ganti, p.versi_sesi = hash_sandi(sandi), True, p.versi_sesi + 1
    catat(db, a.username, "akun", f"Kata sandi {p.username} diatur ulang.")
    return {**_ringkas(p), "sandi_awal": sandi}
