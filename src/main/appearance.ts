import { BrowserWindow, nativeImage } from 'electron';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import type { Appearance, AppearanceMode } from '../shared/types';

/**
 * Aparência da janela: fundo sólido, imagem escolhida pelo usuário ou material Acrylic do Windows 11
 * (mostra a área de trabalho desfocada atrás do app). Fica num JSON separado do banco de dados,
 * porque é preferência deste computador e não deve ir junto nos backups de vendas.
 */
interface Stored {
  mode: AppearanceMode;
  dim: number;
}

const SOLID_BG = '#141415';
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_WIDTH = 2560;
const DEFAULT: Stored = { mode: 'solid', dim: 45 };

let dir = '';
const settingsFile = () => path.join(dir, 'aparencia.json');
const wallpaperFile = () => path.join(dir, 'tela-de-fundo.jpg');

export class AppearanceError extends Error {}

export function initAppearance(dataDir: string) {
  dir = dataDir;
}

/** Acrylic só existe no Windows 11 22H2 (build 22621) ou mais recente. */
export function acrylicSupported(): boolean {
  if (process.platform !== 'win32') return false;
  const build = Number(os.release().split('.')[2]);
  return Number.isFinite(build) && build >= 22621;
}

function read(): Stored {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    const mode: AppearanceMode = ['solid', 'image', 'acrylic'].includes(raw.mode) ? raw.mode : 'solid';
    const dim = Number.isFinite(raw.dim) ? Math.min(85, Math.max(0, Math.round(raw.dim))) : DEFAULT.dim;
    return { mode, dim };
  } catch {
    return { ...DEFAULT };
  }
}

function write(s: Stored) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2), 'utf8');
}

/** Modo efetivo: cai para sólido se a imagem sumiu ou se o Windows não suporta Acrylic. */
function effectiveMode(s: Stored): AppearanceMode {
  if (s.mode === 'image' && !fs.existsSync(wallpaperFile())) return 'solid';
  if (s.mode === 'acrylic' && !acrylicSupported()) return 'solid';
  return s.mode;
}

export function getAppearance(): Appearance {
  const s = read();
  const hasImage = fs.existsSync(wallpaperFile());
  return {
    mode: effectiveMode(s),
    dim: s.dim,
    image: hasImage ? 'data:image/jpeg;base64,' + fs.readFileSync(wallpaperFile()).toString('base64') : null,
    acrylicSupported: acrylicSupported(),
  };
}

/** Opções do BrowserWindow na criação, para a janela já nascer com o material certo. */
export function windowBackground(): { backgroundColor: string; backgroundMaterial?: 'acrylic' } {
  return effectiveMode(read()) === 'acrylic' ? { backgroundColor: '#00000000', backgroundMaterial: 'acrylic' } : { backgroundColor: SOLID_BG };
}

/** Aplica o material na janela aberta (troca de modo sem reiniciar). */
export function applyToWindow(win: BrowserWindow | null) {
  if (!win || win.isDestroyed() || !acrylicSupported()) return;
  if (effectiveMode(read()) === 'acrylic') {
    win.setBackgroundColor('#00000000');
    win.setBackgroundMaterial('acrylic');
  } else {
    win.setBackgroundMaterial('none');
    win.setBackgroundColor(SOLID_BG);
  }
}

export function setAppearance(patch: { mode?: AppearanceMode; dim?: number }): Appearance {
  const s = read();
  if (patch.mode !== undefined) {
    if (!['solid', 'image', 'acrylic'].includes(patch.mode)) throw new AppearanceError('Modo de aparência inválido.');
    if (patch.mode === 'acrylic' && !acrylicSupported()) throw new AppearanceError('O fundo transparente precisa do Windows 11 (versão 22H2 ou mais recente).');
    if (patch.mode === 'image' && !fs.existsSync(wallpaperFile())) throw new AppearanceError('Escolha uma imagem primeiro.');
    s.mode = patch.mode;
  }
  if (patch.dim !== undefined) {
    const dim = Number(patch.dim);
    if (!Number.isFinite(dim)) throw new AppearanceError('Valor de escurecimento inválido.');
    s.dim = Math.min(85, Math.max(0, Math.round(dim)));
  }
  write(s);
  return getAppearance();
}

/** Copia a imagem escolhida, reduzida para no máximo 2560 px de largura e convertida em JPEG. */
export function importWallpaper(source: string): Appearance {
  const stat = fs.statSync(source);
  if (stat.size > MAX_SOURCE_BYTES) throw new AppearanceError('A imagem é muito grande (máximo de 25 MB).');
  let img = nativeImage.createFromPath(source);
  if (img.isEmpty()) throw new AppearanceError('Não foi possível abrir essa imagem. Use um arquivo JPG ou PNG.');
  if (img.getSize().width > MAX_WIDTH) img = img.resize({ width: MAX_WIDTH, quality: 'best' });
  fs.mkdirSync(dir, { recursive: true });
  const tmp = wallpaperFile() + '.partial';
  fs.writeFileSync(tmp, img.toJPEG(88));
  fs.renameSync(tmp, wallpaperFile());
  const s = read();
  s.mode = 'image';
  write(s);
  return getAppearance();
}

export function removeWallpaper(): Appearance {
  fs.rmSync(wallpaperFile(), { force: true });
  const s = read();
  if (s.mode === 'image') s.mode = 'solid';
  write(s);
  return getAppearance();
}
