import { useState } from 'react'
import { KELUARAN, Tanda, rp, tgl } from './umum.jsx'

const BULAN = new Intl.DateTimeFormat('id-ID', { month: 'long' })
const juta = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)} jt`.replace('.', ',') : rp(n))
const bulat = (n) => { const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= n) }

/**
 * Seluruh pengeluaran dari yang paling lama, satu batang per transaksi.
 * `isi`: { kode, barang, total, tanggal, keluaran?, sebab?, id? }. Hanya batang bertanda yang bisa dibuka.
 */
export default function Bentang({ isi, sorot }) {
  const [aktif, setAktif] = useState(null)
  if (!isi.length) return null
  const atas = bulat(Math.max(...isi.map((t) => t.total), 1) / 3) * 3
  const garis = [1, 2, 3].map((n) => (atas / 3) * n)
  const bulan = isi.reduce((l, t) => {
    const k = t.tanggal.slice(0, 7)
    if (l.at(-1)?.k === k) l.at(-1).n += 1
    else l.push({ k, n: 1, nama: BULAN.format(new Date(`${k}-01T00:00`)) })
    return l
  }, [])
  const tunjuk = aktif ?? isi.findIndex((t) => t.kode === sorot)
  const t = isi[tunjuk]
  return (
    <figure className="bentang" style={{ '--n': isi.length }} onPointerLeave={() => setAktif(null)}>
      <div className="bidang">
        {garis.map((g) => <span key={g} className="garis" style={{ bottom: `${(g / atas) * 100}%` }}>{juta(g)}</span>)}
        <div className="batang-batang">
          {isi.map((x, i) => {
            const sifat = {
              key: x.kode, className: `satu ${x.keluaran || (x.sebab ? 'belum' : '')} ${i === tunjuk ? 'tunjuk' : ''}`,
              onPointerEnter: () => setAktif(i), onFocus: () => setAktif(i), onBlur: () => setAktif(null),
            }
            const { key, ...lain } = sifat
            const batang = <i style={{ height: `${Math.max((x.total / atas) * 100, 1)}%` }} />
            return x.id
              ? <a key={key} {...lain} href={`#/temuan/${x.id}`} aria-label={`${x.barang}, ${rp(x.total)}, ${KELUARAN[x.keluaran] || 'belum diselidiki'}`}>{batang}</a>
              : <span key={key} {...lain}>{batang}</span>
          })}
        </div>
        {t && (
          <div className={`catatan ${tunjuk > isi.length / 2 ? 'kiri' : ''}`} style={{ '--i': tunjuk, '--t': Math.min(t.total / atas, 0.72) }} aria-hidden="true">
            <b>{rp(t.total)}</b><span>{t.barang}, {tgl(t.tanggal)}</span>
            {t.sebab && <span className="sebab"><Tanda k={t.keluaran} />{t.sebab}</span>}
          </div>
        )}
      </div>
      <div className="bulan" aria-hidden="true">{bulan.map((b) => <span key={b.k} style={{ flexGrow: b.n }}>{b.n > 3 ? b.nama : ''}</span>)}</div>
    </figure>
  )
}

export function Keterangan({ isi }) {
  const n = (k) => isi.filter((t) => t.keluaran === k).length
  return (
    <ul className="keterangan">
      {Object.entries(KELUARAN).map(([k, nama]) => <li key={k}><Tanda k={k} />{nama} <b>{n(k)}</b></li>)}
      <li><span className="tanda-biasa" aria-hidden="true" />Tidak ditandai <b>{isi.filter((t) => !t.sebab).length}</b></li>
    </ul>
  )
}
