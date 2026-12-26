import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Galat, bil, jam, useKirim, useMuat } from './umum.jsx'
import { NAMA_LOG } from './Pemeriksaan.jsx'

export function Audit() {
  const [jenis, setJenis] = useState('')
  const [baris, setBaris] = useState([])
  const [habis, setHabis] = useState(false)
  const [rantai, setRantai] = useState(null)
  const m = useKirim()
  const c = useKirim()
  const muat = (dari = []) => m.kirim(async () => {
    const b = await api(`/audit?jenis=${jenis}${dari.length ? `&sebelum=${dari.at(-1).id}` : ''}`)
    setBaris([...dari, ...b])
    setHabis(b.length < 100)
  })
  useEffect(() => { muat() }, [jenis])
  return (
    <>
      <h1>Jejak audit</h1>
      <p>Setiap baris menyimpan sidik baris sebelumnya, sehingga perubahan pada catatan lama dapat diketahui.</p>
      <div className="baris rapat">
        <button disabled={c.sibuk} onClick={() => c.kirim(async () => setRantai(await api('/audit/periksa')))}>Periksa keutuhan</button>
        {rantai && <span role="status" className={rantai.utuh ? 'berhasil' : 'galat'}>{rantai.utuh ? `Utuh, ${bil(rantai.jumlah)} catatan cocok.` : `Tidak cocok mulai catatan nomor ${rantai.rusak_di}.`}</span>}
        <label className="sebaris">Jenis<select value={jenis} onChange={(e) => setJenis(e.target.value)}><option value="">Semua</option>{Object.entries(NAMA_LOG).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      </div>
      <Galat e={m.galat || c.galat} />
      <ol className="log penuh">{baris.map((l) => (
        <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><div><p>{l.pesan}</p><span className="kecil">{l.aktor}, {jam(l.waktu)}, sidik {l.hash.slice(0, 10)}</span>
          {Object.keys(l.data).length > 0 && <details><summary>Rincian</summary><pre>{JSON.stringify(l.data, null, 2)}</pre></details>}</div></li>
      ))}</ol>
      {!baris.length && !m.sibuk && !m.galat && <p className="hampa">Belum ada catatan.</p>}
      {!habis && baris.length > 0 && <button disabled={m.sibuk} onClick={() => muat(baris)}>Muat yang lebih lama</button>}
    </>
  )
}

const pct = (n) => `${bil(Math.round(n * 1000) / 10)}%`
const JENIS = { harga: 'Harga tinggi', jumlah: 'Jumlah berlebih', nota_ganda: 'Nota ganda', selisih: 'Selisih transfer', pecah: 'Transaksi terpecah', halus: 'Gabungan halus' }

export function Evaluasi() {
  const { data, galat, muat } = useMuat('/evaluasi')
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const { uji, jumlah } = data.deteksi.evaluasi
  const a = data.agen.evaluasi
  const v = [['Aturan saja', uji.aturan], ['Aturan dan model', uji.gabungan]]
  return (
    <>
      <h1>Evaluasi</h1>
      <p>Hasil pada {jumlah.uji.total} transaksi uji sintetis, {jumlah.uji.anomali} di antaranya anomali. Angka ini belum mewakili data organisasi sungguhan.</p>
      <div className="gulir"><table>
        <thead><tr><th>Versi</th><th className="kanan">Precision</th><th className="kanan">Recall</th><th className="kanan">Salah tuduh</th><th className="kanan">Terlewat</th></tr></thead>
        <tbody>{v.map(([n, x]) => <tr key={n}><td>{n}</td><td className="kanan">{pct(x.precision)}</td><td className="kanan">{pct(x.recall)}</td><td className="kanan">{pct(x.salah_tuduh)}</td><td className="kanan">{x.fn}</td></tr>)}</tbody>
      </table></div>
      <p className="kecil">Precision: bagian yang ditandai dan memang anomali. Recall: bagian anomali yang tertangkap. Salah tuduh: bagian transaksi normal yang ikut ditandai.</p>
      <h2>Tertangkap per jenis</h2>
      <div className="gulir"><table>
        <thead><tr><th>Jenis</th>{v.map(([n]) => <th key={n} className="kanan">{n}</th>)}</tr></thead>
        <tbody>{Object.entries(JENIS).map(([k, n]) => <tr key={k}><td>{n}</td>{v.map(([m, x]) => <td key={m} className="kanan">{x.per_jenis[k].replace('/', ' dari ')}</td>)}</tr>)}</tbody>
      </table></div>
      <h2>Model agen</h2>
      <p>Diuji pada {bil(a.kasus.uji)} kasus sintetis yang tidak dipakai saat melatih. Model memilih tes berikutnya berdasarkan hasil tes sebelumnya.</p>
      <div className="gulir"><table>
        <thead><tr><th>Pemilih tes</th><th className="kanan">Masalah terungkap</th><th className="kanan">Tes per kasus</th><th className="kanan">Tes yang berguna</th></tr></thead>
        <tbody>{[['Aturan tetap', a.pemilih.aturan], ['Model terlatih', a.pemilih.model], ['Semua tes dijalankan', a.pemilih.semua]].map(([n, x]) => <tr key={n}><td>{n}</td><td className="kanan">{pct(x.terungkap)}</td><td className="kanan">{bil(x.tes_per_kasus)}</td><td className="kanan">{pct(x.tes_berguna)}</td></tr>)}</tbody>
      </table></div>
      <p className="kecil">Tes yang berguna: bagian tes yang menemukan sesuatu. Model juga mengurutkan kasus, tetapi tidak membuang kasus dan tidak menentukan kesimpulan.</p>
    </>
  )
}
