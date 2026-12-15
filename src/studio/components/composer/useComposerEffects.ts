import { useEffect, useRef, useState } from 'react';
import {
  ACTIVATION_DURATION_MS,
  BLUR_FADE_MS,
  buildLightPlates,
  clip,
  computeGeometry,
  evaluateActivation,
  type ComposerGeometry,
  type LightPlates,
} from './composerLight';
import { drawDynamicHalftone } from './composerParticles';

export type ComposerEffectPhase = 'idle' | 'activating' | 'settled' | 'blurring';

export interface UseComposerEffectsOptions {
  /** Plays the 1450ms awakening sequence once when a fresh welcome conversation mounts. */
  welcome: boolean;
  /** True while an Agent run is actively streaming/working. */
  active: boolean;
}

export interface ComposerDimensions {
  width: number;
  height: number;
  radius: number;
}

function isDarkTheme(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  return root.classList.contains('dark') || root.dataset.theme === 'dark';
}

export function useComposerEffects({ welcome, active }: UseComposerEffectsOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const topHighlightRef = useRef<HTMLDivElement | null>(null);
  const bottomHighlightRef = useRef<HTMLDivElement | null>(null);
  const [fieldSize, setFieldSize] = useState<ComposerDimensions>({ width: 0, height: 0, radius: 22 });

  const stateRef = useRef({
    phase: 'idle' as ComposerEffectPhase,
    focused: false,
    composing: false,
    active,
    welcomePlayed: false,
    welcomeCooldownUntil: 0,
    startedAt: 0,
    ambientLevel: 0,
    blurStartLevel: 0,
    rafId: 0,
    hidden: false,
    reducedMotion: false,
    isDark: false,
    geo: null as ComposerGeometry | null,
    plates: null as LightPlates | null,
    fieldEl: null as HTMLElement | null,
  });

  stateRef.current.active = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stageEl = canvas.closest<HTMLElement>('[data-composer-stage]');
    const fieldEl = stageEl?.querySelector<HTMLElement>('[data-composer-field]') ?? null;
    if (!fieldEl) return;

    const st = stateRef.current;
    st.fieldEl = fieldEl;
    st.isDark = isDarkTheme();
    st.hidden = document.visibilityState === 'hidden';

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    st.reducedMotion = motionQuery.matches;

    const syncHighlight = (amp: number, xRatio: number, drift: number, geo: ComposerGeometry) => {
      const topEl = topHighlightRef.current;
      const bottomEl = bottomHighlightRef.current;
      if (!topEl || !bottomEl) return;

      if (amp <= 0.002) {
        topEl.style.opacity = '0';
        bottomEl.style.opacity = '0';
        return;
      }

      const topWidth = Math.min(geo.bw * 0.42, (geo.compact ? 96 : 168) + (geo.compact ? 42 : 90) * drift);
      const bottomWidth = topWidth * 0.84;
      const topCenter = geo.bw * xRatio;
      const bottomCenter = geo.bw * (1 - xRatio);

      topEl.style.opacity = (amp * (st.isDark ? 0.92 : 0.72)).toFixed(3);
      topEl.style.width = `${Math.round(topWidth)}px`;
      topEl.style.transform = `translate3d(${Math.round(topCenter - topWidth / 2)}px, 0, 0)`;

      bottomEl.style.opacity = (amp * (st.isDark ? 0.40 : 0.28)).toFixed(3);
      bottomEl.style.width = `${Math.round(bottomWidth)}px`;
      bottomEl.style.transform = `translate3d(${Math.round(bottomCenter - bottomWidth / 2)}px, 0, 0)`;
    };

    const drawStaticOrFrame = (t: number, ambientOverride?: number) => {
      const geo = st.geo;
      const plates = st.plates;
      if (!geo || !plates) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, geo.width, geo.height);

      const curves = evaluateActivation(t);
      const ambient = ambientOverride ?? curves.ambient;
      st.ambientLevel = ambient;

      // Layer 1: Continuous external Ambient Glow
      ctx.save();
      ctx.globalCompositeOperation = st.isDark ? 'lighter' : 'source-over';
      const stillAlpha = (st.isDark ? 0.20 : 0.16) + (st.isDark ? 0.78 : 0.64) * ambient;
      const layers: Array<[HTMLCanvasElement, number]> = [
        [plates.still, stillAlpha],
        [plates.rose, curves.warm * (st.isDark ? 0.84 : 0.66)],
        [plates.violet, curves.cool * (st.isDark ? 0.95 : 0.68)],
        [plates.soft, curves.diffuse * (st.isDark ? 0.68 : 0.50)],
      ];
      for (const [plate, alpha] of layers) {
        if (alpha > 0.004) {
          ctx.globalAlpha = clip(alpha);
          ctx.drawImage(plate, 0, 0, geo.width, geo.height);
        }
      }
      ctx.restore();

      // Layer 2: Dynamic Halftone (strictly 30ms..1100ms, completely gone after)
      if (ambientOverride === undefined && t >= 30 && t < 1100) {
        drawDynamicHalftone(ctx, geo, t, curves.drift, st.isDark);
      }

      // Layer 4: Localized 1px Glass Specular Highlights (top & offset bottom)
      syncHighlight(ambientOverride === undefined ? curves.highlight : 0, curves.highlightXRatio, curves.drift, geo);
    };

    const stopLoop = () => {
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = 0;
      }
    };

    const tick = (now: number) => {
      st.rafId = 0;
      if (st.hidden) return;

      if (st.phase === 'activating') {
        const elapsed = Math.min(ACTIVATION_DURATION_MS, Math.max(0, now - st.startedAt));
        drawStaticOrFrame(elapsed);
        if (elapsed < ACTIVATION_DURATION_MS) {
          st.rafId = requestAnimationFrame(tick);
        } else {
          st.phase = st.focused ? 'settled' : 'idle';
          if (!st.focused) {
            // Welcome pulse finished while unfocused — gently settle back to calm idle
            st.phase = 'blurring';
            st.blurStartLevel = st.ambientLevel;
            st.startedAt = now;
            st.rafId = requestAnimationFrame(tick);
          } else {
            drawStaticOrFrame(ACTIVATION_DURATION_MS);
          }
        }
        return;
      }

      if (st.phase === 'blurring') {
        const progress = clip((now - st.startedAt) / BLUR_FADE_MS);
        const eased = progress * progress * (3 - 2 * progress);
        const level = st.blurStartLevel * (1 - eased);
        drawStaticOrFrame(0, level);
        if (progress < 1) {
          st.rafId = requestAnimationFrame(tick);
        } else {
          st.phase = 'idle';
          drawStaticOrFrame(0, 0);
        }
      }
    };

    const startActivation = () => {
      stopLoop();
      if (st.reducedMotion) {
        st.phase = st.focused ? 'settled' : 'idle';
        drawStaticOrFrame(ACTIVATION_DURATION_MS, st.focused ? 1 : 0);
        return;
      }
      st.phase = 'activating';
      st.startedAt = performance.now();
      st.rafId = requestAnimationFrame(tick);
    };

    const startBlurFade = () => {
      stopLoop();
      if (st.reducedMotion) {
        st.phase = 'idle';
        drawStaticOrFrame(0, 0);
        return;
      }
      st.phase = 'blurring';
      st.blurStartLevel = st.ambientLevel;
      st.startedAt = performance.now();
      st.rafId = requestAnimationFrame(tick);
    };

    const redrawCurrentState = () => {
      if (st.phase === 'activating') {
        drawStaticOrFrame(Math.min(ACTIVATION_DURATION_MS, Math.max(0, performance.now() - st.startedAt)));
      } else if (st.phase === 'settled') {
        drawStaticOrFrame(ACTIVATION_DURATION_MS);
      } else if (st.phase === 'blurring') {
        drawStaticOrFrame(0, st.ambientLevel);
      } else {
        drawStaticOrFrame(0, 0);
      }
    };

    const updateGeometry = (forceRebuild = false) => {
      const rect = fieldEl.getBoundingClientRect();
      const bw = Math.round(rect.width);
      const bh = Math.round(rect.height);
      if (bw < 20 || bh < 20) return;

      const compact = window.innerWidth <= 640 || bw < 420;
      const radius = parseFloat(getComputedStyle(fieldEl).borderTopLeftRadius);
      const prev = st.geo;
      const sizeChanged = !prev || Math.abs(prev.bw - bw) > 1 || Math.abs(prev.bh - bh) > 1 || prev.compact !== compact || prev.radius !== radius;
      if (!sizeChanged && !forceRebuild) return;

      const geo = computeGeometry(bw, bh, compact, radius);
      st.geo = geo;
      st.plates = buildLightPlates(geo, st.isDark);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(geo.width * dpr);
      canvas.height = Math.round(geo.height * dpr);
      canvas.style.width = `${geo.width}px`;
      canvas.style.height = `${geo.height}px`;
      canvas.style.left = `${-geo.bx}px`;
      canvas.style.top = `${-geo.by}px`;

      setFieldSize((current) =>
        current.width === bw && current.height === bh && current.radius === geo.radius
          ? current
          : { width: bw, height: bh, radius: geo.radius },
      );

      redrawCurrentState();
    };

    updateGeometry(true);

    const resizeObserver = new ResizeObserver(() => {
      updateGeometry(false);
    });
    resizeObserver.observe(fieldEl);

    // Focus / Blur handling: only trigger when entering/leaving the entire composer field
    const onFocusIn = (event: FocusEvent) => {
      if (st.composing) return;
      const wasFocused = st.focused;
      st.focused = true;
      if (wasFocused) return;
      // Only trigger the activation pulse when focusing the text input (or entering from outside)
      const target = event.target as HTMLElement | null;
      const isTextInput = target?.tagName === 'TEXTAREA';
      if (performance.now() < st.welcomeCooldownUntil) {
        if (st.phase === 'blurring') {
          stopLoop();
          st.phase = 'settled';
          drawStaticOrFrame(ACTIVATION_DURATION_MS);
        }
        return;
      }
      if (isTextInput || st.phase === 'idle' || st.phase === 'blurring') {
        startActivation();
      }
    };

    const onFocusOut = (event: FocusEvent) => {
      const nextTarget = event.relatedTarget as Node | null;
      // Moving focus to toolbar button or MentionMenu inside field must NOT blur or restart
      if (nextTarget && fieldEl.contains(nextTarget)) return;
      // Clicking a popover portal (e.g. model selector) shouldn't flash if focus returns immediately
      st.focused = false;
      if (st.phase === 'settled' || st.phase === 'activating') {
        startBlurFade();
      }
    };

    const onCompositionStart = () => {
      st.composing = true;
    };
    const onCompositionEnd = () => {
      st.composing = false;
    };

    const onMotionChange = (event: MediaQueryListEvent) => {
      st.reducedMotion = event.matches;
      if (st.reducedMotion) {
        stopLoop();
        st.phase = st.focused ? 'settled' : 'idle';
        drawStaticOrFrame(st.focused ? ACTIVATION_DURATION_MS : 0, st.focused ? 1 : 0);
      }
    };

    const onVisibilityChange = () => {
      st.hidden = document.visibilityState === 'hidden';
      if (st.hidden) {
        stopLoop();
      } else if (st.phase === 'activating' || st.phase === 'blurring') {
        st.rafId = requestAnimationFrame(tick);
      }
    };

    const themeObserver = new MutationObserver(() => {
      const nextDark = isDarkTheme();
      if (nextDark !== st.isDark) {
        st.isDark = nextDark;
        updateGeometry(true);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    fieldEl.addEventListener('focusin', onFocusIn);
    fieldEl.addEventListener('focusout', onFocusOut);
    fieldEl.addEventListener('compositionstart', onCompositionStart);
    fieldEl.addEventListener('compositionend', onCompositionEnd);
    motionQuery.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Welcome awakening pulse: plays once on initial welcome view
    let welcomeTimer = 0;
    if (welcome && !st.welcomePlayed) {
      st.welcomeCooldownUntil = performance.now() + ACTIVATION_DURATION_MS + 700;
      welcomeTimer = window.setTimeout(() => {
        if (!st.hidden && st.geo) {
          // Strict Mode can cancel the first timer before the pulse actually plays.
          st.welcomePlayed = true;
          startActivation();
        }
      }, 220);
    }

    return () => {
      window.clearTimeout(welcomeTimer);
      stopLoop();
      resizeObserver.disconnect();
      themeObserver.disconnect();
      fieldEl.removeEventListener('focusin', onFocusIn);
      fieldEl.removeEventListener('focusout', onFocusOut);
      fieldEl.removeEventListener('compositionstart', onCompositionStart);
      fieldEl.removeEventListener('compositionend', onCompositionEnd);
      motionQuery.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [welcome]);

  return {
    canvasRef,
    topHighlightRef,
    bottomHighlightRef,
    fieldSize,
  };
}
