"""Pemulihan dari terminal server.

  python -m app.kelola tambah-pengguna USERNAME "NAMA" pencatat|pengawas|admin
  python -m app.kelola atur-ulang-sandi USERNAME
  python -m app.kelola kosongkan-demo      menghapus data demo sebelum dipakai sungguhan
"""
import getpass
import sys

from sqlalchemy import select

from . import demo
from .audit import catat
from .basisdata import Pengguna, Sesi, siapkan_tabel
from .keamanan import hash_sandi


def minta_sandi() -> str:
    sandi = getpass.getpass("Kata sandi (minimal 10 karakter): ")
    if len(sandi) < 10:
        sys.exit("Kata sandi terlalu pendek.")
    return sandi


def kosongkan_demo() -> None:
    siapkan_tabel()
    with Sesi() as db:
        if demo.data_asli_ada(db):
            sys.exit("Sudah ada akun kerja, jadi datanya dianggap asli dan tidak dihapus.")
        if input("Semua transaksi, bukti, dan temuan akan dihapus permanen. Ketik HAPUS untuk lanjut: ") != "HAPUS":
            sys.exit("Dibatalkan.")
        demo.kosongkan(db)
        catat(db, "terminal", "data", "Data demo dikosongkan.")
    print("Selesai. Jejak audit tetap disimpan.")


def main(arg: list[str]) -> None:
    if arg == ["kosongkan-demo"]:
        return kosongkan_demo()
    tambah = len(arg) == 4 and arg[0] == "tambah-pengguna" and arg[3] in ("pencatat", "pengawas", "admin")
    ulang = len(arg) == 2 and arg[0] == "atur-ulang-sandi"
    if not (tambah or ulang):
        sys.exit(__doc__)
    nama = arg[1].strip().lower()
    siapkan_tabel()
    with Sesi() as db:
        p = db.scalar(select(Pengguna).where(Pengguna.username == nama))
        if tambah and p:
            sys.exit(f"Nama pengguna {nama} sudah dipakai.")
        if ulang and (not p or p.sandi_hash is None):
            sys.exit(f"Akun {nama} tidak ditemukan.")
        sandi = minta_sandi()
        if tambah:
            db.add(Pengguna(username=nama, nama=arg[2], peran=arg[3], sandi_hash=hash_sandi(sandi)))
            catat(db, "terminal", "akun", f"Akun {nama} ditambahkan sebagai {arg[3]}.")
        else:
            p.sandi_hash, p.aktif, p.wajib_ganti, p.versi_sesi = hash_sandi(sandi), True, False, p.versi_sesi + 1
            catat(db, "terminal", "akun", f"Kata sandi {nama} diatur ulang.")
    print("Selesai.")


if __name__ == "__main__":
    main(sys.argv[1:])
