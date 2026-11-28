import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { useUiStore } from "@/app/stores/ui";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type TransparencyPreference = "on" | "off";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return preference;
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

/** The app's own mode (its preference), and the one an open world imposes over it (ADR 0015). */
let preferred: ResolvedTheme = "light";
let imposed: ResolvedTheme | null = null;
const imposedListeners = new Set<() => void>();

function applyTheme(theme: ResolvedTheme): void {
  preferred = theme;
  renderTheme();
}

function renderTheme(): void {
  document.documentElement.dataset.theme = imposed ?? preferred;
}

function applyTransparency(transparency: TransparencyPreference): void {
  document.documentElement.dataset.transparency = transparency;
}

/**
 * The corners of the whole interface (#616): every rank radius
 * (`--bz-radius-sm` to `-xl`, tokens.css and materials.css) is multiplied by
 * `--bz-radius-scale`, so 0 % squares them and 100 % keeps them as designed.
 */
function applyCornerRadius(percent: number): void {
  document.documentElement.style.setProperty("--bz-radius-scale", String(percent / 100));
}

/**
 * The width of a card's page (#587), dragged by its sides: `--bz-card-width`
 * on <html>, read by the page as its largest width.
 */
function applyCardWidth(width: number): void {
  document.documentElement.style.setProperty("--bz-card-width", `${width}px`);
}

/** Sets the initial theme before the first render to avoid a flash. */
export function initTheme(): void {
  const { theme, transparency, cornerRadius, cardWidth } = useUiStore.getState();
  applyTheme(resolveTheme(theme, systemPrefersDark()));
  applyTransparency(transparency);
  applyCornerRadius(cornerRadius);
  applyCardWidth(cardWidth);
}

/**
 * Applies the UI store's theme, transparency, corners and card width to
 * <html data-theme>, <html data-transparency>, `--bz-radius-scale` and
 * `--bz-card-width`, and follows OS theme changes in "system" mode.
 */
export function useThemeSync(): void {
  const theme = useUiStore((state) => state.theme);
  const transparency = useUiStore((state) => state.transparency);
  const cornerRadius = useUiStore((state) => state.cornerRadius);
  const cardWidth = useUiStore((state) => state.cardWidth);

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const update = () => applyTheme(resolveTheme(theme, query.matches));
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [theme]);

  useEffect(() => {
    applyTransparency(transparency);
  }, [transparency]);

  useEffect(() => {
    applyCornerRadius(cornerRadius);
  }, [cornerRadius]);

  useEffect(() => {
    applyCardWidth(cardWidth);
  }, [cardWidth]);
}

function readTheme(): ResolvedTheme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** The theme shown now (for components that draw their own colours: the canvas). */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "light");
}

/**
 * Imposes `theme` over the app's preference while mounted (an open world's
 * mode, ADR 0015); null imposes nothing. Set before the browser paints, so
 * the change never shows a frame in the other mode.
 */
export function useImposedTheme(theme: ResolvedTheme | null): void {
  useLayoutEffect(() => {
    if (theme === null) return;
    setImposed(theme);
    return () => setImposed(null);
  }, [theme]);
}

function setImposed(theme: ResolvedTheme | null): void {
  imposed = theme;
  renderTheme();
  for (const listener of imposedListeners) listener();
}

function subscribeImposed(onChange: () => void): () => void {
  imposedListeners.add(onChange);
  return () => imposedListeners.delete(onChange);
}

/** The mode the open world imposes, or null (for the app settings to say so). */
export function useImposedThemeValue(): ResolvedTheme | null {
  return useSyncExternalStore(
    subscribeImposed,
    () => imposed,
    () => null,
  );
}
