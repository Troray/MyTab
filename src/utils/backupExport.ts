import type { ProfileId } from '../types';

export interface BackupExportOptions {
  profiles: ProfileId[];
  includeCredentials: boolean;
}

export function buildBackupExportOptions(
  exportNormal: boolean,
  exportPrivate: boolean,
  includeCredentials: boolean
): BackupExportOptions | null {
  const profiles: ProfileId[] = [];
  if (exportNormal) profiles.push('normal');
  if (exportPrivate) profiles.push('private');

  if (profiles.length === 0) return null;
  return { profiles, includeCredentials };
}
