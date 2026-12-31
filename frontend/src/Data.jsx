import { useState } from 'react'
import { api } from './api.js'
import { Galat, LihatBerkas, bil, rp, tampilkanToast, tgl, useKirim, useMuat } from './umum.jsx'

const JENIS = { anggaran: 'Anggaran', harga_acuan: 'Harga acuan', penerima: 'Penerima', bukti: 'Bukti', transaksi: 'Transaksi' }

export default function Data({ info, saya }) {
  const { data, galat, muat } = useMuat('/data')
  const bukti = useMuat('/bukti')
  const [versi, setVersi] = useState(0)
  const demo = useKirim()
  const pencatat = saya.peran === 'pencatat'
  const segarkan = async () => { await Promise.all([muat(), bukti.muat()]); setVersi((v) => v + 1) }
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const perlu = (bukti.data || []).filter((b) => b.status_baca !== 'dikonfirmasi')
  const muatDemo = () => (!data.jumlah.transaksi || window.confirm('Semua transaksi, temuan, dan klarifikasi saat ini akan diganti dengan data demo. Lanjutkan?'))
    && demo.kirim(async () => {
      await api('/demo/muat', { metode: 'POST' })
      tampilkanToast('Data demo berhasil dimuat.')
      await segarkan()
    })
  return (
    <>
      <div className="judul">
        <h1>Data</h1>
        <div className="baris rapat">
          {info?.mode_demo && <button onClick={muatDemo} disabled={demo.sibuk}>{demo.sibuk ? 'Memuat…' : 'Muat data demo'}</button>}
          {!pencatat && data.jumlah.transaksi > 0 && <a className="cta" href="#/pemeriksaan">Jalankan Pemeriksaan →</a>}
        </div>
      </div>
      <Galat e={demo.galat} />
      <ul className="jumlah">{Object.entries(JENIS).map(([k, n]) => <li key={k}><b>{bil(data.jumlah[k])}</b> {n.toLowerCase()}</li>)}</ul>
      {pencatat && <div className="dua"><Unggah kolom={data.kolom} selesai={segarkan} /><Nota selesai={segarkan} /></div>}
      {perlu.length > 0 && <section><h2>Nota menunggu konfirmasi</h2>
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
    <section><h2>Unggah CSV</h2>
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
    <section><h2>Unggah gambar nota</h2>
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
  const { data, galat, muat } = useMuat(`/transaksi?cari=${encodeURIComponent(kata)}&halaman=${hal}`)
  const akhir = data ? Math.max(1, Math.ceil(data.total / 50)) : 1
  return (
    <section><h2>Transaksi</h2>
      <form className="baris" role="search" onSubmit={(e) => { e.preventDefault(); setHal(1); setKata(cari) }}>
        <input aria-label="Cari barang, vendor, atau kode" placeholder="Contoh: Nasi kotak" value={cari} onChange={(e) => setCari(e.target.value)} /><button>Cari transaksi</button>
      </form>
      <Galat e={galat} ulang={muat} />
      {data && (data.total === 0 ? <p className="hampa">{kata ? 'Tidak ada transaksi yang cocok.' : 'Belum ada transaksi.'}</p> : (
        <>
          <div className="gulir" tabIndex={0} role="region" aria-label="Tabel transaksi"><table>
            <thead><tr><th>Kode</th><th>Tanggal</th><th>Unit kerja</th><th>Barang</th><th className="kanan">Jumlah</th><th className="kanan">Harga satuan</th><th className="kanan">Total</th><th>Vendor</th><th>Bukti</th></tr></thead>
            <tbody>{data.baris.map((t) => <tr key={t.id}><td>{t.kode}</td><td>{tgl(t.tanggal)}</td><td>{t.unit_kerja}</td><td>{t.barang}</td><td className="kanan">{bil(t.jumlah)} {t.satuan}</td><td className="kanan">{rp(t.harga_satuan)}</td><td className="kanan">{rp(t.total)}</td><td>{t.vendor}</td><td>{t.kode_bukti || 'Tidak ada'}</td></tr>)}</tbody>
          </table></div>
          {akhir > 1 && <div className="baris rapat"><button disabled={hal === 1} onClick={() => setHal(hal - 1)}>Sebelumnya</button><span>Halaman {hal} dari {akhir}</span><button disabled={hal === akhir} onClick={() => setHal(hal + 1)}>Berikutnya</button></div>}
        </>
      ))}
    </section>
  )
}
