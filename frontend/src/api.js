// Token disimpan per tab, jadi dua tab bisa memakai dua peran sekaligus saat demo.
const DASAR = import.meta.env.VITE_API_URL || ''
export const token = {
  ambil: () => sessionStorage.getItem('token'),
  simpan: (t) => (t ? sessionStorage.setItem('token', t) : sessionStorage.removeItem('token')),
}

export async function api(jalur, { badan, form, metode, mentah } = {}) {
  let r
  try {
    r = await fetch(`${DASAR}/api${jalur}`, {
      method: metode || (badan || form ? 'POST' : 'GET'),
      headers: { Authorization: `Bearer ${token.ambil() || ''}`, ...(badan ? { 'Content-Type': 'application/json' } : {}) },
      body: form || (badan ? JSON.stringify(badan) : undefined),
    })
  } catch {
    throw new Error('Server tidak terjangkau. Periksa koneksi, lalu coba lagi.')
  }
  if (r.ok) return mentah ? r.blob() : r.json()
  const d = await r.json().catch(() => ({}))
  if (r.status === 401 && token.ambil()) {
    token.simpan(null)
    window.dispatchEvent(new Event('sesi-habis'))
  }
  const pesan = typeof d.detail === 'string' ? d.detail : Array.isArray(d.detail) ? 'Isian belum lengkap atau tidak sesuai.' : `Permintaan gagal (${r.status}).`
  throw Object.assign(new Error(pesan), { daftar: d.daftar, jumlah: d.jumlah_galat })
}
