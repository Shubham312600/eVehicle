export type DataProviderMode = 'mock' | 'backend';

export function resolveProviderMode(configuredMode: string | undefined, developmentBuild: boolean): DataProviderMode {
  const mode = configuredMode ?? (developmentBuild ? 'mock' : 'backend');
  if (mode !== 'mock' && mode !== 'backend') throw new Error('EXPO_PUBLIC_DATA_PROVIDER must be mock or backend.');
  if (mode === 'mock' && !developmentBuild) throw new Error('Mock vehicle data is disabled in production builds.');
  return mode;
}

export function assertMockResponseAllowed(isMock: boolean, developmentBuild: boolean): void {
  if (isMock && !developmentBuild) throw new Error('A sample response was blocked in this production build.');
}
