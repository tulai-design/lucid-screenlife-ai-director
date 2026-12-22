export interface RuntimeEnv {
  UMAMI_SCRIPT_URL?: string;
  UMAMI_WEBSITE_ID?: string;
  UMAMI_DOMAINS?: string;
  UMAMI_HOST_URL?: string;
  STUDIO_AUTH_REQUIRED?: boolean;
  STUDIO_TULAI?: boolean;
  STUDIO_DEMO_ENABLED?: boolean;
}

declare global {
  interface Window {
    __ENV__?: RuntimeEnv;
    umami?: {
      track: (eventName?: string | Record<string, unknown>, eventData?: Record<string, unknown>) => void;
    };
  }
}

export function initUmamiAnalytics(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.querySelector('script[data-umami-injected="true"]')) return;

  const rt = window.__ENV__ || {};
  const scriptUrl = (rt.UMAMI_SCRIPT_URL || import.meta.env.VITE_UMAMI_SCRIPT_URL || '').trim();
  const websiteId = (rt.UMAMI_WEBSITE_ID || import.meta.env.VITE_UMAMI_WEBSITE_ID || '').trim();
  const domains = (rt.UMAMI_DOMAINS || import.meta.env.VITE_UMAMI_DOMAINS || '').trim();
  const hostUrl = (rt.UMAMI_HOST_URL || import.meta.env.VITE_UMAMI_HOST_URL || '').trim();

  if (!scriptUrl || !websiteId) return;

  const script = document.createElement('script');
  script.defer = true;
  script.src = scriptUrl;
  script.setAttribute('data-website-id', websiteId);
  script.setAttribute('data-umami-injected', 'true');
  if (domains) script.setAttribute('data-domains', domains);
  if (hostUrl) script.setAttribute('data-host-url', hostUrl);

  document.head.appendChild(script);
}

export function trackUmamiEvent(eventName: string, data?: Record<string, unknown>): void {
  try {
    window.umami?.track(eventName, data);
  } catch {
    // Analytics must never break app interaction
  }
}
