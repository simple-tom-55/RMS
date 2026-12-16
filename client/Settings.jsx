import { useState } from 'react';
import { I, Avatar, Modal, Field, useApp, roleName, dateTime } from './ui.jsx';
import { exportData } from './exports.mjs';

const roles = {
  light: 'Read, export and comment on requirements and tests.',
  full: 'All Light permissions, plus editing, running tests and capturing baselines.',
  admin: 'All Full permissions, plus managing members and server backups.',
};

const sections = [
  ['members', 'Members', 'Users'],
  ['backups', 'Backups', 'DatabaseBackup'],
  ['integrations', 'Integrations', 'Plug'],
  ['account', 'Account', 'User'],
];

export function Settings({ section, onSection }) {
  const { isAdmin, isDemo, user } = useApp();
  const tabs = sections.filter(([name]) => name !== 'backups' || isAdmin || isDemo);
  const page = tabs.some(([name]) => name === section) ? section : 'members';
  return <div className="rms-settings">
    <h1>Settings</h1>
    <nav className="rms-settings-tabs" aria-label="Settings">
      {tabs.map(([name, label, icon]) => <button key={name}
        aria-current={page === name ? 'page' : undefined} onClick={() => onSection(name)}>
        <I name={icon} size={16}/>{label}
      </button>)}
    </nav>
    <div key={user.id}>
      {page === 'members' && <Members/>}
      {page === 'backups' && (isDemo ? <DemoBackup/> : <Backups/>)}
      {page === 'integrations' && <Integrations/>}
      {page === 'account' && <Account onMembers={() => onSection('members')}/>}
    </div>
  </div>;
}

// Keep failed submissions in place, including all form values. A successful
// mutation and a failed refresh require different recovery instructions.
function useSave() {
  const { api, reload, toast } = useApp();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  async function save(route, body, message, done) {
    if (pending) return;
    setPending(route);
    setError('');
    try {
      await api('/api/' + route, body);
      done?.();
      toast(message);
      try {
        await reload();
      } catch {
        toast('Changes saved. Reload the page to see the latest data.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPending('');
    }
  }
  return { pending, error, save, setError };
}

function Identity({ person, you }) {
  return <div className="rms-person">
    <Avatar user={person} size={34}/>
    <div><strong>{person.name}</strong>{you && <span className="muted small"> (you)</span>}
      <div className="muted small">{person.email}</div>
    </div>
  </div>;
}

function Members() {
  const { users, user, isAdmin, isDemo, switchUser } = useApp();
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const filtered = users.filter(person => [person.name, person.email, person.role]
    .some(field => field.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="rms-settings-columns">
    <section className="panel rms-directory">
      <header className="rms-settings-bar">
        <div><h2>Workspace members</h2>
          <p className="muted">Access applies across all projects.</p>
        </div>
        {isAdmin && !isDemo && <button className="btn primary" onClick={() => setEditing({})}>
          <I name="UserPlus" size={16}/>Add member
        </button>}
      </header>
      {users.length > 7 && <div className="rms-member-search"><input type="search" aria-label="Search members"
        placeholder="Find a name, email or role" value={query} onChange={e => setQuery(e.target.value)}/></div>}
      {filtered.map(person => {
        const you = person.id === user.id;
        return <div className="rms-member" key={person.id}>
          <Identity person={person} you={you}/>
          <span className="rms-member-access">{roleName(person.role)}
            {!person.active && <span className="muted small"> · Disabled</span>}
          </span>
          {(isDemo || isAdmin) && <div>
            {!you && (isDemo
              ? <button className="btn sm" aria-label={'Switch to ' + person.name}
                  onClick={() => switchUser(person.id)}>Switch</button>
              : <button className="btn sm" aria-label={'Manage ' + person.name}
                  onClick={() => setEditing(person)}>Manage</button>)}
          </div>}
        </div>;
      })}
      {!filtered.length && <p className="rms-settings-pad muted">No matching members.</p>}
    </section>
    <aside className="panel rms-settings-pad stack">
      <h3>Access levels</h3>
      {Object.entries(roles).map(([id, description]) => <div key={id}>
        <strong>{roleName(id)}</strong><p className="muted">{description}</p>
      </div>)}
      {isDemo && <p className="rms-demo-tip">Switch members to try a different role. Administrators can create accounts on a self-hosted server.</p>}
    </aside>
    {editing && <MemberEditor person={editing} close={() => setEditing(null)}/>}
  </div>;
}

function MemberEditor({ person, close }) {
  const creating = !person.id;
  const { pending, error, save, setError } = useSave();
  const [role, setRole] = useState(person.role || 'light');
  const [active, setActive] = useState(person.active !== false);
  const [resetting, setResetting] = useState(false);
  function submit(e) {
    e.preventDefault();
    const { name, email, password, repeat } = Object.fromEntries(new FormData(e.currentTarget));
    if (password !== repeat) return setError('The passwords do not match.');
    const data = creating ? { name, email, role, password } : { id: person.id };
    if (!creating) {
      if (role !== person.role) data.role = role;
      if (active !== person.active) data.active = active;
      if (password) data.password = password;
      if (Object.keys(data).length === 1) return setError('No changes to save.');
    }
    save('users', data, creating ? 'Member added' : 'Account updated', close);
  }
  return <Modal title={creating ? 'Add member' : 'Manage access'} width={500} onClose={() => !pending && close()}>
    <form onSubmit={submit} method="post">
      <div className="stack">
        {creating ? <>
          <Field label="Name"><input name="name" required maxLength={80} autoComplete="off"/></Field>
          <Field label="Email"><input name="email" type="email" required maxLength={254} autoComplete="off"/></Field>
        </> : <Identity person={person}/>}
        <Field label="Access level" hint={roles[role]}>
          <select data-initial-focus={creating ? undefined : ''} value={role} onChange={e => setRole(e.target.value)}>
            {Object.keys(roles).map(id => <option value={id} key={id}>{roleName(id)}</option>)}
          </select>
        </Field>
        {!creating && <Field label="Account status" hint="Changes sign this member out on all devices.">
          <select value={active ? 'active' : 'disabled'} onChange={e => setActive(e.target.value === 'active')}>
            <option value="active">Active</option><option value="disabled">Disabled</option>
          </select>
        </Field>}
        {!creating && <label className="row">
          <input type="checkbox" checked={resetting} onChange={e => setResetting(e.target.checked)}/>Reset password
        </label>}
        {(creating || resetting) && <PasswordFields/>}
        {creating && <p className="small muted">Share the initial password privately. Members can change it under Settings → Account.</p>}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
      <div className="actions">
        <button className="btn" type="button" onClick={close} disabled={!!pending}>Cancel</button>
        <button className="btn primary" disabled={!!pending}>{pending ? 'Saving…' : creating ? 'Add member' : 'Save changes'}</button>
      </div>
    </form>
  </Modal>;
}

function PasswordFields() {
  return <>
    <Field label="New password" hint="Use 14–256 characters.">
      <input type="password" autoComplete="new-password" required minLength={14} maxLength={256} name="password"/>
    </Field>
    <Field label="Confirm new password">
      <input type="password" autoComplete="new-password" required minLength={14} maxLength={256} name="repeat"/>
    </Field>
  </>;
}

function Account({ onMembers }) {
  const { user, isDemo } = useApp();
  const { pending, error, save, setError } = useSave();
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { currentPassword, password, repeat } = Object.fromEntries(new FormData(form));
    if (password !== repeat) return setError('The passwords do not match.');
    if (password === currentPassword) return setError('Choose a different password.');
    save('password', { currentPassword, password }, 'Password changed', () => form.reset());
  }
  return <section className="panel rms-settings-pad rms-account stack">
    <div className="rms-settings-bar">
      <Identity person={user}/>
      <span className="rms-member-access">{roleName(user.role)}</span>
    </div>
    {isDemo ? <div>
      <p className="muted">The offline demo uses sample accounts without passwords.</p>
      <div className="actions"><button className="btn" onClick={onMembers}>Switch member</button></div>
    </div> : <form className="stack" onSubmit={submit} method="post">
      <div><h3>Change password</h3><p className="muted">This will sign you out on other devices.</p></div>
      <input type="hidden" name="username" value={user.email} autoComplete="username"/>
      <Field label="Current password">
        <input type="password" name="currentPassword" autoComplete="current-password" maxLength={256} required/>
      </Field>
      <PasswordFields/>
      {error && <div className="error" role="alert">{error}</div>}
      <div><button className="btn primary" disabled={!!pending}>{pending ? 'Saving…' : 'Change password'}</button></div>
    </form>}
  </section>;
}

function DemoBackup() {
  const { state, users, project } = useApp();
  const [error, setError] = useState('');
  function download() {
    try {
      exportData('json', state, project?.id, users);
      setError('');
    } catch (err) { setError(err.message); }
  }
  return <div className="rms-settings-columns">
    <section className="panel stack rms-settings-pad">
      <div><h2>Save a copy of this demo</h2>
        <p className="muted">Download every project, including test runs, comments, revision history and baselines, as a single JSON file.</p>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <div><button className="btn primary" onClick={download}><I name="Download" size={16}/>Export workspace</button></div>
    </section>
    <aside className="panel rms-settings-pad">
      <h3>Server backups</h3>
      <p className="muted">On a self-hosted server, admins can back up the SQLite database on demand or on a schedule and choose how many copies to keep.</p>
    </aside>
  </div>;
}

function Backups() {
  const { settings, backups } = useApp();
  const { pending, error, save } = useSave();
  const [hours, setHours] = useState(String(settings.intervalHours));
  const [keep, setKeep] = useState(String(settings.retention));
  const changed = Number(hours) !== settings.intervalHours || Number(keep) !== settings.retention;
  function submit(e) {
    e.preventDefault();
    save('settings', { intervalHours: Number(hours), retention: Number(keep) }, 'Backup settings saved');
  }
  return <div className="stack">
    <section className="panel rms-settings-pad stack">
      <div className="rms-settings-bar">
        <div><h2>Database backups</h2><p className="muted">
          {settings.lastBackup ? 'Last backup · ' + dateTime(settings.lastBackup) : 'No backups recorded'}
        </p></div>
        <button className="btn primary" disabled={!!pending || changed}
          onClick={() => save('backup', {}, 'Database backed up')}>
          <I name="DatabaseBackup" size={16}/>{pending === 'backup' ? 'Backing up…' : 'Back up now'}
        </button>
      </div>
      <form onSubmit={submit} className="rms-schedule">
        <Field label="Interval in hours" hint="Use 0 to turn off automatic backups.">
          <input type="number" required min={0} max={8760} value={hours} onChange={e => setHours(e.target.value)}/>
        </Field>
        <Field label="Copies to keep" hint="Older copies are removed after a successful backup.">
          <input type="number" required min={1} max={365} value={keep} onChange={e => setKeep(e.target.value)}/>
        </Field>
        <button className="btn" disabled={!!pending || !changed}>{pending === 'settings' ? 'Saving…' : 'Save schedule'}</button>
      </form>
      {error && <div className="error" role="alert">{error}</div>}
    </section>
    <section className="panel">
      <div className="rms-settings-pad"><h3>Server files</h3>
        <p className="muted">Each copy contains all projects and accounts. Restore from the server command line using the operations guide.</p>
      </div>
      {backups.map(copy => <div key={copy.name} className="rms-backup-row">
        <span className="row"><I name="HardDrive" size={16}/>{copy.name}</span>
        <span className="muted">{dateTime(copy.createdAt)}</span>
        <span className="muted">{Math.ceil(copy.size / 1024).toLocaleString()} KB</span>
      </div>)}
    </section>
  </div>;
}

function Integrations() {
  const { state, project } = useApp();
  const example = state.requirements.find(req => req.projectId === project?.id)?.id || (project?.prefix || 'ATL') + '-001';
  return <section className="panel">
    <div className="rms-settings-pad">
      <h2>Planned integrations</h2>
      <p className="muted">No external connections are active. RMS keeps all project data here.</p>
    </div>
    <div className="rms-integration">
      <span className="rms-service-icon"><I name="GitMerge" size={20}/></span>
      <div><h3>GitLab</h3>
        <p className="muted">Link issues and merge requests to a requirement when a label or description mentions its ID, such as <code>{example}</code>.</p>
      </div>
    </div>
    <div className="rms-integration">
      <span className="rms-service-icon"><I name="ListChecks" size={20}/></span>
      <div><h3>ClickUp</h3>
        <p className="muted">Show related tasks and their status alongside the requirement using a custom field for the requirement ID.</p>
      </div>
    </div>
  </section>;
}
