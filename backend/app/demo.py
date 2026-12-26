"""Data dan akun demo. Akun demo tidak punya kata sandi; hanya bisa dipakai saat MODE_DEMO aktif."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .basisdata import Dasar, LogAgen, Pengguna
from .impor import impor

FOLDER = k.AKAR / "data" / "demo"
URUTAN = ["anggaran", "harga_acuan", "penerima", "bukti", "transaksi"]


def pastikan_akun(db: Session) -> None:
    for username, nama, peran in (("demo-pencatat", "Pencatat Demo", "pencatat"), ("demo-pengawas", "Pengawas Demo", "pengawas")):
        if not db.scalar(select(Pengguna.id).where(Pengguna.username == username)):
            db.add(Pengguna(username=username, nama=nama, peran=peran))
    db.commit()


def muat_ulang(db: Session) -> int:
    """Mengosongkan data kerja lalu mengisi data demo. Jejak audit tetap dipertahankan."""
    for tabel in reversed(Dasar.metadata.sorted_tables):
        if tabel.name not in (Pengguna.__tablename__, LogAgen.__tablename__):
            db.execute(tabel.delete())
    n = 0
    for jenis in URUTAN:
        n = impor(db, jenis, (FOLDER / f"{jenis}.csv").read_bytes(), f"{jenis}.csv")
    return n
