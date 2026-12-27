import { APP_CONFIG } from './config';
import { loadEngine } from './load';
import type { FlowNode, FlowResult, HistoryAction, SessionState, SystemGroup } from './types';

const CONSENT_META = {
  agreed: true,
  termsVersion: APP_CONFIG.termsVersion,
  privacyVersion: APP_CONFIG.privacyVersion
};

export type CheckSession = {
  mode: 'real' | 'test';
  pendingSystem: string;
  history: HistoryAction[];
  state: SessionState;
};

export function startSession(mode: 'real' | 'test' = 'real', pendingSystem = ''): CheckSession {
  const engine = loadEngine();
  return {
    mode,
    pendingSystem,
    history: [],
    state: engine.create('', mode)
  };
}

function applyAction(state: SessionState, action: HistoryAction): SessionState {
  const engine = loadEngine();
  if (action.kind === 'answer') {
    const meta = action.choice === 'agree_18_terms' ? CONSENT_META : {};
    return engine.answer(state, action.choice, meta);
  }
  if (action.kind === 'system') return engine.selectSystem(state, action.id);
  if (action.kind === 'ack') return engine.acknowledgeStep(state);
  if (action.kind === 'stop') return engine.stop(state);
  if (action.kind === 'resume') return engine.resume(state);
  if (action.kind === 'follow') return engine.followResult(state, action.choice);
  if (action.kind === 'drain') return engine.followDrain(state, action.which);
  if (action.kind === 'next') {
    if (!engine.nodes[action.node]) throw new Error('That step is not part of this check.');
    state.result = null;
    state.node = action.node;
    return state;
  }
  return state;
}

export function replay(mode: 'real' | 'test', history: HistoryAction[], pendingSystem = ''): CheckSession {
  const engine = loadEngine();
  const state = engine.create('', mode);
  for (const action of history) applyAction(state, action);
  engine.normalizeSession(state);
  return { mode, pendingSystem, history: history.slice(), state };
}

export function pushAction(session: CheckSession, action: HistoryAction): CheckSession {
  const history = session.history.concat(action);
  return replay(session.mode, history, session.pendingSystem);
}

export function goBack(session: CheckSession): CheckSession | null {
  if (!session.history.length) return null;
  return replay(session.mode, session.history.slice(0, -1), session.pendingSystem);
}

export function currentNode(session: CheckSession): FlowNode | null {
  const engine = loadEngine();
  if (!session.state.node) return null;
  return engine.viewNode(session.state.node, session.state);
}

export function currentResult(session: CheckSession): FlowResult | null {
  const engine = loadEngine();
  if (!session.state.result) return null;
  return engine.presentResult(session.state);
}

export function systemMenu(): SystemGroup[] {
  return loadEngine().systemMenu();
}

export function serviceNote(session: CheckSession, extra: Record<string, string> = {}): string {
  return loadEngine().summary(session.state, extra);
}

export function thermostatPanel(session: CheckSession): string {
  const engine = loadEngine();
  const node = currentNode(session);
  if (!node || session.state.product !== 'ts' || !session.state.node) return '';
  if (!/\{step panel:/.test(String(node.body || ''))) return '';
  const panel = engine.renderTsPanel(session.state.tsModel, session.state.node, { state: session.state });
  return String(panel && panel.text ? panel.text : '').trim();
}

export function visibleBody(node: FlowNode | null): string {
  return String(node && node.body ? node.body : '')
    .replace(/\n*\{step panel:[^}]+\}\s*/g, '\n\n')
    .trim();
}

export function isHazardChoice(id: string): boolean {
  return (
    id === 'hazard_now' ||
    /^hazard_/.test(id) ||
    id === 'cold_exposure_risk' ||
    id === 'hot_water_or_steam' ||
    id === 'water_steam_release' ||
    id === 'bang_or_puffback' ||
    id === 'steam_glass_empty' ||
    id === 'soot_scorch_flame' ||
    id === 'pressure_at_relief' ||
    id === 'co_yes'
  );
}

export function isUrgentResult(result: FlowResult | null): boolean {
  return !!result && (result.tier === 'Emergency' || result.tier === 'Stop / professional');
}
