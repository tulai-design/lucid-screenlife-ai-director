import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_NAME } from '../src/branding.ts';

export function directorConfigDirectory(override = process.env.DIRECTOR_AI_CONFIG_DIR?.trim()) {
  if (override) return resolve(override);

  const directory = join(homedir(), '.config', APP_NAME);
  const previous = join(homedir(), '.config', 'screenlife-ai-director');
  return !existsSync(directory) && existsSync(previous) ? previous : directory;
}
