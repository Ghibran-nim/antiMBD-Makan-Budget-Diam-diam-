import base64
import hashlib
import hmac
import json
import os
import time

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .basisdata import Pengguna, Sesi

UMUR_TOKEN = 12 * 3600


def ambil_db():
    with Sesi() as db:
        yield db


def hash_sandi(sandi: str) -> str:
    garam = os.urandom(16)
    return garam.hex() + "$" + hashlib.scrypt(sandi.encode(), salt=garam, n=2**14, r=8, p=1).hex()


def cocok_sandi(sandi: str, tersimpan: str | None) -> bool:
    # Tetap menghitung hash bila akun tidak ada, agar waktu respons tidak membocorkan username.
    garam, nilai = (tersimpan or "00" * 16 + "$" + "00" * 64).split("$")
    hasil = hashlib.scrypt(sandi.encode(), salt=bytes.fromhex(garam), n=2**14, r=8, p=1).hex()
    return hmac.compare_digest(hasil, nilai) and tersimpan is not None


def _ttd(isi: str) -> str:
    return hmac.new(k.SECRET_KEY.encode(), isi.encode(), hashlib.sha256).hexdigest()


def buat_token(p: Pengguna) -> str:
    isi = base64.urlsafe_b64encode(json.dumps({"u": p.id, "v": p.versi_sesi, "exp": int(time.time()) + UMUR_TOKEN}).encode()).decode()
    return f"{isi}.{_ttd(isi)}"


def sesi_aktif(authorization: str = Header(""), db: Session = Depends(ambil_db)) -> Pengguna:
    token = authorization.removeprefix("Bearer ").strip()
    isi, _, ttd = token.partition(".")
    if isi and hmac.compare_digest(ttd.encode(), _ttd(isi).encode()):
        data = json.loads(base64.urlsafe_b64decode(isi))
        if data["exp"] > time.time() and (p := db.get(Pengguna, data["u"])) and p.aktif and (k.MODE_DEMO or p.sandi_hash) and p.versi_sesi == data.get("v"):
            return p
    raise HTTPException(401, "Sesi berakhir. Silakan masuk lagi.")


def pengguna_aktif(p: Pengguna = Depends(sesi_aktif)) -> Pengguna:
    if p.wajib_ganti:
        raise HTTPException(403, "Ganti kata sandi awal Anda sebelum melanjutkan.")
    return p


def wajib_peran(*peran: str):
    def cek(p: Pengguna = Depends(pengguna_aktif)) -> Pengguna:
        if p.peran not in peran:
            raise HTTPException(403, f"Hanya {' atau '.join(peran)} yang boleh melakukan ini.")
        return p
    return cek
