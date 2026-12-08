import type { Feature } from './types';

export const features: Feature[] = [
  { id: 'rc', title: 'RC Details', subtitle: 'Vehicle registration overview', icon: '🚘', tint: '#EAF1FF' },
  { id: 'challan', title: 'Challan', subtitle: 'Traffic challan lookup', icon: '🧾', tint: '#FFF1DB' },
  { id: 'fastag', title: 'FASTag', subtitle: 'Tag and recharge information', icon: '🏷️', tint: '#E4F7F3' },
  { id: 'insurance', title: 'Insurance', subtitle: 'Insurance guidance', icon: '🛡️', tint: '#ECE8FF' },
  { id: 'history', title: 'History Report', subtitle: 'Vehicle history preview', icon: '📋', tint: '#FCE7EE' },
  { id: 'rto', title: 'RTO Info', subtitle: 'Office and registration info', icon: '🏢', tint: '#E5F1FF' },
  { id: 'resale', title: 'Resale Value', subtitle: 'Indicative value preview', icon: '↗️', tint: '#E4F7E9' },
  { id: 'fuel', title: 'Fuel Prices', subtitle: 'Local price information', icon: '⛽', tint: '#FFF0E5' },
  { id: 'compare', title: 'Compare', subtitle: 'Compare vehicle options', icon: '⚖️', tint: '#F1EAFE' },
  { id: 'licence', title: 'Driving Licence', subtitle: 'Licence service guide', icon: '🪪', tint: '#E6F5F7' },
  { id: 'used-cars', title: 'Used Cars', subtitle: 'Browse service preview', icon: '🚙', tint: '#FCEEDB' },
  { id: 'service', title: 'Service History', subtitle: 'Service record preview', icon: '🔧', tint: '#E8F1FF' },
];
