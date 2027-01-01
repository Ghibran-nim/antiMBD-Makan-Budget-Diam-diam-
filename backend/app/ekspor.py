"""Laporan CSV yang langsung terbuka rapi di Excel berbahasa Indonesia (titik koma, UTF-8 dengan BOM)."""
import csv
import io
import json
from datetime import date

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .audit import catat
from .basisdata import LogAgen, Pengguna, Persetujuan, Temuan
from .keamanan import ambil_db, wajib_peran

rute = APIRouter(prefix="/api/ekspor")


def _sel(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "ya" if v else "tidak"
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    # Teks yang diawali tanda rumus akan dijalankan Excel, padahal isinya berasal dari pengguna.
    return "'" + v if isinstance(v, str) and v[:1] in "=+-@\t\r" and v else v


def _csv(nama: str, kepala: list[str], baris) -> Response:
    b = io.StringIO()
    w = csv.writer(b, delimiter=";", lineterminator="\r\n")
    w.writerow(kepala)
    w.writerows([_sel(v) for v in r] for r in baris)
    return Response(b.getvalue().encode("utf-8-sig"), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{nama}-{date.today().isoformat()}.csv"'})


@rute.get("/temuan")
def temuan(p: Pengguna = Depends(wajib_peran("pengawas")), db: Session = Depends(ambil_db)):
    putusan: dict[int, list[str]] = {}
    for x in db.scalars(select(Persetujuan).where(Persetujuan.diputuskan_oleh.is_not(None)).order_by(Persetujuan.id)):
        putusan.setdefault(x.temuan_id, []).append(f"{x.aksi.replace('_', ' ')} {x.status} oleh {x.diputuskan_oleh}")
    isi = [[t.transaksi.kode, t.transaksi.tanggal.isoformat(), t.transaksi.unit.nama, t.transaksi.kategori, t.transaksi.barang, t.transaksi.vendor,
            t.transaksi.total, (t.keluaran or "belum diselidiki").replace("_", " "), ", ".join(s["kode"].replace("_", " ") for s in t.sinyal),
            t.ringkasan, t.status.replace("_", " "), t.dana_ditahan, "; ".join(putusan.get(t.id, []))]
           for t in db.scalars(select(Temuan).order_by(Temuan.id))]
    catat(db, p.username, "data", f"Laporan temuan diekspor ({len(isi)} baris).")
    return _csv("temuan", ["Kode", "Tanggal", "Unit kerja", "Kategori", "Barang", "Vendor", "Total", "Hasil", "Sinyal", "Ringkasan", "Status",
                           "Dana ditahan", "Keputusan"], isi)


@rute.get("/audit")
def audit(p: Pengguna = Depends(wajib_peran("pengawas", "admin")), db: Session = Depends(ambil_db)):
    catat(db, p.username, "data", "Jejak audit diekspor.")
    return _csv("jejak-audit", ["Nomor", "Waktu (UTC)", "Pelaku", "Jenis", "Catatan", "Data", "Sidik sebelum", "Sidik"],
                ([x.id, x.waktu, x.aktor, x.jenis, x.pesan, json.dumps(x.data, ensure_ascii=False), x.hash_sebelum, x.hash]
                 for x in db.scalars(select(LogAgen).order_by(LogAgen.id))))
