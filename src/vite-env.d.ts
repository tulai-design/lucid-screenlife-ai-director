/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_UMAMI_SCRIPT_URL?: string;
  readonly VITE_UMAMI_WEBSITE_ID?: string;
  readonly VITE_UMAMI_DOMAINS?: string;
  readonly VITE_UMAMI_HOST_URL?: string;
  readonly VITE_METING_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __ENV__?: import('./utils/umami').RuntimeEnv;
  umami?: {
    track: (eventName?: string | Record<string, unknown>, eventData?: Record<string, unknown>) => void;
  };
}
