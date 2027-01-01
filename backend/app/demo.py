"""Data dan akun demo. Akun demo tidak punya kata sandi; hanya bisa dipakai saat MODE_DEMO aktif."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import konfigurasi as k
from .basisdata import Dasar, LogAgen, Pengguna, Transaksi
from .impor import impor

FOLDER = k.AKAR / "data" / "demo"
URUTAN = ["anggaran", "harga_acuan", "penerima", "bukti", "transaksi"]


def pastikan_akun(db: Session) -> None:
    for username, nama, peran in (("demo-pencatat", "Pencatat Demo", "pencatat"), ("demo-pengawas", "Pengawas Demo", "pengawas")):
        if not db.scalar(select(Pengguna.id).where(Pengguna.username == username)):
            db.add(Pengguna(username=username, nama=nama, peran=peran))
    db.commit()


def data_asli_ada(db: Session) -> bool:
    """Ada akun kerja sungguhan berarti data bisa jadi asli, dan tidak boleh ditimpa data demo."""
    return bool(db.scalar(select(Pengguna.id).where(Pengguna.sandi_hash.is_not(None), Pengguna.peran != "admin").limit(1)))


def isi_bila_kosong(db: Session) -> int:
    return 0 if data_asli_ada(db) or db.scalar(select(Transaksi.id).limit(1)) else muat_ulang(db)


def kosongkan(db: Session) -> None:
    """Mengosongkan data kerja. Akun dan jejak audit tetap dipertahankan."""
    for tabel in reversed(Dasar.metadata.sorted_tables):
        if tabel.name not in (Pengguna.__tablename__, LogAgen.__tablename__):
            db.execute(tabel.delete())


def muat_ulang(db: Session) -> int:
    kosongkan(db)
    n = 0
    for jenis in URUTAN:
        n = impor(db, jenis, (FOLDER / f"{jenis}.csv").read_bytes(), f"{jenis}.csv")
    return n
