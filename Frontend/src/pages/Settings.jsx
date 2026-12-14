import { useState, useEffect } from 'react'

const ROLES = ['Admin', 'Operator', 'Viewer']
const ROLE_DESC = {
  Admin: 'Kelola akun, atur menu, dan kontrol motor',
  Operator: 'Pantau motor dan gunakan kontrol proteksi',
  Viewer: 'Lihat data sensor dan status motor',
}

export default function Settings() {
  const [tab, setTab] = useState('akun')
  const [users, setUsers] = useState([])
  const [editing, setEditing] = useState(null)
  const [err, setErr] = useState('')

  const load = () => fetch('/api/users').then((r) => (r.ok ? r.json() : [])).then(setUsers).catch(() => {})
  useEffect(() => { load() }, [])

  const save = (form) => {
    const url = form._new ? '/api/users/create' : '/api/users/update'
    const { _new, ...body } = form
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => { if (!r.ok) throw new Error((await r.text()).trim()) })
      .then(() => { setEditing(null); setErr(''); load() })
      .catch((e) => setErr(e.message))
  }
  const del = (email) => {
    if (!window.confirm('Hapus akun ' + email + '?')) return
    fetch('/api/users/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      .then(async (r) => { if (!r.ok) throw new Error((await r.text()).trim()) })
      .then(() => { setErr(''); load() })
      .catch((e) => setErr(e.message))
  }

  const RolePanel = () => (
    <div className="card">
      <div className="card-title">Role dan izin</div>
      <div className="card-sub" style={{ marginBottom: 14 }}>Hak akses menurut peran.</div>
      {ROLES.map((r) => (
        <div className="role-item" key={r}><div className="role-name">{r}</div><div className="role-desc">{ROLE_DESC[r]}</div></div>
      ))}
    </div>
  )

  return (
    <div className="content">
      <div className="page-label">ADMINISTRASI</div>
      <h1 className="title">Pengaturan</h1>
      <div className="subtitle">Kelola akun, role pengguna, dan visibilitas menu.</div>

      <div className="tabs">
        <button className={'tab' + (tab === 'akun' ? ' active' : '')} onClick={() => setTab('akun')}>Akun</button>
        <button className={'tab' + (tab === 'role' ? ' active' : '')} onClick={() => setTab('role')}>Role</button>
        <button className={'tab' + (tab === 'menu' ? ' active' : '')} onClick={() => setTab('menu')}>Menu</button>
      </div>

      {err && <div className="login-err" style={{ marginTop: 14 }}>{err}</div>}

      {tab === 'akun' && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <div className="card">
            <div className="card-head">
              <div><div className="card-title">Daftar akun</div><div className="card-sub">Pengguna dengan akses ke sistem</div></div>
              <button className="btn-add" onClick={() => setEditing({ _new: true, email: '', name: '', role: 'Viewer', active: true, password: '' })}>+ Tambah akun</button>
            </div>
            <table className="acc-table">
              <thead><tr><th>Pengguna</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.email}>
                    <td><div className="u-name">{u.name}</div><div className="u-email">{u.email}</div></td>
                    <td>{u.role}</td>
                    <td><span className={'status-pill ' + (u.active ? 'on' : 'off')}>{u.active ? 'Aktif' : 'Nonaktif'}</span></td>
                    <td className="acc-actions">
                      <button className="link-btn" onClick={() => setEditing({ _new: false, email: u.email, name: u.name, role: u.role, active: u.active, password: '' })}>Edit</button>
                      <button className="link-btn danger" onClick={() => del(u.email)}>Hapus</button>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && <tr><td colSpan="4" className="empty">Belum ada data (pastikan login sebagai Admin).</td></tr>}
              </tbody>
            </table>
            <div className="card-sub" style={{ marginTop: 10 }}>Menampilkan {users.length} akun</div>
          </div>
          <RolePanel />
        </div>
      )}

      {tab === 'role' && <div style={{ marginTop: 16 }}><RolePanel /></div>}

      {tab === 'menu' && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="card-title">Visibilitas menu</div>
          <div className="card-sub" style={{ marginBottom: 14 }}>Menu yang tampil di sidebar per role.</div>
          <div className="menu-item"><span>Beranda</span><span className="tag-chip">Semua role</span></div>
          <div className="menu-item"><span>Pengaturan</span><span className="tag-chip">Admin</span></div>
          <div className="menu-item"><span>Keluar</span><span className="tag-chip">Semua role</span></div>
        </div>
      )}

      {editing && <AccountForm form={editing} onCancel={() => { setEditing(null); setErr('') }} onSave={save} />}
    </div>
  )
}

function AccountForm({ form, onCancel, onSave }) {
  const [f, setF] = useState(form)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  return (
    <div className="modal-bg" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">{f._new ? 'Tambah akun' : 'Edit akun'}</h3>
        <div className="field"><label>Nama</label><input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Nama lengkap" /></div>
        <div className="field"><label>Email</label><input value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="nama@despro.test" disabled={!f._new} /></div>
        <div className="field"><label>Role</label>
          <select value={f.role} onChange={(e) => set('role', e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div className="field"><label>Kata sandi {f._new ? '' : '(kosongkan jika tidak diubah)'}</label><input type="password" value={f.password} onChange={(e) => set('password', e.target.value)} placeholder={f._new ? 'Kata sandi' : '••••••'} /></div>
        <label className="chk"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Akun aktif</label>
        <div className="modal-actions">
          <button className="btn-reset" onClick={onCancel}>Batal</button>
          <button className="btn-login" style={{ width: 'auto', padding: '10px 18px' }} onClick={() => onSave(f)}>Simpan</button>
        </div>
      </div>
    </div>
  )
}
