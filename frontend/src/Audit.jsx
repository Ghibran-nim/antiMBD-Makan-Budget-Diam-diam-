import { useEffect, useState } from 'react'
import { api } from './api.js'
import { Galat, bil, jam, rp, tgl, useKirim, useMuat } from './umum.jsx'
import { NAMA_LOG } from './Pemeriksaan.jsx'

const LABEL_DATA = {
  persetujuan_id: 'ID Persetujuan', aksi: 'Aksi', aksi_awal: 'Aksi awal', isi: 'Isi pesan', isi_awal: 'Isi awal',
  catatan: 'Catatan', mode: 'Mode', alat: 'Alat', transaksi: 'Kode transaksi', hasil: 'Hasil alat',
  berkas: 'Berkas', jawaban: 'Jawaban', harga_pembanding: 'Harga pembanding', jumlah_penerima: 'Jumlah penerima',
  nominal_pengembalian: 'Nominal pengembalian', nomor_nota: 'Nomor nota', hasil_baca: 'Hasil baca nota',
  dikonfirmasi: 'Data dikonfirmasi', total_nota: 'Total nota', nominal_transfer: 'Nominal transfer',
  harga: 'Harga satuan', acuan: 'Harga acuan', median_vendor_lain: 'Median vendor lain',
  estimasi_median: 'Median internet', rentang_harga_bawah: 'Batas bawah pasar', rentang_harga_atas: 'Batas atas pasar',
  acuan_lokal: 'Acuan lokal', pagu: 'Pagu anggaran', terpakai: 'Terpakai', selisih: 'Selisih',
  transfer: 'Transfer', total_transaksi: 'Total transaksi', sumber_url: 'Sumber web', status: 'Status',
  nilai: 'Nilai', ringkas: 'Ringkasan', pertanyaan: 'Pertanyaan', alasan_fallback: 'Alasan cadangan',
  vendor: 'Vendor', tanggal: 'Tanggal', barang: 'Barang', satuan: 'Satuan',
}
const KUNCI_RP = new Set([
  'harga', 'acuan', 'total', 'total_nota', 'nominal_transfer', 'nominal_pengembalian', 'harga_pembanding',
  'median_vendor_lain', 'estimasi_median', 'rentang_harga_bawah', 'rentang_harga_atas', 'acuan_lokal',
  'pagu', 'terpakai', 'selisih', 'transfer', 'total_transaksi', 'biaya_per_penerima', 'harga_pembanding_jawaban',
])

const namaKunci = (k) => LABEL_DATA[k] || k.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase())

function formatNilai(k, v) {
  if (v == null || v === '') return '–'
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak'
  if (typeof v === 'number') return KUNCI_RP.has(k) ? rp(v) : bil(v)
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return tgl(v)
    if (/^https?:\/\//i.test(v)) return <a href={v} target="_blank" rel="noopener noreferrer">{v}</a>
    return v
  }
  if (Array.isArray(v)) {
    if (!v.length) return '–'
    if (v.every((x) => typeof x === 'string' && /^https?:\/\//i.test(x))) {
      return <ul className="sumber">{v.map((u) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer">{u}</a></li>)}</ul>
    }
    return v.map((x) => (typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${a}: ${b}`).join(', ') : String(x))).join(' · ')
  }
  if (typeof v === 'object') {
    const entri = Object.entries(v).filter(([, x]) => x != null && x !== '' && !(Array.isArray(x) && !x.length))
    if (!entri.length) return '–'
    return (
      <dl className="kv-sub">
        {entri.map(([ak, av]) => <div key={ak}><dt>{namaKunci(ak)}</dt><dd>{formatNilai(ak, av)}</dd></div>)}
      </dl>
    )
  }
  return String(v)
}

function RincianData({ data }) {
  const entri = Object.entries(data).filter(([, v]) => v != null && v !== '')
  return (
    <details className="rincian-audit">
      <summary>Rincian ({entri.length})</summary>
      <dl className="kv-audit">
        {entri.map(([k, v]) => (
          <div key={k}>
            <dt>{namaKunci(k)}</dt>
            <dd>{formatNilai(k, v)}</dd>
          </div>
        ))}
      </dl>
      <details className="json-mentah">
        <summary>Lihat JSON mentah</summary>
        <pre>{JSON.stringify(data, null, 2)}</pre>
      </details>
    </details>
  )
}

export function Audit({ param }) {
  const [tab, setTab] = useState(param === 'evaluasi' ? 'evaluasi' : 'jejak')
  useEffect(() => { if (param === 'evaluasi' || param === 'jejak') setTab(param) }, [param])
  return (
    <>
      <div className="judul kepala-halaman">
        <div>
          <span className="kicker">Akuntabilitas & Kinerja Sistem</span>
          <h1>Audit & Evaluasi</h1>
          <p className="kecil">Pantau jejak audit berantai SHA-256 dan kinerja deteksi aturan serta model.</p>
        </div>
        <div className="saring aksi-kepala" role="tablist" aria-label="Bagian audit">
          <button type="button" role="tab" aria-pressed={tab === 'jejak'} onClick={() => setTab('jejak')}>Jejak audit</button>
          <button type="button" role="tab" aria-pressed={tab === 'evaluasi'} onClick={() => setTab('evaluasi')}>Evaluasi</button>
        </div>
      </div>
      {tab === 'jejak' ? <JejakAudit /> : <Evaluasi tertanam />}
    </>
  )
}

function JejakAudit() {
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
      <div className="bilah-saring">
        <div className="baris rapat aksi-kepala">
          <button disabled={c.sibuk} onClick={() => c.kirim(async () => setRantai(await api('/audit/periksa')))}>Periksa keutuhan</button>
          {rantai && <span role="status" className={rantai.utuh ? 'berhasil' : 'galat'}>{rantai.utuh ? `Utuh, ${bil(rantai.jumlah)} catatan cocok.` : `Tidak cocok mulai catatan nomor ${rantai.rusak_di}.`}</span>}
        </div>
        <div className="baris rapat aksi-kepala">
          <label className="sebaris">Jenis<select value={jenis} onChange={(e) => setJenis(e.target.value)}><option value="">Semua jenis</option>{Object.entries(NAMA_LOG).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <span className="kecil hitung-data">{bil(baris.length)} catatan ditampilkan</span>
        </div>
      </div>
      <Galat e={m.galat || c.galat} />
      {!baris.length && !m.sibuk && !m.galat ? (
        <p className="hampa">Belum ada catatan.</p>
      ) : (
        <section className="audit-kartu" aria-label="Daftar jejak audit">
          <div className="audit-kepala">
            <b>Log berantai SHA-256</b>
            <span className="kecil">Filter: {jenis ? (NAMA_LOG[jenis] || jenis) : 'Semua jenis'}</span>
          </div>
          <div className="audit-gulir" tabIndex={0}>
            <ol className="log penuh">{baris.map((l) => (
              <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><div><p>{l.pesan}</p><span className="kecil">{l.aktor}, {jam(l.waktu)}, sidik {l.hash.slice(0, 10)}</span>
                {Object.keys(l.data).length > 0 && <RincianData data={l.data} />}</div></li>
            ))}</ol>
          </div>
          {!habis && baris.length > 0 && (
            <div className="audit-kaki">
              <button disabled={m.sibuk} onClick={() => muat(baris)}>{m.sibuk ? 'Memuat…' : 'Muat yang lebih lama'}</button>
            </div>
          )}
        </section>
      )}
    </>
  )
}

const Bagian = ({ s }) => {
  const [a, b] = s.split('/').map(Number)
  return <span className="bagian"><span>{a} dari {b}</span><span className="rel" aria-hidden="true"><i style={{ width: `${(a / b) * 100}%` }} /></span></span>
}
const pct = (n) => `${bil(Math.round(n * 1000) / 10)}%`
const JENIS = { harga: 'Harga tinggi', jumlah: 'Jumlah berlebih', nota_ganda: 'Nota ganda', selisih: 'Selisih transfer', pecah: 'Transaksi terpecah', halus: 'Gabungan halus' }

export function Evaluasi({ tertanam = false }) {
  const { data, galat, muat } = useMuat('/evaluasi')
  if (galat) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  const { uji, jumlah } = data.deteksi.evaluasi
  const v = [['Aturan saja', uji.aturan], ['Aturan dan model', uji.gabungan]]
  const tertangkap = jumlah.uji.anomali - uji.gabungan.fn
  return (
    <>
      {tertanam ? (
        <div className="panel-bagian">
          <p className="temuan-utama">Aturan dan model bersama menangkap {tertangkap} dari {jumlah.uji.anomali} anomali. Aturan saja menangkap {jumlah.uji.anomali - uji.aturan.fn}.</p>
          <ul className="meta-halaman">
            <li>Dataset uji: <b>{bil(jumlah.uji.total)} transaksi sintetis (simulasi)</b></li>
            <li>Total anomali uji: <b>{bil(jumlah.uji.anomali)} kasus</b></li>
            <li>Ambang Isolation Forest: <b>{bil(data.deteksi.ambang)}</b></li>
          </ul>
        </div>
      ) : (
        <div className="kepala-halaman">
          <span className="kicker">Pengukuran Model & Aturan</span>
          <h1>Evaluasi Deteksi</h1>
          <p className="temuan-utama">Aturan dan model bersama menangkap {tertangkap} dari {jumlah.uji.anomali} anomali. Aturan saja menangkap {jumlah.uji.anomali - uji.aturan.fn}.</p>
          <ul className="meta-halaman">
            <li>Dataset uji: <b>{bil(jumlah.uji.total)} transaksi sintetis (simulasi)</b></li>
            <li>Total anomali uji: <b>{bil(jumlah.uji.anomali)} kasus</b></li>
            <li>Ambang Isolation Forest: <b>{bil(data.deteksi.ambang)}</b></li>
          </ul>
        </div>
      )}
      <dl className="metrik-portal" aria-label="Ringkasan metrik aturan dan model">
        <div><dt>Anomali tertangkap</dt><dd><b>{tertangkap}/{jumlah.uji.anomali}</b><span>kasus</span></dd></div>
        <div><dt>Recall gabungan</dt><dd><b>{pct(uji.gabungan.recall)}</b><span>vs {pct(uji.aturan.recall)} aturan</span></dd></div>
        <div><dt>Precision gabungan</dt><dd><b>{pct(uji.gabungan.precision)}</b><span>akurasi tanda</span></dd></div>
        <div><dt>Salah tuduh</dt><dd><b>{pct(uji.gabungan.salah_tuduh)}</b><span>transaksi normal</span></dd></div>
      </dl>
      <section className="perforasi">
        <h2>Perbandingan Metode</h2>
        <div className="gulir"><table>
          <thead><tr><th>Versi</th><th className="kanan">Precision</th><th className="kanan">Recall</th><th className="kanan">Salah tuduh</th><th className="kanan">Terlewat</th></tr></thead>
          <tbody>{v.map(([n, x]) => <tr key={n}><td>{n}</td><td className="kanan">{pct(x.precision)}</td><td className="kanan">{pct(x.recall)}</td><td className="kanan">{pct(x.salah_tuduh)}</td><td className="kanan">{x.fn}</td></tr>)}</tbody>
        </table></div>
        <p className="kecil">Precision: bagian yang ditandai dan memang anomali. Recall: bagian anomali yang tertangkap. Salah tuduh: bagian transaksi normal yang ikut ditandai.</p>
      </section>
      <section>
        <h2>Tertangkap per Jenis</h2>
        <div className="gulir"><table>
          <thead><tr><th>Jenis</th>{v.map(([n]) => <th key={n}>{n}</th>)}</tr></thead>
          <tbody>{Object.entries(JENIS).map(([k, n]) => <tr key={k}><td>{n}</td>{v.map(([m, x]) => <td key={m}><Bagian s={x.per_jenis[k]} /></td>)}</tr>)}</tbody>
        </table></div>
      </section>
      {data.agen && <section className="panel-bagian perforasi"><h2>Pemilihan Alat Agen</h2>
        <p>{data.agen.benar} dari {data.agen.kasus} kasus memakai alat yang diharapkan, pada mode {data.agen.mode === 'llm' ? `AI (${data.agen.model})` : 'aturan'}.</p>
        {data.agen.mode !== 'llm' && <p className="kecil">Mode aturan memakai pemetaan tetap, jadi hasil ini hanya membuktikan alurnya benar. Jalankan evaluasi dengan AI untuk menilai pilihan model bahasa.</p>}</section>}
    </>
  )
}
