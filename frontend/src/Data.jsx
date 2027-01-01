import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Dialog, Galat, KELUARAN, LihatBerkas, Tanda, bil, rp, simpanBerkas, tgl, useKirim, useMuat } from './umum.jsx'

const JENIS = { anggaran: 'Anggaran', harga_acuan: 'Harga acuan', penerima: 'Penerima', bukti: 'Bukti', transaksi: 'Transaksi' }

export default function Data({ saya }) {
  const { data, galat, muat } = useMuat('/data')
  const bukti = useMuat('/bukti')
  const [versi, setVersi] = useState(0)
  const [dialog, setDialog] = useState(null)
  const pencatat = saya.peran === 'pencatat'
  const segarkan = async () => { await Promise.all([muat(), bukti.muat()]); setVersi((v) => v + 1) }
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const perlu = (bukti.data || []).filter((b) => b.status_baca !== 'dikonfirmasi')
  return (
    <>
      <div className="judul">
        <div><h1>Data</h1><p className="jumlah">{Object.entries(JENIS).reverse().map(([k, n]) => `${bil(data.jumlah[k])} ${n.toLowerCase()}`).join(', ')}</p></div>
        {pencatat && <div className="baris"><button onClick={() => setDialog('nota')}>Unggah nota</button><button className="utama" onClick={() => setDialog('csv')}>Unggah CSV</button></div>}
      </div>
      {dialog && <Dialog judul={dialog === 'csv' ? 'Unggah CSV' : 'Unggah gambar nota'} tutup={() => setDialog(null)}>{dialog === 'csv' ? <Unggah kolom={data.kolom} selesai={segarkan} /> : <Nota selesai={segarkan} />}</Dialog>}
      {perlu.length > 0 && <section><h2>Nota menunggu konfirmasi</h2>
        {pencatat ? <div className="antrean">{perlu.map((b) => <Konfirmasi key={b.id} b={b} selesai={segarkan} />)}</div> : <p>{perlu.length} nota menunggu konfirmasi pencatat dan belum dipakai dalam pemeriksaan.</p>}
      </section>}
      <Transaksi versi={versi} pengawas={!pencatat} berubah={segarkan} />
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
    kirim(async () => { const r = await api(`/unggah/${jenis}`, { form: new FormData(el) }); setPesan(`${r.baris} baris tersimpan.`); el.reset(); await selesai() })
  }
  return (
    <form onSubmit={unggah}>
        <label>Jenis data<select value={jenis} onChange={(e) => setJenis(e.target.value)}>{Object.entries(JENIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <p className="kecil">Kolom wajib: {kolom[jenis].wajib.join(', ')}.{kolom[jenis].opsional.length > 0 && ` Opsional: ${kolom[jenis].opsional.join(', ')}.`}{['anggaran', 'harga_acuan', 'penerima'].includes(jenis) && ' Unggahan baru menggantikan data lama.'}</p>
        <button type="button" className="tautan" onClick={() => simpanBerkas(new Blob([`\ufeff${[...kolom[jenis].wajib, ...kolom[jenis].opsional].join(';')}\r\n`], { type: 'text/csv' }), `templat-${jenis}.csv`)}>Unduh templat {JENIS[jenis].toLowerCase()}</button>
        <label>Berkas<input type="file" name="berkas" accept=".csv,text/csv" required /></label>
        <button className="utama" disabled={sibuk}>{sibuk ? 'Mengunggah…' : 'Unggah CSV'}</button>
        {pesan && <p className="berhasil" role="status">{pesan}</p>}
        <Galat e={galat} />
      </form>
  )
}

function Nota({ selesai }) {
  const [pesan, setPesan] = useState('')
  const { sibuk, galat, kirim } = useKirim()
  const unggah = (e) => {
    e.preventDefault()
    const el = e.currentTarget
    setPesan('')
    kirim(async () => { const r = await api('/bukti/gambar', { form: new FormData(el) }); setPesan(r.pesan); el.reset(); await selesai() })
  }
  return (
    <form onSubmit={unggah}>
        <label>ID bukti<input name="kode" required maxLength={60} placeholder="NOTA-063" /></label>
        <p className="kecil">Samakan dengan kolom id_bukti pada transaksi.</p>
        <label>Gambar (PNG, JPG, atau WebP, maks. 6 MB)<input type="file" name="berkas" accept="image/png,image/jpeg,image/webp" required /></label>
        <button className="utama" disabled={sibuk}>{sibuk ? 'Membaca nota…' : 'Unggah nota'}</button>
        {pesan && <p className="berhasil" role="status">{pesan}</p>}
        <Galat e={galat} />
      </form>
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
      await selesai()
    })
  }
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(h.tanggal || '') ? h.tanggal : b.tanggal || ''
  return (
    <article><header><h3>{b.kode}</h3>
      <p>{b.hasil_baca ? 'Dibaca otomatis. Cocokkan dengan gambar sebelum menyimpan.' : 'Isi sesuai gambar nota.'}</p>
      <LihatBerkas jalur={`/bukti/${b.id}/berkas`} nama={b.nama_berkas} /></header>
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

function Transaksi({ versi, pengawas, berubah }) {
  const [batal, setBatal] = useState(null)
  const [cari, setCari] = useState('')
  const [kata, setKata] = useState('')
  const [hal, setHal] = useState(1)
  const { data, galat, muat } = useMuat(`/transaksi?cari=${encodeURIComponent(kata)}&halaman=${hal}`, 0, true)
  const { data: temuan } = useMuat(pengawas ? '/temuan' : null)
  useEffect(() => { if (versi) muat() }, [versi])
  useEffect(() => {
    const i = setTimeout(() => { if (cari !== kata) { setHal(1); setKata(cari) } }, 250)
    return () => clearTimeout(i)
  }, [cari])
  const per = Object.fromEntries((temuan || []).map((t) => [t.transaksi_id, t]))
  const akhir = data ? Math.max(1, Math.ceil(data.total / 50)) : 1
  return (
    <section>
      <div className="saring">
        <input type="search" aria-label="Cari barang, vendor, atau kode transaksi" placeholder="Cari barang, vendor, atau kode" value={cari} onChange={(e) => setCari(e.target.value)} />
        {data && <span className="kecil" role="status">{bil(data.total)} transaksi</span>}
      </div>
      <Galat e={galat} ulang={muat} />
      {data && (data.total === 0 ? <div className="hampa"><p>{kata ? `Tidak ada transaksi yang cocok dengan “${kata}”.` : 'Belum ada transaksi.'}</p></div> : (
        <>
          <div className="gulir" tabIndex={0} role="region" aria-label="Tabel transaksi"><table>
            <thead><tr><th>Tanggal</th><th>Barang</th><th className="kanan">Total</th>{pengawas && <th>Temuan</th>}<th>Unit kerja</th><th>Vendor</th><th className="kanan">Jumlah</th><th className="kanan">Harga satuan</th><th>Kode</th><th>Bukti</th>{!pengawas && <th><span className="sembunyi">Tindakan</span></th>}</tr></thead>
            <tbody>{data.baris.map((t) => (
              <tr key={t.id}><td className="redup">{tgl(t.tanggal)}</td><td><b>{t.barang}</b></td><td className="kanan">{rp(t.total)}</td>
                {pengawas && <td>{per[t.id] && <a className="hasil" href={`#/temuan/${per[t.id].id}`}><Tanda k={per[t.id].keluaran} />{KELUARAN[per[t.id].keluaran] || 'Belum diselidiki'}</a>}</td>}
                <td>{t.unit_kerja}</td><td>{t.vendor}</td><td className="kanan">{bil(t.jumlah)} {t.satuan}</td><td className="kanan">{rp(t.harga_satuan)}</td><td className="redup">{t.kode}</td><td className="redup">{t.kode_bukti || 'Tidak ada'}</td>{!pengawas && <td><button className="tautan" onClick={() => setBatal(t)} aria-label={`Batalkan ${t.kode}`}>Batalkan</button></td>}</tr>
            ))}</tbody>
          </table></div>
          {akhir > 1 && <div className="baris halaman"><button disabled={hal === 1} onClick={() => setHal(hal - 1)}>Sebelumnya</button><span>Halaman {hal} dari {akhir}</span><button disabled={hal === akhir} onClick={() => setHal(hal + 1)}>Berikutnya</button></div>}
        </>
      ))}
      {batal && <Dialog judul={`Batalkan ${batal.kode}`} tutup={() => setBatal(null)}><Batalkan t={batal} selesai={async () => { setBatal(null); await berubah() }} /></Dialog>}
    </section>
  )
}

function Batalkan({ t, selesai }) {
  const { sibuk, galat, kirim } = useKirim()
  const simpan = (e) => {
    e.preventDefault()
    const badan = Object.fromEntries(new FormData(e.currentTarget))
    kirim(async () => { await api(`/transaksi/${t.id}/batalkan`, { badan }); await selesai() })
  }
  return (
    <form onSubmit={simpan}>
      <p><b>{t.barang}</b>, {rp(t.total)}, {tgl(t.tanggal)}. Transaksi ini tidak lagi diperiksa. Isinya tetap tercatat di jejak audit.</p>
      <label>Alasan<input name="alasan" required minLength={5} maxLength={300} placeholder="Salah ketik jumlah" /></label>
      <button className="utama" disabled={sibuk}>Batalkan transaksi</button>
      <Galat e={galat} />
    </form>
  )
}
