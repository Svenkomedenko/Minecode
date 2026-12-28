import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PhysicsConfig } from '../shared/physics-config';

export const SHARED_DIR = fileURLToPath(new URL('../../../shared/', import.meta.url));

export const testConfig = JSON.parse(readFileSync(`${SHARED_DIR}fizika.json`, 'utf8')) as PhysicsConfig;
