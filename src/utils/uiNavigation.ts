export type ActiveView =
  | 'chat'
  | 'explore'
  | 'projects'
  | 'library'
  | 'vision'
  | 'live_vision'
  | 'computer'
  | 'agents'
  | 'market'
  | 'education'
  | 'research'
  | 'coding'
  | 'platform_hub'
  | 'personal_dashboard'
  | 'settings';

export type AdvancedFeatureView =
  | 'vision'
  | 'computer'
  | 'agents'
  | 'market'
  | 'education'
  | 'research'
  | 'coding'
  | 'platform_hub'
  | 'personal_dashboard'
  | 'settings';

export interface AdvancedFeatureMenuItem {
  id: AdvancedFeatureView;
  label: string;
  subtitle: string;
}

export const WELCOME_SEEN_STORAGE_KEY = 'omegax_welcome_seen';

export const VISIBLE_SECONDARY_FEATURES_MENU: AdvancedFeatureMenuItem[] = [
  {
    id: 'research',
    label: 'Deep Web Research',
    subtitle: 'Multi-source verified intelligence',
  },
  {
    id: 'vision',
    label: 'Vision Studio',
    subtitle: 'Image analysis & live camera vision',
  },
  {
    id: 'computer',
    label: 'Computer User',
    subtitle: 'Browser & workspace task automation',
  },
  {
    id: 'market',
    label: 'Market & Trading',
    subtitle: 'Indian market analysis & paper portfolio',
  },
  {
    id: 'settings',
    label: 'Settings',
    subtitle: 'Permissions, models & diagnostics',
  },
];

// Visible secondary menu strictly excludes the 5 background capabilities:
// Personal Dashboard & Memory, Platform Hub, Agents & Workflows, Education Tutor & Labs, Builder & Code Studio.
export const ADVANCED_FEATURES_MENU: AdvancedFeatureMenuItem[] = VISIBLE_SECONDARY_FEATURES_MENU;

export function shouldShowWelcomeScreen(
  urlSearch: string,
  _storedWelcomeSeen: string | null
): boolean {
  const params = new URLSearchParams(urlSearch);
  if (params.get('autostart') === '1') return false;
  return params.get('welcome') === '1';
}

export function getScreenHeaderTitle(
  activeView: ActiveView,
  activeSessionTitle?: string
): string {
  switch (activeView) {
    case 'projects':
      return 'Projects Workspace';
    case 'library':
      return 'Knowledge Library';
    case 'vision':
      return 'Vision Studio';
    case 'live_vision':
      return 'Live Vision';
    case 'computer':
      return 'Computer User';
    case 'market':
      return 'Market & Trading';
    case 'education':
      return 'Education Tutor';
    case 'research':
      return 'Deep Web Research';
    case 'coding':
      return 'AI Coding Assistant';
    case 'personal_dashboard':
      return 'Personal Dashboard & Memory Hub';
    case 'platform_hub':
      return 'Advanced Platform Features Hub';
    case 'explore':
      return 'Explore';
    case 'settings':
      return 'Settings';
    default:
      return activeSessionTitle && activeSessionTitle !== 'New Intelligence Session'
        ? activeSessionTitle
        : 'OMEGAX AI';
  }
}
