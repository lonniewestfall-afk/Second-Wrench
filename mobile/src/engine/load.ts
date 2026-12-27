import { APP_CONFIG } from './config';
import type { FlowEngine } from './types';

declare const global: typeof globalThis & { SW_CONFIG?: typeof APP_CONFIG };

function installConfig() {
  const target = globalThis as typeof globalThis & { SW_CONFIG?: typeof APP_CONFIG };
  target.SW_CONFIG = APP_CONFIG;
}

let cached: FlowEngine | null = null;

export function loadEngine(): FlowEngine {
  if (cached) return cached;
  installConfig();
  // CommonJS diagnostic engine copied from the website at build time.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cached = require('../../vendor/assets/flow.js') as FlowEngine;
  return cached;
}
