export { };

declare global {
  interface Window {
    novaDesktop?: {
      isDesktop: () => Promise<boolean>;
      saveFile: (opts: {
        title?: string;
        defaultName?: string;
        filters?: Array<{ name: string; extensions: string[] }>;
        data: string | Uint8Array | ArrayBuffer;
        dataIsBinary?: boolean;
      }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
      openFile: (opts: {
        title?: string;
        filters?: Array<{ name: string; extensions: string[] }>;
        asBase64?: boolean;
      }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; name?: string; content?: string; base64?: string; error?: string }>;
      readText: (p: string) => Promise<{ ok: boolean; content?: string }>;
      autosaveWrite: (data: string) => Promise<{ ok: boolean }>;
      autosaveRead: () => Promise<{ ok: boolean; exists: boolean; content?: string; mtime?: number }>;
      autosaveClear: () => Promise<{ ok: boolean }>;
      setTitle: (t: string) => void;
    };
  }
}
