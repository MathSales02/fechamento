import { safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PlatformId } from '../../shared/convenios/types';
import type { Credentials } from './providers/types';

/**
 * Cofre das credenciais das integrações.
 * - Criptografado com o safeStorage do Electron (no Windows, a proteção de dados do usuário, DPAPI).
 * - Arquivo próprio, FORA do banco: credenciais não vão junto nos backups de vendas e check-ins.
 * - Só o processo principal lê; a interface recebe apenas "tem ou não tem credencial".
 */
let file = '';

export function initCredentials(dataDir: string) {
  file = path.join(dataDir, 'credenciais-convenios.bin');
}

function readAll(): Partial<Record<PlatformId, Credentials>> {
  if (!file || !fs.existsSync(file) || !safeStorage.isEncryptionAvailable()) return {};
  try {
    return JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
  } catch {
    return {};
  }
}

export const hasCredentials = (platformId: PlatformId): boolean => !!readAll()[platformId];

export const getCredentials = (platformId: PlatformId): Credentials | null => readAll()[platformId] ?? null;

export function setCredentials(platformId: PlatformId, creds: Credentials | null) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('A criptografia do sistema não está disponível; as credenciais não foram salvas.');
  const all = readAll();
  if (creds) all[platformId] = creds;
  else delete all[platformId];
  const tmp = file + '.partial';
  fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(all)));
  fs.renameSync(tmp, file);
}
