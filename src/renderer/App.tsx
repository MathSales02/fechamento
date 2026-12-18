import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ClipboardList, LayoutDashboard, Plus, PlusCircle, Settings } from 'lucide-react';
import type { Appearance, Option, Sale } from '../shared/types';
import { api, errorMessage } from './api';
import { Toast, ToastState } from './components/ui';
import { UpdateBanner, UpdateSideStatus, useUpdateStatus } from './components/UpdateBanner';
import Dashboard from './pages/Dashboard';
import SaleForm from './pages/SaleForm';
import SalesList from './pages/SalesList';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import logo from './assets/logo.png';
import { BRAND } from '../shared/brand';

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
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
}

const SOLID: Appearance = { mode: 'solid', dim: 45, image: null, acrylicSupported: false };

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
  const [appearance, setAppearance] = useState<Appearance>(SOLID);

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
    api.appearance().then(setAppearance).catch(() => undefined);
  }, []);
  useEffect(() => {
    // O modo vai no <html> para o CSS trocar de materiais; o escurecimento vira variável.
    const root = document.documentElement;
    root.dataset.wp = appearance.mode;
    root.style.setProperty('--wp-dim', String(appearance.dim / 100));
  }, [appearance]);
  useEffect(() => {
    api.appInfo().then((i) => setAppVersion(i.version)).catch(() => undefined);
  }, []);

  const go = (t: Tab) => {
    if (t !== 'new') setEditing(null);
    setTab(t);
  };
  const ctx: Ctx = { lookups, version, changed, notify, fail, go, edit: (s) => { setEditing(s); setTab('new'); }, appearance, setAppearance };
  const title = editing && tab === 'new' ? 'Editar venda' : NAV.find((n) => n[0] === tab)?.[1];
  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="shell">
      {appearance.mode === 'image' && appearance.image && (
        <div className="wallpaper" aria-hidden style={{ backgroundImage: `url("${appearance.image}")` }} />
      )}
      <aside className="sidebar">
        <div className="brand">
          <img className="brandLogo" src={logo} alt="" />
          <div><b>{BRAND.name}</b><small>Fechamento de vendas</small></div>
        </div>
        <nav>
          {NAV.map(([id, label, Icon]) => (
            <button key={id} className={tab === id ? 'nav active' : 'nav'} onClick={() => go(id)}>
              <Icon size={16} strokeWidth={1.75} />{label}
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
          <div>
            <h1>{title}</h1>
            <p className="today">{today.charAt(0).toUpperCase() + today.slice(1)}</p>
          </div>
          {tab !== 'new' && (
            <button className="primary" onClick={() => go('new')}><Plus size={16} strokeWidth={1.75} /> Registrar venda</button>
          )}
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
        <footer>Seus dados ficam neste computador, no banco local do aplicativo</footer>
      </main>
    </div>
  );
}
