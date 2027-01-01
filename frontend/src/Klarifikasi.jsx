import { useState } from 'react'
import { api } from './api.js'
import { Galat, LihatBerkas, bil, jam, rp, tgl, useKirim, useMuat } from './umum.jsx'

const ISIAN = [
  [['harga_tinggi'], 'harga_pembanding', 'Harga pembanding per satuan (Rp)', 'decimal'],
  [['jumlah_berlebih'], 'jumlah_penerima', 'Jumlah penerima sebenarnya', 'numeric'],
  [['selisih_transfer'], 'nominal_pengembalian', 'Nominal yang dikembalikan (Rp)', 'decimal'],
  [['nota_ganda', 'bukti_kurang'], 'nomor_nota', 'Nomor nota asli', 'text'],
]

export default function Klarifikasi() {
  const { data, galat, muat } = useMuat('/klarifikasi', 5000)
  if (galat && !data) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const buka = data.filter((k) => !k.dijawab && !k.ditutup)
  const lama = data.filter((k) => k.dijawab || k.ditutup)
  return (
    <>
      <h1>Klarifikasi</h1>
      {!buka.length && <div className="hampa"><p><b>Semua pertanyaan sudah dijawab.</b> Pertanyaan baru muncul di sini setelah pengawas menyetujuinya.</p></div>}
      <div className="antrean">{buka.map((k) => <Pertanyaan key={k.id} k={k} selesai={muat} />)}</div>
      {lama.length > 0 && <><h2>Sudah selesai</h2><ul className="selesai-daftar">{lama.map((k) => (
        <li key={k.id}><b>{k.transaksi.kode}, {k.transaksi.barang}</b><span>{k.pertanyaan}</span>{k.dijawab ? <span>Jawaban: {k.jawaban}</span> : <span>Kasus ditutup sebelum dijawab.</span>}
          {k.dijawab && <span className="kecil">Dijawab {jam(k.dijawab)}</span>}{k.nama_berkas && <LihatBerkas jalur={`/klarifikasi/${k.id}/berkas`} nama={k.nama_berkas} />}</li>
      ))}</ul></>}
    </>
  )
}

function Pertanyaan({ k, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const [berkas, setBerkas] = useState(null)
  const x = k.transaksi
  const jawab = (e) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (!berkas) form.delete('berkas')
    kirim(async () => { await api(`/klarifikasi/${k.id}/jawab`, { form }); await selesai(); window.dispatchEvent(new Event('tugas-berubah')) })
  }
  return (
    <article>
      <header>
        <h2>{k.pertanyaan}</h2>
        <dl className="rincian">
          {[['Barang', x.barang], ['Total', rp(x.total)], ['Jumlah', `${bil(x.jumlah)} ${x.satuan}, ${rp(x.harga_satuan)} per satuan`], ['Tanggal', tgl(x.tanggal)], ['Unit kerja', x.unit_kerja], ['Vendor', x.vendor], ['Kode', x.kode]].map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}
        </dl>
      </header>
      <form onSubmit={jawab}>
        <label>Jawaban<textarea name="jawaban" required minLength={3} maxLength={2000} rows={3} /></label>
        {ISIAN.filter(([s]) => s.some((a) => k.sinyal.includes(a))).map(([, n, l, m]) => <label key={n}>{l}<input name={n} inputMode={m} maxLength={80} /></label>)}
        <label>Lampiran (gambar atau PDF, maks. 6 MB)<input type="file" name="berkas" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setBerkas(e.target.files[0])} /></label>
        {!berkas && <p className="kecil">Angka tanpa lampiran tidak dihitung sebagai bukti.</p>}
        <button className="utama" disabled={sibuk}>{sibuk ? 'Mengirim…' : 'Kirim jawaban'}</button>
        <Galat e={galat} />
      </form>
    </article>
  )
}
