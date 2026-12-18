import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { BackupInfo } from '../../shared/types';
import { localDate } from '../../shared/format';
import { SCHEMA_VERSION } from './migrations';
import { UserError } from './repository';

const REQUIRED_TABLES = ['suppliers', 'categories', 'sales'];

/** Cópia consistente do banco em uso (API de backup do SQLite, segura com WAL). */
export async function createBackup(db: Database.Database, dest: string): Promise<string> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.partial`;
  await db.backup(tmp);
  // O backup herda o modo WAL; converte para arquivo único (sem -wal/-shm) e portátil.
  const out = new Database(tmp);
  out.pragma('journal_mode = DELETE');
  out.close();
  validateBackupFile(tmp);
  for (const ext of ['-wal', '-shm']) fs.rmSync(tmp + ext, { force: true });
  fs.renameSync(tmp, dest);
  return dest;
}

/** Garante que o arquivo é um banco válido deste aplicativo. Lança UserError caso contrário. */
export function validateBackupFile(file: string): { schemaVersion: number; sales: number } {
  if (!fs.existsSync(file)) throw new UserError('Arquivo de backup não encontrado.');
  let src: Database.Database | undefined;
  try {
    src = new Database(file, { readonly: true, fileMustExist: true });
    const integrity = src.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new UserError('O arquivo de backup está corrompido.');
    const tables = (src.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as { name: string }[]).map((t) => t.name);
    if (!REQUIRED_TABLES.every((t) => tables.includes(t))) throw new UserError('O arquivo selecionado não é um backup do Fechamento de Vendas.');
    const schemaVersion = src.pragma('user_version', { simple: true }) as number;
    if (schemaVersion > SCHEMA_VERSION) throw new UserError('Este backup foi criado por uma versão mais nova do aplicativo.');
    const { n } = src.prepare('SELECT COUNT(*) n FROM sales').get() as { n: number };
    return { schemaVersion, sales: n };
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('Não foi possível ler o arquivo: ele não é um banco SQLite válido.');
  } finally {
    src?.close();
  }
}

/**
 * Substitui o arquivo do banco pelo backup. A conexão principal DEVE estar fechada.
 * Remove os arquivos -wal/-shm antigos para não misturar dados.
 */
export function replaceDatabaseFile(backupFile: string, dbPath: string) {
  validateBackupFile(backupFile);
  const tmp = `${dbPath}.restoring`;
  fs.copyFileSync(backupFile, tmp);
  for (const ext of ['-wal', '-shm']) fs.rmSync(dbPath + ext, { force: true });
  fs.renameSync(tmp, dbPath);
}

export function listBackups(dir: string): BackupInfo[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sqlite'))
    .map((name) => {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      return { name, path: p, size: st.size, modified: st.mtime.toISOString() };
    })
    .sort((a, b) => b.modified.localeCompare(a.modified));
}

/** Backup automático diário (um por dia), mantendo apenas os `keep` mais recentes. */
export async function autoBackup(db: Database.Database, dir: string, keep = 30, now = new Date()): Promise<string | null> {
  const name = `auto-${localDate(now)}.sqlite`;
  const dest = path.join(dir, name);
  let created: string | null = null;
  if (!fs.existsSync(dest)) created = await createBackup(db, dest);
  const autos = listBackups(dir).filter((b) => b.name.startsWith('auto-')).sort((a, b) => b.name.localeCompare(a.name));
  for (const old of autos.slice(keep)) fs.rmSync(old.path, { force: true });
  return created;
}

export const timestamp = (d = new Date()) => `${localDate(d)}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
