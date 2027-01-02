import { useRef, useState } from 'react'
import { api } from './api.js'
import { Galat, LihatBerkas, bil, rp, tampilkanToast, tgl, useKirim, useMuat } from './umum.jsx'

const JENIS = { anggaran: 'Anggaran', harga_acuan: 'Harga acuan', penerima: 'Penerima', bukti: 'Bukti', transaksi: 'Transaksi' }
const PER_HAL = 10

function buatHalaman(hal, akhir) {
  if (akhir <= 7) return Array.from({ length: akhir }, (_, i) => i + 1)
  const daftar = [1]
  const mulai = Math.max(2, hal - 1)
  const selesai = Math.min(akhir - 1, hal + 1)
  if (mulai > 2) daftar.push('…')
  for (let i = mulai; i <= selesai; i++) daftar.push(i)
  if (selesai < akhir - 1) daftar.push('…')
  daftar.push(akhir)
  return daftar
}

async function deteksiJenisCsv(berkas) {
  const potongan = await berkas.slice(0, 4096).text()
  const kepala = (potongan.split(/\r?\n/, 1)[0] || '').toLowerCase()
  const kolom = kepala.split(/[,;\t]/).map((s) => s.replace(/^\ufeff/, '').replace(/\W+/g, '_').replace(/^_|_$/g, ''))
  if (kolom.includes('total_nota')) return 'bukti'
  if (kolom.includes('jumlah_terdaftar')) return 'penerima'
  if (kolom.includes('harga') && !kolom.includes('harga_satuan')) return 'harga_acuan'
  if (kolom.includes('nominal') && kolom.includes('kategori') && !kolom.includes('barang')) return 'anggaran'
  return 'transaksi'
}

export default function Data({ saya }) {
  const { data, galat, muat } = useMuat('/data')
  const bukti = useMuat('/bukti')
  const [versi, setVersi] = useState(0)
  const pilihBerkas = useRef(null)
  const muatCsv = useKirim()
  const pencatat = saya.peran === 'pencatat'
  const segarkan = async () => { await Promise.all([muat(), bukti.muat()]); setVersi((v) => v + 1) }

  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const perlu = (bukti.data || []).filter((b) => b.status_baca !== 'dikonfirmasi')

  const saatPilihBerkas = (e) => {
    const berkas = e.target.files?.[0]
    e.target.value = ''
    if (!berkas) return
    muatCsv.kirim(async () => {
      const jenis = await deteksiJenisCsv(berkas)
      const form = new FormData()
      form.append('berkas', berkas)
      const r = await api(`/unggah/${jenis}`, { form })
      tampilkanToast(`${r.baris} baris ${JENIS[jenis].toLowerCase()} dari ${berkas.name} berhasil dimuat.`)
      await segarkan()
    })
  }

  return (
    <>
      <div className="judul kepala-halaman">
        <div>
          <span className="kicker">Basis Data & Dokumen</span>
          <h1>Data Pengeluaran</h1>
          <p className="kecil">Kelola data anggaran, harga acuan, penerima, bukti nota, dan daftar transaksi pengeluaran.</p>
          <ul className="meta-halaman">
            <li>Total transaksi: <b>{bil(data.jumlah.transaksi)}</b></li>
            <li>Nota menunggu konfirmasi: <b>{bil(perlu.length)}</b></li>
            <li>Sumber: <b>{data.sumber || 'Belum ada berkas'}</b></li>
          </ul>
        </div>
        <div className="baris rapat aksi-kepala">
          <input ref={pilihBerkas} type="file" accept=".csv,text/csv" hidden onChange={saatPilihBerkas} />
          <button type="button" onClick={() => pilihBerkas.current?.click()} disabled={muatCsv.sibuk}>{muatCsv.sibuk ? 'Memuat…' : 'Muat data'}</button>
          {!pencatat && data.jumlah.transaksi > 0 && <a className="cta" href="#/pemeriksaan">Jalankan pemeriksaan →</a>}
        </div>
      </div>
      <Galat e={muatCsv.galat} />
      <dl className="metrik-portal" aria-label="Ringkasan jumlah data">
        {Object.entries(JENIS).map(([k, n]) => (
          <div key={k}><dt>{n}</dt><dd><b>{bil(data.jumlah[k])}</b><span>baris</span></dd></div>
        ))}
      </dl>
      {pencatat && <div className="dua perforasi"><Unggah kolom={data.kolom} selesai={segarkan} /><Nota selesai={segarkan} /></div>}
      {perlu.length > 0 && <section className="perforasi"><h2>Nota menunggu konfirmasi</h2>
        {pencatat ? <div className="kartu">{perlu.map((b) => <Konfirmasi key={b.id} b={b} selesai={segarkan} />)}</div> : <p>{perlu.length} nota menunggu konfirmasi pencatat dan belum dipakai dalam pemeriksaan.</p>}
      </section>}
      <Transaksi key={versi} />
    </>
  )
}

function Unggah({ kolom, selesai }) {
  const [jenis, setJenis] = useState('transaksi')
  const [pesan, setPesan] = useState('')
  const { sibuk, galat, kirim } = useKirim()
  const unggah = (e) => {
    e.preventDefault()
    const el = e.currentTarget
    setPesan('')
    kirim(async () => { const r = await api(`/unggah/${jenis}`, { form: new FormData(el) }); setPesan(`${r.baris} baris tersimpan.`); tampilkanToast(`${r.baris} baris ${JENIS[jenis].toLowerCase()} tersimpan.`); el.reset(); await selesai() })
  }
  return (
    <section className="panel-bagian"><h2>Unggah CSV</h2>
      <form onSubmit={unggah}>
        <label>Jenis data<select value={jenis} onChange={(e) => setJenis(e.target.value)}>{Object.entries(JENIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <p className="kecil">Kolom wajib: {kolom[jenis].wajib.join(', ')}.{kolom[jenis].opsional.length > 0 && ` Opsional: ${kolom[jenis].opsional.join(', ')}.`}{['anggaran', 'harga_acuan', 'penerima'].includes(jenis) && ' Unggahan baru menggantikan data lama.'}</p>
        <label>Berkas<input type="file" name="berkas" accept=".csv,text/csv" required /></label>
        <button className="utama" disabled={sibuk}>{sibuk ? 'Mengunggah…' : 'Unggah CSV'}</button>
        {pesan && <p className="berhasil" role="status">{pesan}</p>}
        <Galat e={galat} />
      </form>
    </section>
  )
}

function Nota({ selesai }) {
  const [pesan, setPesan] = useState('')
  const { sibuk, galat, kirim } = useKirim()
  const unggah = (e) => {
    e.preventDefault()
    const el = e.currentTarget
    setPesan('')
    kirim(async () => { const r = await api('/bukti/gambar', { form: new FormData(el) }); setPesan(r.pesan); tampilkanToast(`Nota ${r.kode} diunggah.`); el.reset(); await selesai() })
  }
  return (
    <section className="panel-bagian"><h2>Unggah gambar nota</h2>
      <form onSubmit={unggah}>
        <label>ID bukti<input name="kode" required maxLength={60} placeholder="NOTA-063" /></label>
        <p className="kecil">Samakan dengan kolom id_bukti pada transaksi.</p>
        <label>Gambar (PNG, JPG, atau WebP, maks. 6 MB)<input type="file" name="berkas" accept="image/png,image/jpeg,image/webp" required /></label>
        <button className="utama" disabled={sibuk}>{sibuk ? 'Membaca nota…' : 'Unggah nota'}</button>
        {pesan && <p className="berhasil" role="status">{pesan}</p>}
        <Galat e={galat} />
      </form>
    </section>
  )
}

function Konfirmasi({ b, selesai }) {
  const h = b.hasil_baca || {}
  const { sibuk, galat, kirim } = useKirim()
  const simpan = (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    kirim(async () => {
      await api(`/bukti/${b.id}/konfirmasi`, { badan: { ...f, tanggal: f.tanggal || null, total_nota: Number(f.total_nota), nominal_transfer: f.nominal_transfer ? Number(f.nominal_transfer) : null } })
      tampilkanToast(`Nota ${b.kode} berhasil dikonfirmasi.`)
      await selesai()
    })
  }
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(h.tanggal || '') ? h.tanggal : b.tanggal || ''
  return (
    <article className="lembar"><header className="lembar butuh_bukti"><h3>{b.kode}</h3>
      <p className="kecil">{b.hasil_baca ? 'Dibaca otomatis. Cocokkan dengan gambar sebelum menyimpan.' : 'Isi sesuai gambar nota.'}</p></header>
      <LihatBerkas jalur={`/bukti/${b.id}/berkas`} nama={b.nama_berkas} />
      <form onSubmit={simpan}>
        <label>Nomor nota<input name="nomor_nota" maxLength={80} defaultValue={h.nomor_nota || b.nomor_nota} /></label>
        <label>Vendor<input name="vendor" required maxLength={160} defaultValue={h.vendor || b.vendor} /></label>
        <label>Tanggal<input name="tanggal" type="date" defaultValue={tanggal} /></label>
        <label>Total nota (Rp)<input name="total_nota" type="number" min="0" step="any" required defaultValue={h.total_nota ?? b.total_nota ?? ''} /></label>
        <label>Nominal transfer (Rp), bila ada<input name="nominal_transfer" type="number" min="0" step="any" defaultValue={b.nominal_transfer ?? ''} /></label>
        <button className="utama" disabled={sibuk}>Konfirmasi nota</button>
        <Galat e={galat} />
      </form>
    </article>
  )
}

function Transaksi() {
  const [cari, setCari] = useState('')
  const [kata, setKata] = useState('')
  const [hal, setHal] = useState(1)
  const apiHal = Math.floor(((hal - 1) * PER_HAL) / 50) + 1
  const { data, galat, muat } = useMuat(`/transaksi?cari=${encodeURIComponent(kata)}&halaman=${apiHal}`)
  const akhir = data ? Math.max(1, Math.ceil(data.total / PER_HAL)) : 1
  const awal = ((hal - 1) * PER_HAL) % 50
  const baris = data ? data.baris.slice(awal, awal + PER_HAL) : []
  const dari = data && data.total > 0 ? (hal - 1) * PER_HAL + 1 : 0
  const sampai = data ? Math.min(data.total, (hal - 1) * PER_HAL + baris.length) : 0
  const halaman = buatHalaman(hal, akhir)

  return (
    <section className="perforasi">
      <div className="kepala-bagian">
        <h2>Daftar Transaksi</h2>
        {data && <span className="kecil hitung-data">{data.total > 0 ? `Menampilkan ${bil(dari)}–${bil(sampai)} dari ${bil(data.total)} transaksi` : '0 transaksi'}{kata ? ` untuk "${kata}"` : ''}</span>}
      </div>
      <form className="bilah-saring" role="search" onSubmit={(e) => { e.preventDefault(); setHal(1); setKata(cari) }}>
        <div className="baris saring-cari">
          <input aria-label="Cari barang, vendor, atau kode" placeholder="Cari barang, vendor, atau kode (mis. Nasi kotak)" value={cari} onChange={(e) => setCari(e.target.value)} />
          <button>Cari</button>
          {kata && <button type="button" onClick={() => { setCari(''); setKata(''); setHal(1) }}>Reset</button>}
        </div>
      </form>
      <Galat e={galat} ulang={muat} />
      {data && (data.total === 0 ? <p className="hampa">{kata ? 'Tidak ada transaksi yang cocok.' : 'Belum ada transaksi.'}</p> : (
        <>
          <div className="gulir" tabIndex={0} role="region" aria-label="Tabel transaksi"><table>
            <thead><tr><th>Kode</th><th>Tanggal</th><th>Unit kerja</th><th>Barang</th><th className="kanan">Jumlah</th><th className="kanan">Harga satuan</th><th className="kanan">Total</th><th>Vendor</th><th>Bukti</th></tr></thead>
            <tbody>{baris.map((t) => <tr key={t.id}><td>{t.kode}</td><td>{tgl(t.tanggal)}</td><td>{t.unit_kerja}</td><td>{t.barang}</td><td className="kanan">{bil(t.jumlah)} {t.satuan}</td><td className="kanan">{rp(t.harga_satuan)}</td><td className="kanan">{rp(t.total)}</td><td>{t.vendor}</td><td>{t.kode_bukti || 'Tidak ada'}</td></tr>)}</tbody>
          </table></div>
          {akhir > 1 && (
            <nav className="paginasi" aria-label="Navigasi halaman transaksi">
              <button type="button" disabled={hal === 1} aria-label="Halaman sebelumnya" onClick={() => setHal(hal - 1)}>&lt;</button>
              {halaman.map((n, i) => (
                n === '…'
                  ? <span key={`e-${i}`} className="paginasi-elipsis" aria-hidden="true">…</span>
                  : <button key={n} type="button" aria-current={n === hal ? 'page' : undefined} onClick={() => setHal(n)}>{n}</button>
              ))}
              <button type="button" disabled={hal === akhir} aria-label="Halaman berikutnya" onClick={() => setHal(hal + 1)}>&gt;</button>
            </nav>
          )}
        </>
      ))}
    </section>
  )
}
