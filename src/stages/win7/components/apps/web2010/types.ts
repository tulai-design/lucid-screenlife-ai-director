export interface Web2010SiteProps {
  /** Navigate current IE tab to a URL or builtin site key (e.g. 'tieba', 'discuz', 'aisland', 'baidu', 'hao123') */
  onNavigate: (target: string, query?: string) => void;
  /** Optional initial search query (for Baidu / Tieba) */
  initialQuery?: string;
}
