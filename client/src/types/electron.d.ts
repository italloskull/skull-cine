export interface UpdateStatusPayload {
  status: 'idle' | 'checking' | 'up-to-date' | 'downloading' | 'downloaded' | 'error' | 'dev-mode';
  currentVersion: string;
  version?: string | null;
  percent?: number;
  error?: string | null;
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  pickFolder: () => Promise<string | null>;
  openExternal: (url: string) => Promise<void>;
  onDeepLink: (callback: (url: string) => void) => () => void;
  getAppVersion: () => Promise<string>;
  getUpdateStatus: () => Promise<UpdateStatusPayload>;
  checkForUpdates: () => Promise<UpdateStatusPayload>;
  installUpdate: () => Promise<boolean>;
  onUpdateStatus: (callback: (payload: UpdateStatusPayload) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
