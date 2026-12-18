import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { UpdateStatus } from '../../shared/types';
import { api } from '../api';

/** Estado de atualização compartilhado (atualizado por eventos do processo principal). */
export function useUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' });
  useEffect(() => {
    api.updateStatus().then(setStatus).catch(() => undefined);
    return api.onUpdateStatus(setStatus);
  }, []);
  return status;
}

export async function installNow() {
  if (window.confirm('O aplicativo será fechado, atualizado e aberto novamente. Um backup dos dados é feito antes.\n\nAtualizar agora?')) {
    await api.installUpdate();
  }
}

/** Faixa exibida no topo quando há uma nova versão pronta para instalar. */
export function UpdateBanner({ status }: { status: UpdateStatus }) {
  if (status.state !== 'downloaded') return null;
  return (
    <div className="updateBanner">
      <div>
        <b>Nova versão {status.version} disponível</b>
        <span>Já baixada. Seus dados são preservados</span>
      </div>
      <button className="primary" onClick={installNow}><RefreshCw size={16} strokeWidth={1.75} /> Reiniciar e atualizar</button>
    </div>
  );
}

/** Indicador discreto na barra lateral. */
export function UpdateSideStatus({ status }: { status: UpdateStatus }) {
  if (status.state === 'downloading')
    return <div className="sideUpdate"><Download size={16} strokeWidth={1.75} /> Baixando atualização {status.percent ?? 0}%</div>;
  if (status.state === 'downloaded')
    return <button className="sideUpdate ready" onClick={installNow}><RefreshCw size={16} strokeWidth={1.75} /> Atualizar para {status.version}</button>;
  return null;
}
