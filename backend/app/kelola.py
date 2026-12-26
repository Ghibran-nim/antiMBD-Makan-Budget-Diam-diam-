"""Menambah akun tetap:  python -m app.kelola tambah-pengguna USERNAME "NAMA" pencatat|pengawas"""
import getpass
import sys

from .basisdata import Pengguna, Sesi, siapkan_tabel
from .keamanan import hash_sandi

if __name__ == "__main__":
    if len(sys.argv) != 5 or sys.argv[1] != "tambah-pengguna" or sys.argv[4] not in ("pencatat", "pengawas"):
        sys.exit(__doc__)
    sandi = getpass.getpass("Kata sandi (minimal 10 karakter): ")
    if len(sandi) < 10:
        sys.exit("Kata sandi terlalu pendek.")
    siapkan_tabel()
    with Sesi() as db:
        db.add(Pengguna(username=sys.argv[2], nama=sys.argv[3], peran=sys.argv[4], sandi_hash=hash_sandi(sandi)))
        db.commit()
    print("Akun ditambahkan.")
