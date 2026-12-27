export type FlowOption = {
  id: string;
  label: string;
  hint?: string;
  caption?: string;
  source?: string;
  disabled?: boolean;
  next?: string;
};

export type OwnerStep = {
  what?: string;
  caution?: string;
  source?: string;
  steps?: string[];
  watch?: string;
  stop?: string;
  undo?: string;
  locked?: string;
};

export type FlowNode = {
  section?: string;
  title?: string;
  body?: string;
  caution?: string;
  options: FlowOption[];
  noticePrompt?: string | null;
  ackLabel?: string | null;
  warrantyPrompt?: boolean;
  step?: OwnerStep | null;
};

export type FlowResult = {
  title: string;
  tier: string;
  urgency?: string;
  explanation?: string;
  actions?: string[];
  avoid?: string;
  body?: string;
  footer?: string;
  source?: string;
  locked?: string;
  outcome?: string;
  continueTo?: string | null;
  nextAction?: { label: string; next: string } | null;
  drainLinks?: { id: string; label: string }[];
  exits?: FlowOption[];
  script?: { text: string }[];
  disposal?: { text: string }[];
  actionsFirst?: boolean;
};

export type SessionState = {
  node: string | null;
  result: string | null;
  mode: 'real' | 'test';
  product: string;
  consent: boolean;
  safetyCleared: boolean;
  answers: { node: string; choice: string; label?: string }[];
  tsModel?: string | null;
  stopping?: boolean;
};

export type SystemChoice = {
  id: string;
  label: string;
  hint?: string;
};

export type SystemGroup = {
  id: string;
  title: string;
  choices: SystemChoice[];
};

export type FlowEngine = {
  create: (seed?: string, mode?: string) => SessionState;
  answer: (state: SessionState, choice: string, meta?: Record<string, unknown>) => SessionState;
  selectSystem: (state: SessionState, id: string, meta?: Record<string, unknown>) => SessionState;
  systemMenu: () => SystemGroup[];
  viewNode: (id: string, state: SessionState) => FlowNode | null;
  presentResult: (state: SessionState) => FlowResult | null;
  summary: (state: SessionState, extra?: Record<string, string>) => string;
  stop: (state: SessionState) => SessionState;
  resume: (state: SessionState) => SessionState;
  followResult: (state: SessionState, choice: string) => SessionState;
  followDrain: (state: SessionState, which: string) => SessionState;
  acknowledgeStep: (state: SessionState) => SessionState;
  normalizeSession: (state: SessionState) => SessionState;
  renderTsPanel: (modelKey: string | null | undefined, nodeId: string, opts?: { state?: SessionState }) => { text?: string; steps?: string[] };
  tsTellPro?: string[];
  tsLc?: { lc1?: string };
  nodes: Record<string, FlowNode>;
  results: Record<string, FlowResult>;
};

export type HistoryAction =
  | { kind: 'answer'; choice: string }
  | { kind: 'system'; id: string }
  | { kind: 'ack' }
  | { kind: 'stop' }
  | { kind: 'resume' }
  | { kind: 'follow'; choice: string }
  | { kind: 'drain'; which: string }
  | { kind: 'next'; node: string };
