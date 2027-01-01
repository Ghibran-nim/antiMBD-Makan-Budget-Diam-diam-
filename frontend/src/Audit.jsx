import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Ekspor, Galat, NAMA_LOG, bil, useKirim, useMuat } from './umum.jsx'

const hari = (s) => new Date(`${s}Z`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const pukul = (s) => new Date(`${s}Z`).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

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
  const perHari = baris.reduce((h, l) => { const k = hari(l.waktu); if (h.at(-1)?.[0] === k) h.at(-1)[1].push(l); else h.push([k, [l]]); return h }, [])
  return (
    <>
      <div className="judul">
        <div><h1>Jejak audit</h1><p>Setiap catatan menyimpan sidik catatan sebelumnya, sehingga perubahan pada catatan lama dapat diketahui.</p></div>
        <div className="baris"><Ekspor jalur="/ekspor/audit" nama="jejak-audit">Ekspor CSV</Ekspor><button disabled={c.sibuk} onClick={() => c.kirim(async () => setRantai(await api('/audit/periksa')))}>Periksa keutuhan</button></div>
      </div>
      <div className="saring">
        <label className="sebaris">Jenis<select value={jenis} onChange={(e) => setJenis(e.target.value)}><option value="">Semua</option>{Object.entries(NAMA_LOG).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        {rantai && <span role="status" className={rantai.utuh ? 'berhasil' : 'rusak'}>{rantai.utuh ? `Utuh. ${bil(rantai.jumlah)} catatan cocok.` : `Tidak cocok mulai catatan nomor ${rantai.rusak_di}.`}</span>}
      </div>
      <Galat e={m.galat || c.galat} />
      {perHari.map(([h, l]) => (
        <section key={h} className="hari"><h2>{h}</h2>
          <ol>{l.map((l) => (
            <li key={l.id}><time>{pukul(l.waktu)}</time><span className="redup">{l.aktor}</span><div><p>{l.pesan}</p>
              {Object.keys(l.data).length > 0 && <details><summary>Rincian</summary><pre>{JSON.stringify(l.data, null, 2)}</pre></details>}</div><code title={`Sidik lengkap: ${l.hash}`}>{l.hash.slice(0, 8)}</code></li>
          ))}</ol>
        </section>
      ))}
      {!baris.length && !m.sibuk && !m.galat && <div className="hampa"><p>Belum ada catatan.</p></div>}
      {!habis && baris.length > 0 && <button disabled={m.sibuk} onClick={() => muat(baris)}>Muat yang lebih lama</button>}
    </>
  )
}

const Bagian = ({ s }) => {
  const [a, b] = s.split('/').map(Number)
  return <span className="bagian"><span>{a} dari {b}</span><span className="rel" aria-hidden="true"><i style={{ width: `${(a / b) * 100}%` }} /></span></span>
}
const pct = (n) => `${bil(Math.round(n * 1000) / 10)}%`
const JENIS = { harga: 'Harga tinggi', jumlah: 'Jumlah berlebih', nota_ganda: 'Nota ganda', selisih: 'Selisih transfer', pecah: 'Transaksi terpecah', halus: 'Gabungan halus' }

export function Evaluasi() {
  const { data, galat, muat } = useMuat('/evaluasi')
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const { uji, jumlah } = data.deteksi.evaluasi
  const v = [['Aturan saja', uji.aturan], ['Aturan dan model', uji.gabungan]]
  return (
    <>
      <h1>Evaluasi</h1>
      <p className="temuan-utama">Aturan dan model bersama menangkap {jumlah.uji.anomali - uji.gabungan.fn} dari {jumlah.uji.anomali} anomali. Aturan saja menangkap {jumlah.uji.anomali - uji.aturan.fn}.</p>
      <p>Diuji pada {jumlah.uji.total} transaksi sintetis. Angka ini belum mewakili data organisasi sungguhan.</p>
      <div className="gulir"><table>
        <thead><tr><th>Versi</th><th className="kanan">Precision</th><th className="kanan">Recall</th><th className="kanan">Salah tuduh</th><th className="kanan">Terlewat</th></tr></thead>
        <tbody>{v.map(([n, x]) => <tr key={n}><td>{n}</td><td className="kanan">{pct(x.precision)}</td><td className="kanan">{pct(x.recall)}</td><td className="kanan">{pct(x.salah_tuduh)}</td><td className="kanan">{x.fn}</td></tr>)}</tbody>
      </table></div>
      <p className="kecil">Precision: bagian yang ditandai dan memang anomali. Recall: bagian anomali yang tertangkap. Salah tuduh: bagian transaksi normal yang ikut ditandai.</p>
      <h2>Tertangkap per jenis</h2>
      <div className="gulir"><table>
        <thead><tr><th>Jenis</th>{v.map(([n]) => <th key={n}>{n}</th>)}</tr></thead>
        <tbody>{Object.entries(JENIS).map(([k, n]) => <tr key={k}><td>{n}</td>{v.map(([m, x]) => <td key={m}><Bagian s={x.per_jenis[k]} /></td>)}</tr>)}</tbody>
      </table></div>
      {data.agen && <><h2>Pemilihan alat</h2>
        <p>{data.agen.benar} dari {data.agen.kasus} kasus memakai alat yang diharapkan, pada mode {data.agen.mode === 'llm' ? `AI (${data.agen.model})` : 'aturan'}.</p>
        {data.agen.mode !== 'llm' && <p className="kecil">Mode aturan memakai pemetaan tetap, jadi hasil ini hanya membuktikan alurnya benar. Jalankan evaluasi dengan AI untuk menilai pilihan model bahasa.</p>}</>}
    </>
  )
}
