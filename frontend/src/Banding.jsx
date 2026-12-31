import { bil, rp, tgl } from './umum.jsx'

/** Baris pertama adalah nilai yang diperiksa, baris kedua acuannya. */
function baris(alat, d, x) {
  const satuan = (n) => `${bil(n)}${x ? ` ${x.satuan}` : ''}`
  switch (alat) {
    case 'kueri_harga_acuan':
      return { fmt: rp, sumber: d.sumber, isi: [['Harga transaksi', d.harga], ['Harga acuan', d.acuan], ['Penawaran pada jawaban', d.harga_pembanding_jawaban],
        [`Median ${d.jumlah_pembanding} pembelian vendor lain`, d.jumlah_pembanding >= 2 ? d.median_vendor_lain : null]] }
    case 'kueri_kebutuhan_penerima':
      return d.terdaftar && d.penerima > d.terdaftar
        ? { fmt: (n) => `${bil(n)} orang`, isi: [['Penerima tercatat', d.penerima], ['Penerima terdaftar', d.terdaftar]] }
        : { fmt: satuan, isi: [['Jumlah dibeli', d.jumlah], ['Kebutuhan menurut acuan', d.kebutuhan]] }
    case 'hitung_biaya_per_penerima':
      return { fmt: (n) => `${bil(n)}×`, isi: [['Harga dan jumlah digabung', d.rasio_gabungan], ['Acuan', d.rasio_gabungan && 1], ['Harga saja', d.rasio_harga], ['Jumlah saja', d.rasio_jumlah]] }
    case 'cocokkan_transfer':
      return { fmt: rp, isi: [['Uang ditransfer', d.transfer], ['Total transaksi', d.total_transaksi], ['Sudah dikembalikan', (d.pengembalian_tercatat || 0) + (d.pengembalian_jawaban || 0) || null]] }
    case 'cek_anggaran':
      return { fmt: rp, isi: [['Belanja sampai transaksi ini', d.terpakai], ['Pagu anggaran', d.pagu]] }
    case 'cek_kelengkapan_bukti': {
      const benar = x && x.jumlah * x.harga_satuan
      return x && Math.abs(benar - x.total) > 1 ? { fmt: rp, isi: [['Total tercatat', x.total], ['Jumlah × harga satuan', benar]] } : null
    }
    default:
      return null
  }
}

function Batang({ isi, fmt, tandai }) {
  const maks = Math.max(...isi.map(([, n]) => n))
  const [, nilai] = isi[0]
  const [, acuan] = isi[1]
  const beda = nilai - acuan
  return (
    <dl className="batang">
      {isi.map(([nama, n], i) => {
        const lebih = tandai && i === 0 && beda > 0
        return (
          <div key={nama} className={i === 0 ? 'diperiksa' : ''}>
            <dt>{nama}</dt>
            <dd>
              <b>{fmt(n)}</b>
              <span className="rel" aria-hidden="true"><i style={{ width: `${((lebih ? acuan : n) / maks) * 100}%` }} />{lebih && <i className="lebih" style={{ width: `${(beda / maks) * 100}%` }} />}</span>
              {tandai && i === 0 && beda !== 0 && <em>{fmt(Math.abs(beda))} {beda > 0 ? 'di atas' : 'di bawah'} {isi[1][0].toLowerCase()}</em>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

const inang = (u) => { try { return new URL(u).hostname } catch { return u } }

/** Price Range Bullet Bar untuk hasil pencarian harga internet dibanding harga transaksi nota. */
function PasarInternet({ d, x }) {
  const berhasil = d.status === 'berhasil'
  const sumber = (d.sumber_url || []).map((u, i) => [u, d.sumber_judul?.[i]]).filter(([u]) => /^https?:\/\//i.test(u))
  const hargaNota = x?.harga_satuan ?? null
  const bawah = d.rentang_harga_bawah
  const atas = d.rentang_harga_atas
  const median = d.estimasi_median
  const acuan = d.acuan_lokal

  if (!berhasil) {
    return (
      <div className="pasar fallback_lokal">
        {hargaNota != null && acuan != null ? (
          <Batang isi={[['Harga transaksi nota', hargaNota], ['Harga acuan lokal', acuan]]} fmt={rp} tandai={hargaNota > acuan} />
        ) : (
          <p><b>{median != null ? `Harga acuan lokal ${rp(median)}` : 'Tidak ada harga pembanding lokal'}</b></p>
        )}
        {d.alasan_fallback && <p className="kecil">Cadangan data lokal dipakai: {d.alasan_fallback}.</p>}
      </div>
    )
  }

  const titik = [bawah, atas, median, hargaNota, acuan].filter((n) => n != null && n > 0)
  const maks = Math.max(...titik) * 1.12 || 1
  const pos = (n) => `${Math.min(100, Math.max(0, (n / maks) * 100)).toFixed(2)}%`
  const lebarZona = `${Math.max(2, ((atas - bawah) / maks) * 100).toFixed(2)}%`

  let statusNota = 'dalam'
  let labelSelisih = ''
  if (hargaNota != null && median) {
    const pctMed = ((hargaNota - median) / median) * 100
    const tanda = pctMed >= 0 ? '+' : ''
    if (hargaNota > atas * 1.15) {
      statusNota = 'tinggi'
      labelSelisih = `${tanda}${bil(Math.round(pctMed * 10) / 10)}% dari median (${rp(hargaNota - atas)} di atas batas atas pasar)`
    } else if (hargaNota > atas) {
      statusNota = 'waspada'
      labelSelisih = `${tanda}${bil(Math.round(pctMed * 10) / 10)}% dari median (sedikit di atas batas atas pasar)`
    } else {
      statusNota = 'dalam'
      labelSelisih = `${tanda}${bil(Math.round(pctMed * 10) / 10)}% dari median (dalam rentang pasar internet)`
    }
  }

  return (
    <div className="pasar berhasil">
      <div className="peluru-kepala">
        {hargaNota != null && (
          <span className={`peluru-nota ${statusNota}`}>
            Harga nota: <b>{rp(hargaNota)}</b>
            {labelSelisih && <em> · {labelSelisih}</em>}
          </span>
        )}
      </div>

      <div className="peluru" role="img" aria-label={`Rentang harga internet ${rp(bawah)} sampai ${rp(atas)}, median ${rp(median)}${hargaNota != null ? `, harga transaksi ${rp(hargaNota)}` : ''}`}>
        <div className="peluru-jalur">
          <div className="peluru-zona" style={{ left: pos(bawah), width: lebarZona }} title={`Rentang wajar pasar: ${rp(bawah)} – ${rp(atas)}`} />
          {acuan != null && (
            <span className="peluru-acuan" style={{ left: pos(acuan) }} title={`Harga acuan lokal: ${rp(acuan)}`} />
          )}
          <span className="peluru-median" style={{ left: pos(median) }} title={`Median pasar internet: ${rp(median)}`} />
          {hargaNota != null && (
            <span className={`peluru-penanda ${statusNota}`} style={{ left: pos(hargaNota) }} title={`Harga transaksi nota: ${rp(hargaNota)}`} />
          )}
        </div>
        <div className="peluru-skala">
          <span>Rp0</span>
          <span>Rentang pasar: <b>{rp(bawah)} – {rp(atas)}</b> (median <b>{rp(median)}</b>)</span>
          {acuan != null && <span>Acuan lokal: {rp(acuan)}</span>}
        </div>
      </div>

      <div className="peluru-legenda" aria-hidden="true">
        <span><i className="l-zona" /> Rentang pasar</span>
        <span><i className="l-median" /> Median ({rp(median)})</span>
        {hargaNota != null && <span><i className={`l-nota ${statusNota}`} /> Harga nota ({rp(hargaNota)})</span>}
        {acuan != null && <span><i className="l-acuan" /> Acuan lokal ({rp(acuan)})</span>}
      </div>

      {sumber.length > 0 && (
        <ul className="sumber" aria-label="Sumber di internet">
          {sumber.map(([u, judul]) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer">{judul || inang(u)}</a></li>)}
        </ul>
      )}
    </div>
  )
}

/** Menyejajarkan nilai transaksi dan pembandingnya. `x` hanya diisi bila tes ini tentang transaksi tersebut. */
export default function Banding({ alat, hasil, x }) {
  const d = hasil.data || {}
  const tandai = hasil.nilai !== 'wajar'
  if (alat === 'cari_harga_pasar_internet') return <PasarInternet d={d} x={x} />
  if (alat === 'cari_nota_serupa' && x && d.ditemukan?.length) {
    return (
      <div className="gulir"><table className="pasangan">
        <thead><tr><td /><th scope="col">{x.kode}</th>{d.ditemukan.slice(0, 3).map((t) => <th scope="col" key={t.kode}>{t.kode}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Tanggal</th><td>{tgl(x.tanggal)}</td>{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode}>{tgl(t.tanggal)}</td>)}</tr>
          <tr><th scope="row">Total</th><td>{rp(x.total)}</td>{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode}>{rp(t.total)}</td>)}</tr>
          <tr><th scope="row">Kesamaan</th><td>Diperiksa</td>{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode}>{t.alasan}</td>)}</tr>
        </tbody>
      </table></div>
    )
  }
  if (alat === 'kueri_transaksi_vendor' && tandai && d.transaksi?.length > 1) {
    return (
      <div className="gulir"><table className="pasangan">
        <thead><tr><th scope="col">Kode</th><th scope="col">Tanggal</th><th scope="col">Barang</th><th scope="col" className="kanan">Total</th></tr></thead>
        <tbody>{d.transaksi.map((t) => <tr key={t.kode}><td>{t.kode}</td><td>{tgl(t.tanggal)}</td><td>{t.barang}</td><td className="kanan">{rp(t.total)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={3}>Bila digabung</th><td className="kanan"><b>{rp(d.transaksi.reduce((n, t) => n + t.total, 0))}</b></td></tr></tfoot>
      </table></div>
    )
  }
  const b = baris(alat, d, x)
  const isi = b?.isi.filter(([, n]) => n != null) || []
  if (isi.length < 2 || isi[0][0] !== b.isi[0][0]) return null
  return <><Batang isi={isi} fmt={b.fmt} tandai={tandai} />{b.sumber && <p className="kecil">Sumber acuan: {b.sumber}</p>}</>
}
