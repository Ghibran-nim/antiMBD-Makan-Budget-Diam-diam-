import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Galat, KELUARAN, jam, useKirim, useMuat } from './umum.jsx'

export default function Pemeriksaan({ info }) {
  const [jalan, setJalan] = useState(false)
  const { data: p, galat, muat } = useMuat('/pemeriksaan/terakhir', jalan ? 700 : 0)
  const { data: d, muat: muatData } = useMuat('/data')
  const [instruksi, setInstruksi] = useState('Periksa data pengeluaran ini.')
  const [mode, setMode] = useState(info.llm_tersedia ? 'llm' : 'aturan')
  const aksi = useKirim()
  const ujung = useRef()
  useEffect(() => setJalan(p?.status === 'berjalan'), [p?.status])
  useEffect(() => { ujung.current?.scrollTo(0, ujung.current.scrollHeight) }, [p?.log?.length])

  const kosong = d && !d.jumlah.transaksi
  const muatDemo = () => (kosong || window.confirm('Semua transaksi, temuan, dan klarifikasi saat ini akan diganti dengan data demo. Lanjutkan?'))
    && aksi.kirim(async () => { await api('/demo/muat', { metode: 'POST' }); await Promise.all([muat(), muatData()]) })
  const mulai = (e) => { e.preventDefault(); aksi.kirim(async () => { await api('/pemeriksaan', { badan: { instruksi, mode } }); await muat() }) }
  const lanjut = (m) => aksi.kirim(async () => { await api(`/pemeriksaan/${p.id}/lanjutkan`, { badan: { mode: m } }); await muat() })

  return (
    <>
      <h1>Pemeriksaan</h1>
      <form className="perintah" onSubmit={mulai}>
        <label htmlFor="ins">Instruksi untuk agen</label>
        <div className="baris">
          <input id="ins" value={instruksi} minLength={3} maxLength={500} required onChange={(e) => setInstruksi(e.target.value)} />
          <button className="utama" disabled={aksi.sibuk || jalan || kosong !== false}>{jalan ? 'Memeriksa…' : 'Periksa transaksi'}</button>
        </div>
        <p className="kecil">Sebut nama unit, kategori, atau bulan untuk mempersempit cakupan, misalnya “Periksa Divisi Konsumsi bulan Oktober”.</p>
        <div className="baris rapat">
          <label className="sebaris">Mode agen
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="llm" disabled={!info.llm_tersedia}>AI ({info.model_llm || 'belum ada kunci API'})</option>
              <option value="aturan">Aturan, tanpa AI</option>
            </select>
          </label>
          {info.mode_demo && <button type="button" onClick={muatDemo} disabled={aksi.sibuk || jalan}>Muat data demo</button>}
          {d && <span className="kecil">{d.jumlah.transaksi} transaksi tersedia</span>}
        </div>
      </form>
      <Galat e={aksi.galat} />
      <Galat e={galat} ulang={muat} />
      {kosong && <p className="hampa">Belum ada transaksi. {info.mode_demo ? 'Muat data demo, atau minta' : 'Minta'} pencatat mengunggah CSV di halaman Data.</p>}
      {p?.status === 'selesai' && <Hasil r={p.ringkasan} />}
      {p && (
        <div className="dua">
          <section>
            <h2>Rencana agen</h2>
            <ol className="rencana">
              {p.rencana.map((r) => <li key={r.nama} className={r.status}><b>{r.nama}</b>{r.hasil && <span>{r.hasil}</span>}</li>)}
            </ol>
            {p.status === 'gagal' && (
              <div className="galat" role="alert">
                <p>{p.galat} Kasus yang sudah diselidiki tetap tersimpan.</p>
                <button onClick={() => lanjut(p.mode)} disabled={aksi.sibuk}>Coba lagi</button>
                {p.mode === 'llm' && <button onClick={() => lanjut('aturan')} disabled={aksi.sibuk}>Lanjutkan tanpa AI</button>}
              </div>
            )}
          </section>
          <section>
            <h2>Langkah agen</h2>
            <p className="kecil">Mode {p.mode === 'llm' ? 'AI' : 'aturan'}, dimulai {jam(p.mulai)}</p>
            <ol className="log" ref={ujung} tabIndex={0} aria-label="Langkah agen">
              {p.log.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}</p></li>)}
            </ol>
          </section>
        </div>
      )}
    </>
  )
}

function Hasil({ r }) {
  const ada = ['perlu_ditinjau', 'butuh_bukti', 'terjelaskan'].filter((k) => r[k] > 0)
  return (
    <section className="hasil">
      <h2>{r.ditandai ? `${r.ditandai} dari ${r.transaksi} transaksi ditandai` : `Tidak ada kasus baru dari ${r.transaksi} transaksi`}</h2>
      {ada.length > 0 && <div>{ada.map((k) => <a key={k} className={`lembar ${k}`} style={{ flexGrow: r[k] }} href={`#/temuan/${k}`}><b>{r[k]}</b> {KELUARAN[k]}</a>)}</div>}
      {r.sudah_ada > 0 && <p className="kecil">{r.sudah_ada} kasus lama tidak diperiksa ulang.</p>}
    </section>
  )
}

export const NAMA_LOG = { rencana: 'Rencana', alat: 'Alat', usulan: 'Usulan', pagar: 'Pagar', galat: 'Galat', aksi: 'Aksi', keputusan: 'Keputusan', jawaban: 'Jawaban', instruksi: 'Instruksi', data: 'Data' }
