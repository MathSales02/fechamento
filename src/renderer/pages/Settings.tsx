import { FormEvent, useEffect, useState } from 'react';
import { Check, Download, FolderOpen, ImagePlus, Pencil, RefreshCw, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { installNow, useUpdateStatus } from '../components/UpdateBanner';
import type { AppearanceMode, AppInfo, BackupInfo, Option } from '../../shared/types';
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
    if (await act(() => fns.add(name), isSup ? 'Fornecedor adicionado' : 'Categoria adicionada')) setName('');
  };
  const saveEdit = async () => {
    if (editId && (await act(() => fns.update(editId, { name: editName }), 'Nome atualizado'))) setEditId(null);
  };

  return (
    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>{isSup ? 'Fornecedores' : 'Tipos de item'}</h3>
          <p>{isSup ? 'Para quem o valor das vendas é repassado' : 'Independentes dos fornecedores'}. Inativos somem das novas vendas e continuam nos relatórios</p>
        </div>
      </div>
      {items.map((o) => (
        <div className={`settingRow ${o.active ? '' : 'inactive'}`} key={o.id}>
          {editId === o.id ? (
            <form className="inlineEdit" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
              <input autoFocus value={editName} maxLength={80} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEditId(null)} />
              <button className="iconBtn ok" title="Salvar"><Check size={16} strokeWidth={1.75} /></button>
              <button type="button" className="iconBtn" title="Cancelar" onClick={() => setEditId(null)}><X size={16} strokeWidth={1.75} /></button>
            </form>
          ) : (
            <>
              <span>{o.name}<small>{o.sales_count} {o.sales_count === 1 ? 'lançamento' : 'lançamentos'}</small></span>
              <div className="rowActions">
                <button className={`pill toggle ${o.active ? 'on' : ''}`} title="Clique para ativar/desativar" onClick={() => act(() => fns.update(o.id, { active: !o.active }))}>
                  {o.active ? (isSup ? 'Ativo' : 'Ativa') : isSup ? 'Inativo' : 'Inativa'}
                </button>
                <button className="iconBtn" title="Renomear" onClick={() => { setEditId(o.id); setEditName(o.name); }}><Pencil size={16} strokeWidth={1.75} /></button>
                <button
                  className="iconBtn danger"
                  title={o.sales_count ? 'Possui lançamentos: desative em vez de excluir' : 'Excluir'}
                  disabled={!!o.sales_count}
                  onClick={() => window.confirm(`Excluir "${o.name}"?`) && act(() => fns.del(o.id), 'Cadastro excluído')}
                >
                  <Trash2 size={16} strokeWidth={1.75} />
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
        <div><h3>Backup e restauração</h3><p>Um backup automático por dia de uso, guardado por 30 dias. Guarde também cópias num pendrive ou na nuvem</p></div>
        
      </div>
      <div className="backupActions">
        <button className="primary" onClick={async () => { try { const p = await api.backup(); if (p) { ctx.notify('Backup salvo'); load(); } } catch (e) { ctx.fail(e); } }}><Download size={16} strokeWidth={1.75} /> Exportar backup</button>
        <button className="secondary" onClick={async () => { try { await api.restore(); } catch (e) { ctx.fail(e); } }}><Upload size={16} strokeWidth={1.75} /> Restaurar de um arquivo…</button>
        <button className="secondary" onClick={() => api.openDataFolder().catch(ctx.fail)}><FolderOpen size={16} strokeWidth={1.75} /> Abrir pasta de backups</button>
      </div>
      <h4>Backups salvos neste computador</h4>
      {backups.length ? (
        <div className="tableWrap">
          <table>
            <thead><tr><th>Arquivo</th><th>Data</th><th className="r num">Tamanho</th><th /></tr></thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.path}>
                  <td>{b.name}</td>
                  <td className="num muted">{new Date(b.modified).toLocaleString('pt-BR')}</td>
                  <td className="r num">{fmtSize(b.size)}</td>
                  <td className="actions"><button className="textBtn" onClick={async () => { try { await api.restoreFrom(b.path); } catch (e) { ctx.fail(e); } }}><RotateCcw size={16} strokeWidth={1.75} /> Restaurar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">Nenhum backup ainda</div>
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
        <div><h3>Atualizações</h3><p>Versão instalada <span className="mono">{version}</span>. Novas versões chegam pelo GitHub quando há internet</p></div>
        
      </div>
      <div className={`updateState ${status.state}`}>
        {status.state === 'downloading' && <div className="progress"><i style={{ width: `${status.percent ?? 0}%` }} /></div>}
        <span>{text[status.state]}</span>
      </div>
      <div className="backupActions">
        {status.state === 'downloaded' ? (
          <button className="primary" onClick={installNow}><RefreshCw size={16} strokeWidth={1.75} /> Reiniciar e atualizar</button>
        ) : (
          <button className="secondary" disabled={busy || status.state === 'disabled' || status.state === 'checking' || status.state === 'downloading'} onClick={check}>
            <RefreshCw size={16} strokeWidth={1.75} /> Verificar atualizações
          </button>
        )}
      </div>
    </section>
  );
}

const MODES: [AppearanceMode, string][] = [
  ['solid', 'Sólido'],
  ['image', 'Imagem'],
  ['acrylic', 'Transparente'],
];

function AppearancePanel({ ctx }: { ctx: Ctx }) {
  const a = ctx.appearance;
  const [dim, setDim] = useState(a.dim);
  useEffect(() => setDim(a.dim), [a.dim]);

  const run = async (fn: () => Promise<typeof a | null>) => {
    try { const next = await fn(); if (next) ctx.setAppearance(next); } catch (e) { ctx.fail(e); }
  };
  const pick = (mode: AppearanceMode) => {
    if (mode === 'image' && !a.image) return run(api.chooseWallpaper);
    return run(() => api.setAppearance({ mode }));
  };
  const hint: Record<AppearanceMode, string> = {
    solid: 'Fundo grafite, sem transparência',
    image: 'Uma foto sua atrás do app, com menu e botões de vidro',
    acrylic: a.acrylicSupported
      ? 'A tela de fundo da área de trabalho aparece desfocada atrás do app'
      : 'Disponível no Windows 11 (versão 22H2 ou mais recente)',
  };

  return (
    <section className="panel appearancePanel">
      <div className="panelHead">
        <div>
          <h3>Aparência</h3>
          <p>{hint[a.mode]}</p>
        </div>
      </div>
      <div className="segmented">
        {MODES.map(([id, label]) => (
          <button
            key={id}
            className={a.mode === id ? 'active' : ''}
            disabled={id === 'acrylic' && !a.acrylicSupported}
            title={id === 'acrylic' && !a.acrylicSupported ? hint.acrylic : undefined}
            onClick={() => pick(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="wpRow">
        <div className="wpPreview" style={a.image ? { backgroundImage: `url("${a.image}")` } : undefined}>
          {!a.image && <span>Nenhuma imagem</span>}
        </div>
        <div className="wpControls">
          <div className="backupActions">
            <button className="secondary" onClick={() => run(api.chooseWallpaper)}>
              <ImagePlus size={16} strokeWidth={1.75} /> {a.image ? 'Trocar imagem' : 'Escolher imagem'}
            </button>
            {a.image && (
              <button className="textBtn" onClick={() => run(api.removeWallpaper)}>
                <Trash2 size={16} strokeWidth={1.75} /> Remover
              </button>
            )}
          </div>
          <label className="field">
            <span>Escurecer a imagem <em className="mono">{dim}%</em></span>
            <input
              type="range"
              min={0}
              max={85}
              step={5}
              value={dim}
              disabled={a.mode !== 'image'}
              onChange={(e) => {
                const v = Number(e.target.value);
                setDim(v);
                document.documentElement.style.setProperty('--wp-dim', String(v / 100));
              }}
              onPointerUp={() => run(() => api.setAppearance({ dim }))}
              onKeyUp={() => run(() => api.setAppearance({ dim }))}
            />
          </label>
        </div>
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
      <AppearancePanel ctx={ctx} />
    </div>
  );
}
