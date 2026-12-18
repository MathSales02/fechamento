import { FormEvent, useEffect, useState } from 'react';
import { Check, DatabaseBackup, Download, FolderOpen, Pencil, RefreshCw, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { installNow, useUpdateStatus } from '../components/UpdateBanner';
import type { AppInfo, BackupInfo, Option } from '../../shared/types';
import { api } from '../api';
import type { Ctx } from '../App';

type Kind = 'supplier' | 'category';

function LookupPanel({ ctx, kind, items }: { ctx: Ctx; kind: Kind; items: Option[] }) {
  const [name, setName] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const isSup = kind === 'supplier';
  const fns = isSup
    ? { add: api.addSupplier, update: api.updateSupplier, del: api.deleteSupplier }
    : { add: api.addCategory, update: api.updateCategory, del: api.deleteCategory };

  const act = async (fn: () => Promise<void>, ok?: string) => {
    try { await fn(); ctx.changed(); if (ok) ctx.notify(ok); return true; } catch (e) { ctx.fail(e); return false; }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await act(() => fns.add(name), isSup ? 'Fornecedor adicionado.' : 'Categoria adicionada.')) setName('');
  };
  const saveEdit = async () => {
    if (editId && (await act(() => fns.update(editId, { name: editName }), 'Nome atualizado.'))) setEditId(null);
  };

  return (
    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>{isSup ? 'Fornecedores' : 'Tipos de item'}</h3>
          <p>{isSup ? 'Para quem o valor das vendas é repassado.' : 'Categorias independentes dos fornecedores.'} Itens inativos não aparecem em novas vendas, mas continuam nos relatórios.</p>
        </div>
      </div>
      {items.map((o) => (
        <div className={`settingRow ${o.active ? '' : 'inactive'}`} key={o.id}>
          {editId === o.id ? (
            <form className="inlineEdit" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
              <input autoFocus value={editName} maxLength={80} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEditId(null)} />
              <button className="iconBtn ok" title="Salvar"><Check size={15} /></button>
              <button type="button" className="iconBtn" title="Cancelar" onClick={() => setEditId(null)}><X size={15} /></button>
            </form>
          ) : (
            <>
              <span>{o.name}<small>{o.sales_count} lançamento(s)</small></span>
              <div className="rowActions">
                <button className={`pill toggle ${o.active ? 'on' : ''}`} title="Clique para ativar/desativar" onClick={() => act(() => fns.update(o.id, { active: !o.active }))}>
                  {o.active ? (isSup ? 'Ativo' : 'Ativa') : isSup ? 'Inativo' : 'Inativa'}
                </button>
                <button className="iconBtn" title="Renomear" onClick={() => { setEditId(o.id); setEditName(o.name); }}><Pencil size={14} /></button>
                <button
                  className="iconBtn danger"
                  title={o.sales_count ? 'Possui lançamentos: desative em vez de excluir' : 'Excluir'}
                  disabled={!!o.sales_count}
                  onClick={() => window.confirm(`Excluir "${o.name}"?`) && act(() => fns.del(o.id), 'Cadastro excluído.')}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      <form className="inlineAdd" onSubmit={add}>
        <input placeholder={isSup ? 'Novo fornecedor' : 'Nova categoria'} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="secondary" disabled={!name.trim()}>Adicionar</button>
      </form>
    </section>
  );
}

const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function BackupPanel({ ctx }: { ctx: Ctx }) {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const load = () => {
    api.listBackups().then(setBackups).catch(ctx.fail);
    api.appInfo().then(setInfo).catch(ctx.fail);
  };
  useEffect(load, [ctx.version]);

  return (
    <section className="panel backupPanel">
      <div className="panelHead">
        <div><h3>Backup e restauração</h3><p>Um backup automático é feito a cada dia em que o aplicativo é aberto (últimos 30 dias). Guarde cópias manuais em um pendrive ou nuvem.</p></div>
        <DatabaseBackup className="accent" />
      </div>
      <div className="backupActions">
        <button className="primary" onClick={async () => { try { const p = await api.backup(); if (p) { ctx.notify('Backup salvo com sucesso.'); load(); } } catch (e) { ctx.fail(e); } }}><Download size={16} /> Exportar backup</button>
        <button className="secondary" onClick={async () => { try { await api.restore(); } catch (e) { ctx.fail(e); } }}><Upload size={16} /> Restaurar de um arquivo…</button>
        <button className="secondary" onClick={() => api.openDataFolder().catch(ctx.fail)}><FolderOpen size={16} /> Abrir pasta de backups</button>
      </div>
      <h4>Backups salvos neste computador</h4>
      {backups.length ? (
        <div className="tableWrap">
          <table>
            <thead><tr><th>ARQUIVO</th><th>DATA</th><th className="r">TAMANHO</th><th /></tr></thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.path}>
                  <td>{b.name}</td>
                  <td>{new Date(b.modified).toLocaleString('pt-BR')}</td>
                  <td className="r">{fmtSize(b.size)}</td>
                  <td className="actions"><button className="textBtn" onClick={async () => { try { await api.restoreFrom(b.path); } catch (e) { ctx.fail(e); } }}><RotateCcw size={13} /> Restaurar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">Nenhum backup ainda.</div>
      )}
      {info && (
        <div className="appInfo">
          <span>Banco de dados: <code>{info.dbPath}</code></span>
          <span>Versão {info.version} · schema v{info.schemaVersion}</span>
        </div>
      )}
    </section>
  );
}

function UpdatePanel({ ctx }: { ctx: Ctx }) {
  const status = useUpdateStatus();
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.appInfo().then((i) => setVersion(i.version)).catch(() => undefined); }, []);
  const text: Record<string, string> = {
    disabled: status.message || 'Atualização automática disponível apenas no aplicativo instalado.',
    idle: 'O aplicativo verifica novas versões automaticamente ao abrir e a cada 4 horas.',
    checking: 'Verificando atualizações…',
    'up-to-date': 'Você está usando a versão mais recente.',
    downloading: `Baixando a versão ${status.version ?? ''}… ${status.percent ?? 0}%`,
    downloaded: `A versão ${status.version} está pronta para instalar.`,
    error: status.message || 'Não foi possível verificar atualizações.',
  };
  const check = async () => {
    setBusy(true);
    try { await api.checkForUpdates(); } catch (e) { ctx.fail(e); } finally { setBusy(false); }
  };
  return (
    <section className="panel updatePanel">
      <div className="panelHead">
        <div><h3>Atualizações</h3><p>Versão instalada: <b>{version}</b>. As novas versões são baixadas do GitHub quando houver internet; sem internet o aplicativo funciona normalmente.</p></div>
        <Sparkles className="accent" />
      </div>
      <div className={`updateState ${status.state}`}>
        {status.state === 'downloading' && <div className="progress"><i style={{ width: `${status.percent ?? 0}%` }} /></div>}
        <span>{text[status.state]}</span>
      </div>
      <div className="backupActions">
        {status.state === 'downloaded' ? (
          <button className="primary" onClick={installNow}><RefreshCw size={16} /> Reiniciar e atualizar</button>
        ) : (
          <button className="secondary" disabled={busy || status.state === 'disabled' || status.state === 'checking' || status.state === 'downloading'} onClick={check}>
            <RefreshCw size={16} /> Verificar atualizações
          </button>
        )}
      </div>
    </section>
  );
}

export default function SettingsPage({ ctx }: { ctx: Ctx }) {
  return (
    <div className="settingsGrid">
      <LookupPanel ctx={ctx} kind="supplier" items={ctx.lookups.suppliers} />
      <LookupPanel ctx={ctx} kind="category" items={ctx.lookups.categories} />
      <BackupPanel ctx={ctx} />
      <UpdatePanel ctx={ctx} />
    </div>
  );
}
