"""Jejak audit berantai: mengubah atau menghapus satu baris merusak hash baris sesudahnya."""
import hashlib
import json
import threading

from sqlalchemy import select
from sqlalchemy.orm import Session

from .basisdata import LogAgen, sekarang

_kunci = threading.Lock()
AWAL = "0" * 64


def _hitung(b: LogAgen) -> str:
    isi = json.dumps([b.waktu, b.aktor, b.jenis, b.pesan, b.pemeriksaan_id, b.temuan_id, b.data,
                      b.hash_sebelum], ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(isi.encode()).hexdigest()


def catat(db: Session, aktor: str, jenis: str, pesan: str, *, pemeriksaan_id=None, temuan_id=None,
          data: dict | None = None) -> None:
    """Menyimpan log SEKALIGUS commit perubahan di sesi ini, agar aksi dan jejaknya satu transaksi.

    Kunci dipegang sampai commit supaya dua thread tidak menyambung ke hash yang sama. Karena itu
    aplikasi dijalankan dengan satu proses worker.
    """
    # Bulatkan lewat JSON agar isi yang di-hash sama dengan yang nanti dibaca dari basis data.
    data = json.loads(json.dumps(data or {}, ensure_ascii=False, default=str))
    with _kunci:
        sebelum = db.scalar(select(LogAgen.hash).order_by(LogAgen.id.desc()).limit(1)) or AWAL
        b = LogAgen(waktu=sekarang().isoformat(timespec="milliseconds"), aktor=aktor, jenis=jenis,
                    pesan=pesan, pemeriksaan_id=pemeriksaan_id, temuan_id=temuan_id, data=data,
                    hash_sebelum=sebelum)
        b.hash = _hitung(b)
        db.add(b)
        db.commit()


def periksa_rantai(db: Session) -> dict:
    sebelum, n = AWAL, 0
    for b in db.scalars(select(LogAgen).order_by(LogAgen.id)):
        n += 1
        if b.hash_sebelum != sebelum or b.hash != _hitung(b):
            return {"utuh": False, "jumlah": n, "rusak_di": b.id}
        sebelum = b.hash
    return {"utuh": True, "jumlah": n, "rusak_di": None}
