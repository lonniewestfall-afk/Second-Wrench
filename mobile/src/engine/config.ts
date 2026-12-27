import synced from '../../vendor/config.json';

export const APP_CONFIG = Object.freeze({
  ...synced,
  advancedRepairsEnabled: false,
  catalogEnabled: false,
  referralEnabled: false,
  aiChatEnabled: false,
  aiThermostatEnabled: false,
  mirrorsEnabled: false,
  stageLatchStepsEnabled: false
});

export const LIVE_LINKS = {
  home: 'https://secondwrench.co/',
  terms: 'https://secondwrench.co/#/terms',
  privacy: 'https://secondwrench.co/#/privacy',
  safety: 'https://secondwrench.co/#/safety',
  disclosures: 'https://secondwrench.co/#/disclosures',
  sources: 'https://secondwrench.co/#/sources',
  about: 'https://secondwrench.co/#/about'
} as const;
