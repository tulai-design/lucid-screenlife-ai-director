// Hosted deployments decide at runtime, even when the build enabled the demo.
const runtime = window.__ENV__?.STUDIO_DEMO_ENABLED;
export const studioDemoEnabled = runtime === undefined ? import.meta.env.VITE_STUDIO_DEMO_ENABLED === 'true' : runtime === true;
