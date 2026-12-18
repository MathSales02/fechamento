import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ClipboardList, LayoutDashboard, PlusCircle, Settings } from 'lucide-react';
import type { Option, Sale } from '../shared/types';
import { api, errorMessage } from './api';
import { Toast, ToastState } from './components/ui';
import { UpdateBanner, UpdateSideStatus, useUpdateStatus } from './components/UpdateBanner';
import Dashboard from './pages/Dashboard';
import SaleForm from './pages/SaleForm';
import SalesList from './pages/SalesList';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';

export type Tab = 'dashboard' | 'new' | 'sales' | 'report' | 'settings';
export type Lookups = { suppliers: Option[]; categories: Option[] };

/** Contexto comum passado às páginas. */
export interface Ctx {
  lookups: Lookups;
  version: number; // incrementa a cada alteração de dados para recarregar as telas
  changed: () => void;
  notify: (text: string, kind?: 'success' | 'error') => void;
  fail: (err: unknown) => void;
  go: (tab: Tab) => void;
  edit: (sale: Sale) => void;
}

const NAV = [
  ['dashboard', 'Visão geral', LayoutDashboard],
  ['new', 'Nova venda', PlusCircle],
  ['sales', 'Lançamentos', ClipboardList],
  ['report', 'Relatórios', CalendarDays],
  ['settings', 'Cadastros e backup', Settings],
] as const;

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [lookups, setLookups] = useState<Lookups>({ suppliers: [], categories: [] });
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<ToastState>(null);
  const [editing, setEditing] = useState<Sale | null>(null);
  const [appVersion, setAppVersion] = useState('');
  const timer = useRef<number>();
  const update = useUpdateStatus();

  const notify = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    setToast({ text, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 7000 : 3500);
  }, []);
  const fail = useCallback((err: unknown) => notify(errorMessage(err), 'error'), [notify]);
  const changed = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    api.lookups().then(setLookups).catch(fail);
  }, [version, fail]);
  useEffect(() => {
    api.appInfo().then((i) => setAppVersion(i.version)).catch(() => undefined);
  }, []);

  const go = (t: Tab) => {
    if (t !== 'new') setEditing(null);
    setTab(t);
  };
  const ctx: Ctx = { lookups, version, changed, notify, fail, go, edit: (s) => { setEditing(s); setTab('new'); } };
  const title = editing && tab === 'new' ? 'Editar venda' : NAV.find((n) => n[0] === tab)?.[1];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandIcon">FV</div>
          <div><b>Fechamento</b><small>CONTROLE DE VENDAS</small></div>
        </div>
        <nav>
          {NAV.map(([id, label, Icon]) => (
            <button key={id} className={tab === id ? 'nav active' : 'nav'} onClick={() => go(id)}>
              <Icon size={18} />{label}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          <UpdateSideStatus status={update} />
          <div className="offline"><span /> Banco local ativo</div>
          <small>Versão {appVersion}</small>
        </div>
      </aside>
      <main className="main">
        <header>
          <div><div className="eyebrow">PAINEL DE CONTROLE</div><h1>{title}</h1></div>
          <div className="headerRight">
            <span className="dateTag"><CalendarDays size={15} />{new Date().toLocaleDateString('pt-BR')}</span>
          </div>
        </header>
        <Toast toast={toast} onClose={() => setToast(null)} />
        <UpdateBanner status={update} />
        {tab === 'dashboard' && <Dashboard ctx={ctx} />}
        {tab === 'new' && (
          <SaleForm
            key={editing?.id ?? 'new'}
            ctx={ctx}
            editing={editing}
            onDone={() => { if (editing) { setEditing(null); setTab('sales'); } }}
          />
        )}
        {tab === 'sales' && <SalesList ctx={ctx} />}
        {tab === 'report' && <Reports ctx={ctx} />}
        {tab === 'settings' && <SettingsPage ctx={ctx} />}
        <footer>Fechamento de Vendas <span>•</span> Seus dados ficam armazenados neste computador.</footer>
      </main>
    </div>
  );
}
