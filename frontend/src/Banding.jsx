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

/** Garis tegak menandai acuan di semua baris, sehingga kelebihannya terbaca tanpa menghitung. */
function Batang({ isi, fmt, tandai }) {
  const maks = Math.max(...isi.map(([, n]) => n))
  const [[, nilai], [, acuan]] = isi
  const beda = nilai - acuan
  const pst = (n) => `${(n / maks) * 100}%`
  return (
    <div className="banding">
      <dl style={{ '--acuan': pst(acuan) }}>
        {isi.map(([nama, n], i) => {
          const lebih = tandai && i === 0 && beda > 0
          return (
            <div key={nama} className={i === 0 ? 'diperiksa' : ''}>
              <dt>{nama}</dt>
              <dd><b>{fmt(n)}</b><span className="rel" aria-hidden="true"><i style={{ width: pst(lebih ? acuan : n) }} />{lebih && <i className="lebih" style={{ width: pst(beda) }} />}</span></dd>
            </div>
          )
        })}
      </dl>
      {tandai && beda !== 0 && <p className="selisih"><b>{fmt(Math.abs(beda))}</b> {beda > 0 ? 'di atas' : 'di bawah'} {isi[1][0].toLowerCase()}</p>}
    </div>
  )
}

/** Menyejajarkan nilai transaksi dan pembandingnya. `x` hanya diisi bila tes ini tentang transaksi tersebut. */
export default function Banding({ alat, hasil, x }) {
  const d = hasil.data || {}
  const tandai = hasil.nilai !== 'wajar'
  const sama = (a, b) => (a === b ? 'sama' : undefined)
  if (alat === 'cari_nota_serupa' && x && d.ditemukan?.length) {
    return (
      <div className="gulir"><table className="pasangan">
        <thead><tr><td /><th scope="col">{x.kode}</th>{d.ditemukan.slice(0, 3).map((t) => <th scope="col" key={t.kode}>{t.kode}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Tanggal</th><td>{tgl(x.tanggal)}</td>{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode} className={sama(t.tanggal, x.tanggal)}>{tgl(t.tanggal)}</td>)}</tr>
          <tr><th scope="row">Total</th><td>{rp(x.total)}</td>{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode} className={sama(t.total, x.total)}>{rp(t.total)}</td>)}</tr>
          <tr><th scope="row">Kesamaan</th><td />{d.ditemukan.slice(0, 3).map((t) => <td key={t.kode} className="sama">{t.alasan}</td>)}</tr>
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
