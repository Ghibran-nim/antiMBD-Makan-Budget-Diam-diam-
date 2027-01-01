import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import Banding from './Banding.jsx'
import { AKSI, Ekspor, Galat, KELUARAN, LihatBerkas, NAMA_ALAT, NAMA_LOG, NILAI, STATUS, Tanda, bil, jam, rp, tgl, useKirim, useMuat } from './umum.jsx'

const URUTAN = ['perlu_ditinjau', 'butuh_bukti', 'terjelaskan', null]
export const perluKeputusan = (t) => ['menunggu_keputusan', 'gagal'].includes(t.status) || t.usulan_menunggu > 0
const KOTAK = [
  ['keputusan', 'Perlu keputusan', perluKeputusan],
  ['berjalan', 'Berjalan', (t) => !perluKeputusan(t) && t.status !== 'ditutup'],
  ['ditutup', 'Ditutup', (t) => t.status === 'ditutup'],
]
const KOSONG = { keputusan: 'Semua kasus sudah Anda putuskan.', berjalan: 'Tidak ada kasus yang sedang menunggu pihak lain.', ditutup: 'Belum ada kasus yang ditutup.' }
const urut = (l) => URUTAN.flatMap((k) => l.filter((t) => (t.keluaran || null) === k))
const lebar = () => window.matchMedia('(min-width: 901px)').matches

/** Kotak masuk kasus. Kasus yang terbuka mengikuti alamat (#/temuan/12), jadi bisa ditautkan dan tombol kembali berfungsi. */
export default function Temuan({ param, info }) {
  const { data, galat, muat } = useMuat('/temuan')
  const [kotak, setKotak] = useState(null)
  const [kabar, setKabar] = useState(null)
  const dipilih = data?.find((t) => String(t.id) === param)
  const asal = dipilih && KOTAK.find(([, , f]) => f(dipilih))[0]
  // Membuka tautan kasus menampilkan kotak tempat kasus itu berada.
  useEffect(() => { if (asal) setKotak(asal) }, [dipilih?.id])
  useEffect(() => {
    if (!kabar) return
    const i = setTimeout(() => setKabar(null), 7000)
    return () => clearTimeout(i)
  }, [kabar])

  const k = kotak || (data && KOTAK.find(([, , f]) => data.some(f))?.[0]) || 'keputusan'
  const daftar = data ? urut(data.filter(KOTAK.find(([n]) => n === k)[2])) : []
  const aktif = dipilih || daftar[0]
  const posisi = daftar.findIndex((t) => t.id === aktif?.id)
  const buka = (id) => { window.location.hash = id ? `/temuan/${id}` : '/temuan' }
  const geser = (n) => { const t = daftar[posisi + n]; if (t) buka(t.id) }

  useEffect(() => {
    const tekan = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, dialog')) return
      if (e.key === 'j') geser(1)
      if (e.key === 'k') geser(-1)
    }
    window.addEventListener('keydown', tekan)
    return () => window.removeEventListener('keydown', tekan)
  })
  useEffect(() => { document.querySelector('.daftar [aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [aktif?.id])

  // Setelah satu kasus selesai diputuskan, kasus berikutnya langsung terbuka.
  const selesai = async (t, pesan, tuntas) => {
    setKabar({ id: t.id, teks: `${pesan}: ${t.transaksi.barang}, ${t.transaksi.kode}`, pindah: tuntas })
    if (tuntas) {
      const lain = daftar.filter((x) => x.id !== t.id && perluKeputusan(x))
      const lanjut = lain.find((x) => daftar.indexOf(x) > posisi) || lain[0]
      if (k === 'keputusan') buka(lebar() ? lanjut?.id : null)
    } else buka(t.id)
    await muat()
    window.dispatchEvent(new Event('tugas-berubah'))
    if (tuntas) document.querySelector('.rinci h2')?.focus({ preventScroll: true })
  }

  if (galat && !data) return <Galat e={galat} ulang={muat} />
  if (!data) return <p>Memuat…</p>
  if (!data.length) return <><h1>Temuan</h1><div className="hampa"><p><b>Belum ada temuan.</b> Jalankan pemeriksaan untuk mencari transaksi yang perlu dijelaskan.</p><a className="tombol utama" href="#/pemeriksaan">Buka pemeriksaan</a></div></>
  return (
    <div className={`temuan ${dipilih ? 'terbuka' : ''}`}>
      <div className="daftar">
        <div className="daftar-atas">
          <div className="baris antara"><h1>Temuan</h1><Ekspor className="tautan" jalur="/ekspor/temuan" nama="temuan">Ekspor CSV</Ekspor></div>
          <div className="tab" role="group" aria-label="Status kasus">
            {KOTAK.map(([n, nama, f]) => <button key={n} aria-pressed={k === n} onClick={() => { setKotak(n); buka(null) }}>{nama} <span>{data.filter(f).length}</span></button>)}
          </div>
        </div>
        {URUTAN.map((h) => [h, daftar.filter((t) => (t.keluaran || null) === h)]).filter(([, l]) => l.length).map(([h, l]) => (
          <section key={h || 'belum'}>
            <h2><Tanda k={h} />{KELUARAN[h] || 'Belum diselidiki'}<span title="Jumlah nilai transaksi dalam kelompok ini">{rp(l.reduce((n, t) => n + t.transaksi.total, 0))}</span></h2>
            <ul>{l.map((t) => (
              <li key={t.id}>
                <button aria-current={aktif?.id === t.id} onClick={() => buka(t.id)}>
                  <b>{t.transaksi.barang}</b><span className="angka">{rp(t.transaksi.total)}</span>
                  <span className="sebab">{t.sinyal[0].label}{t.sinyal.length > 1 && `, +${t.sinyal.length - 1}`}</span>
                  {(k === 'berjalan' || t.dana_ditahan || t.status === 'gagal') && <span className="sebab">{[t.status !== 'menunggu_keputusan' && STATUS[t.status], t.dana_ditahan && 'Dana ditahan'].filter(Boolean).join(', ')}</span>}
                </button>
              </li>
            ))}</ul>
          </section>
        ))}
        {!daftar.length && <p className="daftar-kosong">{KOSONG[k]}</p>}
      </div>
      {aktif ? <Rinci key={aktif.id} id={aktif.id} info={info} selesai={selesai} berubah={muat} geser={geser} posisi={posisi} banyak={daftar.length} />
        : <div className="rinci-kosong"><p>{KOSONG[k]}</p><a href="#/pemeriksaan">Lihat ringkasan pemeriksaan</a></div>}
      <div className="kabar" role="status">{kabar && <p key={kabar.id + kabar.teks}>{kabar.teks}{kabar.pindah && <a href={`#/temuan/${kabar.id}`} onClick={() => setKabar(null)}>Buka lagi</a>}</p>}</div>
    </div>
  )
}

const HASIL_AKSI = { kirim_klarifikasi: 'Klarifikasi terkirim', tahan_dana: 'Dana ditandai ditahan', teruskan: 'Kasus diteruskan', tutup_kasus: 'Kasus ditutup' }

function Rinci({ id, info, selesai, berubah, geser, posisi, banyak }) {
  const [tunggu, setTunggu] = useState(false)
  const { data: t, galat, muat } = useMuat(`/temuan/${id}`, tunggu ? 1000 : 5000)
  const ulang = useKirim()
  const lama = useRef()
  useEffect(() => {
    if (!t) return
    setTunggu(t.status === 'diperiksa_ulang')
    const kini = [t.status, t.keluaran, t.dana_ditahan].join()
    if (lama.current && lama.current !== kini) berubah()
    lama.current = kini
  }, [t])
  const putus = useCallback(async (pesan) => {
    const baru = await api(`/temuan/${id}`)
    const tuntas = !perluKeputusan({ ...baru, usulan_menunggu: baru.persetujuan.filter((p) => p.status === 'menunggu').length })
    await selesai(baru, pesan, tuntas)
    await muat()
  }, [id, selesai, muat])

  if (galat && !t) return <div className="rinci"><Galat e={galat} ulang={muat} /></div>
  if (!t) return <div className="rinci" aria-busy="true" />
  const x = t.transaksi
  const menunggu = t.persetujuan.filter((p) => p.status === 'menunggu')
  const bisaBertindak = !['ditutup', 'antre', 'diperiksa_ulang'].includes(t.status)
  const utama = t.bukti_tes.filter((s) => s.hasil.nilai !== 'wajar')
  const wajar = t.bukti_tes.filter((s) => s.hasil.nilai === 'wajar')
  const coba = (mode) => ulang.kirim(async () => { await api(`/temuan/${id}/coba-lagi`, { badan: { mode } }); await muat(); await berubah() })
  const tes = (s, i) => (
    <li key={i}>
      <h4>{NAMA_ALAT[s.alat]} <i className={s.hasil.nilai}>{NILAI[s.hasil.nilai]}</i>{s.transaksi !== x.kode && <span className="kecil"> {s.transaksi}</span>}</h4>
      {s.hasil.ringkas !== t.ringkasan && <p>{s.hasil.ringkas}</p>}
      <Banding alat={s.alat} hasil={s.hasil} x={s.transaksi === x.kode ? x : null} />
    </li>
  )
  return (
    <article className="rinci">
      <div className="jalan">
        <a className="kembali" href="#/temuan">Semua temuan</a>
        {posisi >= 0 && <span className="posisi">{posisi + 1} dari {banyak}</span>}
        <button className="kecil-tombol" disabled={posisi <= 0} onClick={() => geser(-1)} title="Kasus sebelumnya (K)">Sebelumnya</button>
        <button className="kecil-tombol" disabled={posisi < 0 || posisi >= banyak - 1} onClick={() => geser(1)} title="Kasus berikutnya (J)">Berikutnya</button>
      </div>
      <div className="badan">
        <header>
          <p className="hasil"><Tanda k={t.keluaran} />{KELUARAN[t.keluaran] || 'Belum diselidiki'}<span>{STATUS[t.status]}{t.dana_ditahan && ', dana ditahan'}</span></p>
          <div className="nama-nilai"><h2 tabIndex={-1}>{x.barang}</h2><strong>{rp(x.total)}</strong></div>
          <p className="ringkas">{t.ringkasan || 'Kasus ini masih menunggu giliran diselidiki.'}</p>
        </header>

        {t.status === 'gagal' && (
          <div className="galat" role="alert"><p>{t.galat} Jawaban pencatat tetap tersimpan.</p>
            <div className="baris">{info.llm_tersedia && <button disabled={ulang.sibuk} onClick={() => coba('llm')}>Coba lagi dengan AI</button>}
              <button disabled={ulang.sibuk} onClick={() => coba('aturan')}>Coba lagi tanpa AI</button></div>
            <Galat e={ulang.galat} />
          </div>
        )}

        {t.bukti_tes.length > 0 && (
          <section className="bukti">
            <h3>Bukti</h3>
            <ul className="tes">{(utama.length ? utama : wajar).map(tes)}</ul>
            {utama.length > 0 && wajar.length > 0 && <details><summary>{wajar.length} pengecekan lain wajar</summary><ul className="tes">{wajar.map(tes)}</ul></details>}
          </section>
        )}

        <aside className="sisi">
          <section className="putusan">
            <h3>Keputusan Anda</h3>
            {menunggu.map((p) => <Usulan key={p.id} p={p} selesai={putus} />)}
            {bisaBertindak && !menunggu.length && <Tindakan t={t} selesai={putus} />}
            {t.status === 'ditutup' && <p>Kasus ini sudah ditutup.</p>}
            {t.status === 'antre' && <p>Tunggu agen selesai menyelidiki kasus ini.</p>}
            {t.status === 'diperiksa_ulang' && <p role="status">Agen sedang memeriksa jawaban…</p>}
          </section>
          <section>
            <h3>Transaksi</h3>
            <dl className="rincian">
              {[['Kode', x.kode], ['Tanggal', tgl(x.tanggal)], ['Unit kerja', x.unit_kerja], ['Vendor', x.vendor], ['Jumlah', `${bil(x.jumlah)} ${x.satuan}`], ['Harga satuan', rp(x.harga_satuan)], ['Penerima', x.jumlah_penerima ?? 'Tidak dicatat'],
                ['Nota', t.bukti?.nomor_nota || x.kode_bukti || 'Tidak ada'], ['Terkait', t.terkait.join(', ')], ['Keterangan', x.keterangan]].filter(([, v]) => v !== '' && v != null).map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}
            </dl>
            {t.bukti?.nama_berkas && <LihatBerkas jalur={`/bukti/${t.bukti.id}/berkas`} nama={t.bukti.nama_berkas} />}
          </section>
        </aside>

        <div className="lanjutan">
          <section>
            <h3>Mengapa ditandai</h3>
            <ul className="alasan">{t.sinyal.map((s) => <li key={s.kode}><b>{s.label}.</b> {s.pesan}{s.sumber === 'model' && <span className="kecil"> Ditandai model, skor {bil(t.skor_model)}.</span>}</li>)}</ul>
          </section>
          {t.klarifikasi.length > 0 && (
            <section><h3>Klarifikasi</h3>
              {t.klarifikasi.map((c) => (
                <div key={c.id} className="percakapan">
                  <div className="tanya"><p>{c.pertanyaan}</p><span className="kecil">Ditanyakan {jam(c.dikirim)}</span></div>
                  {c.dijawab ? (
                    <div className="jawab"><p>{c.jawaban}</p>{Object.entries(c.data_jawaban).map(([n, v]) => <p key={n} className="kecil">{n.replaceAll('_', ' ')}: {typeof v === 'number' ? bil(v) : v}</p>)}
                      <span className="kecil">{c.dijawab_oleh}, {jam(c.dijawab)}{!c.nama_berkas && ', tanpa lampiran'}</span>
                      {c.nama_berkas && <LihatBerkas jalur={`/klarifikasi/${c.id}/berkas`} nama={c.nama_berkas} />}</div>
                  ) : <p className="kecil">Belum dijawab pencatat.</p>}
                </div>
              ))}
            </section>
          )}
          <details>
            <summary>Riwayat kasus ({t.log.length})</summary>
            <ol className="log">{t.log.map((l) => <li key={l.id} className={l.jenis}><span>{NAMA_LOG[l.jenis] || l.jenis}</span><p>{l.pesan}<span className="kecil">{l.aktor}, {jam(l.waktu)}</span></p></li>)}</ol>
          </details>
        </div>
      </div>
    </article>
  )
}

const SETUJU = { kirim_klarifikasi: 'Setujui dan kirim', tahan_dana: 'Setujui penahanan', teruskan: 'Setujui penerusan', tutup_kasus: 'Setujui penutupan' }

function Usulan({ p, selesai }) {
  const [ubah, setUbah] = useState(false)
  const [tolak, setTolak] = useState(false)
  const [aksi, setAksi] = useState(p.aksi)
  const [isi, setIsi] = useState(p.isi)
  const [catatan, setCatatan] = useState('')
  const k = useKirim()
  const kirim = (badan) => k.kirim(async () => { await api(`/persetujuan/${p.id}/putuskan`, { badan }); await selesai(badan.keputusan === 'tolak' ? 'Usulan ditolak' : HASIL_AKSI[badan.aksi || p.aksi]) })
  return (
    <div className="usulan">
      <h4>{AKSI[ubah ? aksi : p.aksi]}</h4>
      <p className="kecil">{p.alasan}</p>
      {ubah ? (
        <>
          <label>Aksi<select value={aksi} onChange={(e) => setAksi(e.target.value)}>{Object.entries(AKSI).map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></label>
          <label>Isi<textarea rows={4} maxLength={2000} value={isi} onChange={(e) => setIsi(e.target.value)} /></label>
        </>
      ) : <blockquote>{p.isi}</blockquote>}
      {tolak && <label>Alasan penolakan<textarea autoFocus rows={2} maxLength={1000} value={catatan} onChange={(e) => setCatatan(e.target.value)} /></label>}
      <div className="baris">
        {tolak ? (
          <><button className="utama" disabled={k.sibuk || !catatan.trim()} onClick={() => kirim({ keputusan: 'tolak', catatan })}>Kirim penolakan</button><button onClick={() => setTolak(false)}>Batal</button></>
        ) : ubah ? (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui', aksi, isi })}>Setujui perubahan</button><button onClick={() => { setUbah(false); setIsi(p.isi); setAksi(p.aksi) }}>Batal</button></>
        ) : (
          <><button className="utama" disabled={k.sibuk} onClick={() => kirim({ keputusan: 'setujui' })}>{SETUJU[p.aksi]}</button><button onClick={() => setUbah(true)}>Ubah</button><button onClick={() => setTolak(true)}>Tolak</button></>
        )}
      </div>
      <Galat e={k.galat} />
    </div>
  )
}

function Tindakan({ t, selesai }) {
  const pilihan = Object.entries(AKSI).filter(([a]) => !(a === 'tahan_dana' && t.dana_ditahan) && !(a === 'teruskan' && t.status === 'diteruskan') && !(a === 'kirim_klarifikasi' && t.status === 'menunggu_jawaban'))
  const [aksi, setAksi] = useState('tutup_kasus')
  const [isi, setIsi] = useState('')
  const k = useKirim()
  return (
    <details open={t.status === 'menunggu_keputusan'}>
      <summary>Ambil keputusan sendiri</summary>
      {t.status === 'menunggu_keputusan' && <p className="kecil">Tidak ada usulan agen yang menunggu. Periksa bukti dan jawaban, lalu tentukan langkahnya.</p>}
      <form className="usulan" onSubmit={(e) => { e.preventDefault(); k.kirim(async () => { await api(`/temuan/${t.id}/tindakan`, { badan: { aksi, isi } }); setIsi(''); await selesai(HASIL_AKSI[aksi]) }) }}>
        <label>Aksi<select value={aksi} onChange={(e) => setAksi(e.target.value)}>{pilihan.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></label>
        <label>{aksi === 'kirim_klarifikasi' ? 'Pertanyaan' : 'Alasan'}<textarea rows={3} maxLength={2000} required={aksi !== 'tahan_dana'} value={isi} onChange={(e) => setIsi(e.target.value)} /></label>
        <div className="baris"><button className="utama" disabled={k.sibuk}>{AKSI[aksi]}</button></div>
        <Galat e={k.galat} />
      </form>
    </details>
  )
}
