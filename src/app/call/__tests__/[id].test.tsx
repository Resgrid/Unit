import { render, waitFor, fireEvent } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { useWindowDimensions } from 'react-native';

import { useAnalytics } from '@/hooks/use-analytics';
import { useCoreStore } from '@/stores/app/core-store';
import { useCallDetailStore } from '@/stores/calls/detail-store';
import { useLocationStore } from '@/stores/app/location-store';
import { useStatusBottomSheetStore } from '@/stores/status/store';
import { useToastStore } from '@/stores/toast/store';
import { securityStore } from '@/stores/security/store';
import { openMapsWithDirections } from '@/lib/navigation';

import CallDetail from '../[id]';

// A host element, since this file's react-native View mock renders only its children.
jest.mock('expo-image', () => {
  const React = require('react');
  return { Image: (props: Record<string, unknown>) => React.createElement('expo-image', props) };
});

// These independent reveal/record controls have their own tests. Mounting
// them is outside the pending Set Active rendering boundary exercised here;
// no authentication/grant or provider result is stubbed into the component.
jest.mock('@/components/data-protection/protected-reveal-bar', () => ({ ProtectedRevealBar: () => null }));
jest.mock('@/components/records/records-quick-create', () => ({ RecordsQuickCreate: () => null }));

// Mock UI components that might use NativeWind
jest.mock('@/components/ui', () => ({
  FocusAwareStatusBar: jest.fn().mockImplementation(() => null),
  SafeAreaView: jest.fn().mockImplementation(({ children }) => children),
}));

jest.mock('@/components/ui/box', () => ({
  Box: jest.fn().mockImplementation(({ children }) => children),
}));

jest.mock('@/components/ui/button', () => ({
  Button: jest.fn().mockImplementation(({ children, onPress, disabled, ...props }) => {
    const React = require('react');

    return React.createElement(
      'button',
      {
        onPress,
        onClick: onPress, // For web compatibility
        disabled,
        accessibilityRole: 'button',
        accessibilityLabel: React.Children.toArray(children)
          .map((child: any) => (typeof child === 'string' ? child : child?.props?.children || ''))
          .join(' '),
        testID: `button-${React.Children.toArray(children)
          .map((child: any) => (typeof child === 'string' ? child : child?.props?.children || ''))
          .join(' ')
          .toLowerCase()
          .replace(/\s+/g, '-')}`,
        ...props,
      },
      children
    );
  }),
  ButtonIcon: jest.fn().mockImplementation(({ className }) => {
    // Installed Reanimated SVG CSS factories do not support transform keyframes.
    // Keep this boundary active while testing the real pending Set Active render.
    if (className?.includes('animate-spin')) {
      throw new Error('SVG transform animation is unsupported by the native CSS interpolator');
    }
    return null;
  }),
  ButtonText: jest.fn().mockImplementation(({ children }) => children),
}));

jest.mock('@/components/ui/spinner', () => ({
  Spinner: jest.fn().mockImplementation((props) => {
    const React = require('react');
    return React.createElement('native-activity-indicator', props);
  }),
}));

jest.mock('@/components/ui/heading', () => ({
  Heading: jest.fn().mockImplementation(({ children }) => children),
}));

jest.mock('@/components/ui/hstack', () => ({
  HStack: jest.fn().mockImplementation(({ children }) => children),
}));

// The real component draws a lock icon for a withheld value, from an icon set these mocks do not provide.
jest.mock('@/components/data-protection/protected-text', () => ({
  ProtectedText: ({ value, fieldId, redactedFields, children }: { value?: string | null; fieldId: string; redactedFields?: string[] | null; children?: React.ReactNode }) => {
    const { Text } = require('react-native');
    const { isFieldRedacted } = jest.requireActual('@/lib/data-protection/redacted');
    if (isFieldRedacted(redactedFields, fieldId, value)) {
      return <Text>data_protection.withheld</Text>;
    }
    return children ?? <Text>{value}</Text>;
  },
}));

// Key of the tab the SharedTabs mock renders; undefined renders the first tab.
let mockSelectedTabKey: string | undefined;

jest.mock('@/components/ui/shared-tabs', () => ({
  SharedTabs: jest.fn().mockImplementation(({ tabs }) => {
    const React = require('react');
    const { View } = require('react-native');

    // Render the selected tab's content, or the first tab's content by default
    const selectedTab = tabs?.find((tab: any) => tab.key === mockSelectedTabKey) ?? tabs?.[0];
    return React.createElement(View, {}, selectedTab ? selectedTab.content : null);
  }),
}));

jest.mock('@/components/ui/badge', () => ({
  Badge: jest.fn().mockImplementation(({ children, ...props }) => {
    const React = require('react');
    return React.createElement('badge', props, children);
  }),
  BadgeText: jest.fn().mockImplementation(({ children }) => {
    const React = require('react');
    return React.createElement('badge-text', {}, children);
  }),
}));

jest.mock('@/components/ui/text', () => ({
  Text: jest.fn().mockImplementation(({ children }) => children),
}));

jest.mock('@/components/ui/vstack', () => ({
  VStack: jest.fn().mockImplementation(({ children }) => children),
}));

// Type the mock
const mockUseWindowDimensions = useWindowDimensions as jest.MockedFunction<typeof useWindowDimensions>;

// Mock expo-constants first before any other imports
jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

jest.mock('expo-constants', () => ({
  expoConfig: {
    extra: {
      IS_MOBILE_APP: 'true',
    },
  },
  default: {
    expoConfig: {
      extra: {
        IS_MOBILE_APP: 'true',
      },
    },
  },
}));

// Mock @env to prevent expo-constants issues
jest.mock('@env', () => ({
  Env: {
    IS_MOBILE_APP: 'true',
  },
}));

// Mock axios
jest.mock('axios', () => {
  const axiosMock: any = {
    create: jest.fn(() => axiosMock),
    get: jest.fn(() => Promise.resolve({ data: {} })),
    post: jest.fn(() => Promise.resolve({ data: {} })),
    put: jest.fn(() => Promise.resolve({ data: {} })),
    delete: jest.fn(() => Promise.resolve({ data: {} })),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
    defaults: {
      headers: {
        common: {},
      },
    },
  };
  return axiosMock;
});

// Mock query-string
jest.mock('query-string', () => ({
  stringify: jest.fn((obj) =>
    Object.keys(obj)
      .map((key) => `${key}=${obj[key]}`)
      .join('&')
  ),
}));

// Mock auth store
jest.mock('@/stores/auth/store', () => ({
  __esModule: true,
  default: {
    getState: jest.fn(() => ({
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
      status: 'signedIn',
      error: null,
    })),
    setState: jest.fn(),
  },
}));

// Mock storage modules
jest.mock('@/lib/storage/app', () => ({
  getBaseApiUrl: jest.fn(() => 'https://api.mock.com'),
}));

jest.mock('@/lib/storage', () => ({
  zustandStorage: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

// Mock all the dependencies
jest.mock('expo-router', () => ({
  useIsFocused: jest.fn(() => true),
  useNavigation: jest.fn(),
  useFocusEffect: jest.fn(),
  Stack: {
    Screen: ({ children }: { children: React.ReactNode }) => children,
  },
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(() => ({
    back: jest.fn(),
    push: jest.fn(),
  })),
}));

// Mock Lucide React Native icons
jest.mock('lucide-react-native', () => ({
  ClipboardListIcon: 'ClipboardListIcon',
  ClockIcon: 'ClockIcon',
  FileTextIcon: 'FileTextIcon',
  ImageIcon: 'ImageIcon',
  InfoIcon: 'InfoIcon',
  MapPinIcon: 'MapPinIcon',
  NavigationIcon: 'NavigationIcon',
  PaperclipIcon: 'PaperclipIcon',
  RouteIcon: 'RouteIcon',
  UserIcon: 'UserIcon',
  UsersIcon: 'UsersIcon',
}));

jest.mock('@/lib/navigation', () => ({
  openMapsWithDirections: jest.fn(() => Promise.resolve(true)),
}));

// Mock react-native-svg
jest.mock('react-native-svg', () => ({
  Svg: 'Svg',
  Path: 'Path',
  G: 'G',
  Circle: 'Circle',
  Rect: 'Rect',
  default: 'Svg',
  SvgXml: 'SvgXml',
  __esModule: true,
}));

// Mock date-fns
jest.mock('date-fns', () => ({
  format: jest.fn(() => '2024-01-01 12:00'),
}));

// Mock HtmlRenderer
jest.mock('@/components/ui/html-renderer', () => ({
  __esModule: true,
  HtmlRenderer: 'HtmlRenderer',
}));

jest.mock('@/hooks/use-analytics', () => ({
  useAnalytics: jest.fn(),
}));

jest.mock('@/stores/app/core-store', () => ({
  useCoreStore: jest.fn(),
}));

jest.mock('@/stores/calls/detail-store', () => ({
  useCallDetailStore: jest.fn(),
}));

jest.mock('@/stores/app/location-store', () => ({
  useLocationStore: jest.fn(),
}));

jest.mock('@/stores/status/store', () => ({
  useStatusBottomSheetStore: jest.fn(),
}));

jest.mock('@/stores/toast/store', () => ({
  useToastStore: jest.fn(),
}));

jest.mock('@/stores/security/store', () => ({
  securityStore: jest.fn(),
}));

jest.mock('../../../components/calls/call-detail-menu', () => ({
  useCallDetailMenu: jest.fn(() => ({
    HeaderRightMenu: () => null,
    CallDetailActionSheet: () => null,
  })),
}));

jest.mock('../../../components/calls/call-files-modal', () => {
  return function CallFilesModal() {
    return null;
  };
});

jest.mock('../../../components/calls/call-images-modal', () => {
  return function CallImagesModal() {
    return null;
  };
});

jest.mock('../../../components/calls/call-notes-modal', () => {
  return function CallNotesModal() {
    return null;
  };
});

jest.mock('../../../components/calls/close-call-bottom-sheet', () => ({
  CloseCallBottomSheet: () => null,
}));

jest.mock('../../../components/status/status-bottom-sheet', () => ({
  StatusBottomSheet: () => null,
}));

jest.mock('@/components/maps/static-map', () => {
  return function StaticMap() {
    return null;
  };
});

jest.mock('@/components/maps/full-screen-map', () => ({
  FullScreenMap: ({ isOpen, ...props }: any) => {
    const React = require('react');
    return isOpen ? React.createElement('full-screen-map', { ...props, testID: 'full-screen-call-map' }) : null;
  },
}));

jest.mock('@/components/check-in-timers/check-in-tab-content', () => ({
  CheckInTabContent: () => null,
}));

jest.mock('@/components/incident-command/incident-command-tab-panel', () => ({
  IncidentCommandTabPanel: () => null,
}));

jest.mock('@/components/call-video-feeds/video-feed-tab-content', () => ({
  VideoFeedTabContent: () => null,
}));

jest.mock('@/components/calls/call-site-info-tab-panel', () => ({
  CallSiteInfoTabPanel: () => null,
}));
jest.mock('@/components/calls/location-history-panel', () => ({ LocationHistoryPanel: () => null }));

jest.mock('@/stores/check-in-timers/store', () => ({
  useCheckInTimerStore: jest.fn((selector: any) =>
    selector({
      timerStatuses: [],
      startPolling: jest.fn(),
      stopPolling: jest.fn(),
      reset: jest.fn(),
    })
  ),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// React Native mocks
jest.mock('react-native', () => ({
  View: jest.fn().mockImplementation(({ children, ...props }) => children),
  Text: jest.fn().mockImplementation(({ children }) => children),
  ScrollView: jest.fn().mockImplementation(({ children }) => children),
  Pressable: jest.fn().mockImplementation(({ children, ...props }) => {
    const React = require('react');
    return React.createElement('button', props, children);
  }),
  ActivityIndicator: jest.fn().mockImplementation(() => null),
  StatusBar: {
    setBackgroundColor: jest.fn(),
    setTranslucent: jest.fn(),
    setBarStyle: jest.fn(),
    setHidden: jest.fn(),
  },
  useWindowDimensions: jest.fn(() => ({
    width: 375,
    height: 812,
    scale: 2,
    fontScale: 1,
  })),
  Dimensions: {
    get: jest.fn(() => ({
      width: 375,
      height: 812,
      scale: 3,
      fontScale: 1,
    })),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  },
  Platform: {
    OS: 'ios',
    select: jest.fn((options) => options.ios),
  },
  StyleSheet: {
    create: jest.fn((styles) => styles),
    flatten: jest.fn((style) => style),
  },
  Appearance: {
    getColorScheme: jest.fn(() => 'light'),
    addEventListener: jest.fn((eventType, callback) => ({
      remove: jest.fn(),
    })),
    addChangeListener: jest.fn((callback) => ({
      remove: jest.fn(),
    })),
    removeChangeListener: jest.fn(),
    isReduceMotionEnabled: jest.fn(() => false),
  },
  AccessibilityInfo: {
    isReduceMotionEnabled: jest.fn(() => Promise.resolve(false)),
    addEventListener: jest.fn((eventType, callback) => ({
      remove: jest.fn(),
    })),
    removeEventListener: jest.fn(),
  },
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  },
}));

// Mock Countly
jest.mock('countly-sdk-react-native-bridge', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    start: jest.fn(),
    enableCrashReporting: jest.fn(),
    events: {
      recordEvent: jest.fn(),
    },
  },
}));

// Mock Expo HTML elements
jest.mock('@expo/html-elements', () => ({
  H1: ({ children, ...props }: any) => children,
  H2: ({ children, ...props }: any) => children,
  H3: ({ children, ...props }: any) => children,
  H4: ({ children, ...props }: any) => children,
  H5: ({ children, ...props }: any) => children,
  H6: ({ children, ...props }: any) => children,
}));

// Mock Expo Navigation Bar
jest.mock('expo-navigation-bar', () => ({
  setBackgroundColorAsync: jest.fn(),
  setVisibilityAsync: jest.fn(),
  setBehaviorAsync: jest.fn(),
  getBackgroundColorAsync: jest.fn(),
  getVisibilityAsync: jest.fn(),
  getBehaviorAsync: jest.fn(),
}));

// Mock expo-router focus hook

// Mock react-native-edge-to-edge
jest.mock('react-native-edge-to-edge', () => ({
  SystemBars: {
    setHidden: jest.fn(),
    setColor: jest.fn(),
    setStyle: jest.fn(),
  },
}));

// Mock react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => {
  const MockedSafeAreaView = ({ children, ...props }: any) => {
    const React = require('react');
    return React.createElement('div', props, children);
  };
  MockedSafeAreaView.displayName = 'SafeAreaView';

  return {
    SafeAreaView: MockedSafeAreaView,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

const mockTrackEvent = jest.fn();
const mockUseAnalytics = useAnalytics as jest.MockedFunction<typeof useAnalytics>;
const mockUseLocalSearchParams = useLocalSearchParams as jest.MockedFunction<typeof useLocalSearchParams>;
const mockUseCoreStore = useCoreStore as jest.MockedFunction<typeof useCoreStore>;
const mockUseCallDetailStore = useCallDetailStore as jest.MockedFunction<typeof useCallDetailStore>;
const mockUseLocationStore = useLocationStore as jest.MockedFunction<typeof useLocationStore>;
const mockUseStatusBottomSheetStore = useStatusBottomSheetStore as jest.MockedFunction<typeof useStatusBottomSheetStore>;
const mockUseToastStore = useToastStore as jest.MockedFunction<typeof useToastStore>;
const mockSecurityStore = securityStore as jest.MockedFunction<typeof securityStore>;
const mockOpenMapsWithDirections = openMapsWithDirections as jest.MockedFunction<typeof openMapsWithDirections>;

describe('CallDetail', () => {
  const defaultCallDetailStore = {
    call: null,
    callExtraData: null,
    callPriority: null,
    isLoading: true,
    error: null,
    fetchCallDetail: jest.fn(),
    reset: jest.fn(),
  };

  const defaultCoreStore = {
    activeCall: null,
    activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' },
    activeStatuses: {
      UnitType: '1',
      StatusId: '1',
      Statuses: [
        { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
        { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
        { Id: 3, Type: 1, StateId: 3, Text: 'On Scene', BColor: '#ed5565', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
      ],
    },
  };

  const defaultLocationStore = {
    latitude: 40.7128,
    longitude: -74.006,
  };

  const defaultStatusBottomSheetStore = {
    setIsOpen: jest.fn(),
    setSelectedCall: jest.fn(),
  };

  const defaultSecurityStore = {
    rights: { CanCreateCalls: true },
    getRights: jest.fn(),
    error: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedTabKey = undefined;

    mockUseAnalytics.mockReturnValue({
      trackEvent: mockTrackEvent,
    });

    mockUseLocalSearchParams.mockReturnValue({
      id: 'test-call-id',
    });

    mockUseLocationStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(defaultLocationStore);
      }
      return defaultLocationStore;
    });
    // The screen reads the user's location via getState() inside the route handlers
    // rather than subscribing, so every GPS fix no longer re-renders the tab tree.
    (mockUseLocationStore as unknown as { getState: jest.Mock }).getState = jest.fn(() => defaultLocationStore);

    mockUseToastStore.mockImplementation((selector: any) => {
      const store = { showToast: jest.fn() };
      if (selector) {
        return selector(store);
      }
      return store;
    });

    mockUseCoreStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(defaultCoreStore);
      }
      return defaultCoreStore;
    });

    mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(defaultStatusBottomSheetStore);
      }
      return defaultStatusBottomSheetStore;
    });

    mockUseCallDetailStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(defaultCallDetailStore);
      }
      return defaultCallDetailStore;
    });

    mockSecurityStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(defaultSecurityStore);
      }
      return defaultSecurityStore;
    });
  });

  it('should track analytics when call detail view is rendered with call data', async () => {
    const mockCall = {
      CallId: 'test-call-id',
      Name: 'Test Call',
      Number: 'C2024001',
      Priority: 2,
      Type: 'Emergency',
      Address: '123 Main St',
      Latitude: '40.7128',
      Longitude: '-74.0060',
      NotesCount: 3,
      ImgagesCount: 2,
      FileCount: 1,
    };

    const mockCallExtraData = {
      Protocols: [{ Name: 'Protocol 1' }],
      Dispatches: [{ Name: 'Unit 1' }],
      Activity: [{ StatusText: 'Dispatched' }],
    };

    const callDetailStore = {
      call: mockCall,
      callExtraData: mockCallExtraData,
      callPriority: { Name: 'High', Color: '#ff0000' },
      isLoading: false,
      error: null,
      fetchCallDetail: jest.fn(),
      reset: jest.fn(),
    };

    mockUseCallDetailStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(callDetailStore);
      }
      return callDetailStore;
    });

    render(<CallDetail />);

    await waitFor(() => {
      expect(mockTrackEvent).toHaveBeenCalledWith('call_detail_view_rendered', {
        callId: 'test-call-id',
        callName: 'Test Call',
        callNumber: 'C2024001',
        callPriority: 2,
        callType: 'Emergency',
        hasCoordinates: true,
        hasAddress: true,
        hasNotes: true,
        hasImages: true,
        hasFiles: true,
        hasExtraData: true,
        hasProtocols: true,
        hasDispatches: true,
        hasTimeline: true,
      });
    });
  });

  it('should not track analytics when call data is not available', () => {
    const callDetailStore = {
      call: null,
      callExtraData: null,
      callPriority: null,
      isLoading: false,
      error: null,
      fetchCallDetail: jest.fn(),
      reset: jest.fn(),
    };

    mockUseCallDetailStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(callDetailStore);
      }
      return callDetailStore;
    });

    render(<CallDetail />);

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('should track analytics with default values when call has missing data', async () => {
    const mockCall = {
      CallId: '',
      Name: '',
      Number: '',
      Priority: 0,
      Type: '',
      Address: '',
      Latitude: null,
      Longitude: null,
      NotesCount: 0,
      ImgagesCount: 0,
      FileCount: 0,
    };

    const callDetailStore = {
      call: mockCall,
      callExtraData: null,
      callPriority: null,
      isLoading: false,
      error: null,
      fetchCallDetail: jest.fn(),
      reset: jest.fn(),
    };

    mockUseCallDetailStore.mockImplementation((selector: any) => {
      if (selector) {
        return selector(callDetailStore);
      }
      return callDetailStore;
    });

    render(<CallDetail />);

    await waitFor(() => {
      expect(mockTrackEvent).toHaveBeenCalledWith('call_detail_view_rendered', {
        callId: '',
        callName: '',
        callNumber: '',
        callPriority: 0,
        callType: '',
        hasCoordinates: false,
        hasAddress: false,
        hasNotes: false,
        hasImages: false,
        hasFiles: false,
        hasExtraData: false,
        hasProtocols: false,
        hasDispatches: false,
        hasTimeline: false,
      });
    });
  });

  describe('Set Active functionality', () => {
    const mockCall = {
      CallId: 'test-call-id',
      Name: 'Test Call',
      Number: 'C2024001',
      Priority: 2,
      Type: 'Emergency',
      Address: '123 Main St',
      Latitude: '40.7128',
      Longitude: '-74.0060',
      NotesCount: 0,
      ImgagesCount: 0,
      FileCount: 0,
    };

    it('should show "Set Active" button when call is not the active call', () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' }, // Different call is active
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByText, getAllByText, debug, getByTestId } = render(<CallDetail />);

      // Debug the rendered elements
      debug();

      // Should show "Set Active" button - try finding by testID first
      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();
    });

    it('should not show "Set Active" button when call is already the active call', () => {
      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'test-call-id' }, // Same call is active
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { queryByText } = render(<CallDetail />);

      // Should not show "Set Active" button
      expect(queryByText('call_detail.set_active')).toBeNull();
    });

    it('should not show "Set Active" button when there is no active unit', () => {
      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' }, // Different call is active
          activeUnit: null, // No active unit
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { queryByText, queryByTestId } = render(<CallDetail />);

      // Should not show "Set Active" button when no active unit
      expect(queryByText('call_detail.set_active')).toBeNull();
      expect(queryByTestId('button-call_detail.set_active')).toBeNull();
    });

    it('should open status bottom sheet when "Set Active" button is pressed', async () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();
      const mockSetActiveCall = jest.fn().mockResolvedValue(undefined);
      const mockShowToast = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' }, // Different call is active
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      // Mock the core store getState method
      useCoreStore.getState = jest.fn().mockReturnValue({
        setActiveCall: mockSetActiveCall,
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseToastStore.mockImplementation((selector: any) => {
        const store = { showToast: mockShowToast };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByTestId } = render(<CallDetail />);

      // Press the "Set Active" button
      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();
      fireEvent.press(setActiveButton);

      await waitFor(() => {
        // Should call setActiveCall with the call ID
        expect(mockSetActiveCall).toHaveBeenCalledWith(mockCall.CallId);

        // Should call setSelectedCall with the current call
        expect(mockSetSelectedCall).toHaveBeenCalledWith(mockCall);

        // Should call setIsOpen with true but no pre-selected status (for status selection)
        expect(mockSetIsOpen).toHaveBeenCalledWith(true);

        // Should show success toast
        expect(mockShowToast).toHaveBeenCalledWith('success', 'call_detail.set_active_success');
      });
    });

    it('should show loading state when setting call as active', async () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();
      let resolveSetActiveCall: () => void;
      const mockSetActiveCall = jest.fn().mockImplementation(() => {
        return new Promise<void>((resolve) => {
          resolveSetActiveCall = resolve;
        });
      });
      const mockShowToast = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' },
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      useCoreStore.getState = jest.fn().mockReturnValue({
        setActiveCall: mockSetActiveCall,
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseToastStore.mockImplementation((selector: any) => {
        const store = { showToast: mockShowToast };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByTestId, queryByTestId } = render(<CallDetail />);

      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();

      // Button should be enabled initially
      expect(setActiveButton.props.disabled).toBe(false);

      // Press the button
      fireEvent.press(setActiveButton);

      // The pending operation keeps a native busy indicator, without an SVG
      // transform animation, and cannot advance the status sheet early.
      await waitFor(() => {
        expect(setActiveButton.props.disabled).toBe(true);
        expect(getByTestId('set-active-loading').props.color).toBe('white');
      });
      expect(mockSetIsOpen).not.toHaveBeenCalled();
      expect(mockSetSelectedCall).not.toHaveBeenCalled();

      // Resolve the promise to complete the operation
      resolveSetActiveCall!();

      // Completion removes the busy indicator and preserves normal next-step
      // behavior; this is not a simulated native runtime success claim.
      await waitFor(() => {
        expect(setActiveButton.props.disabled).toBe(false);
        expect(mockSetSelectedCall).toHaveBeenCalledWith(mockCall);
        expect(mockSetIsOpen).toHaveBeenCalledWith(true);
        expect(queryByTestId('set-active-loading')).toBeNull();
      });
    });

    it('should disable button during loading and re-enable after error', async () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();
      const mockSetActiveCall = jest.fn().mockRejectedValue(new Error('Network error'));
      const mockShowToast = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' },
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      useCoreStore.getState = jest.fn().mockReturnValue({
        setActiveCall: mockSetActiveCall,
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseToastStore.mockImplementation((selector: any) => {
        const store = { showToast: mockShowToast };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByTestId } = render(<CallDetail />);

      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();

      // Button should be enabled initially
      expect(setActiveButton.props.disabled).toBe(false);

      // Press the button
      fireEvent.press(setActiveButton);

      // Wait for the error to be handled and button to be re-enabled
      await waitFor(() => {
        expect(mockShowToast).toHaveBeenCalledWith('error', 'call_detail.set_active_error');
        expect(setActiveButton.props.disabled).toBe(false);
      });
    });

    it('should handle error when setting call as active fails', async () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();
      const mockSetActiveCall = jest.fn().mockRejectedValue(new Error('Network error'));
      const mockShowToast = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' }, // Different call is active
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 2, Type: 1, StateId: 2, Text: 'En Route', BColor: '#f8ac59', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      // Mock the core store getState method to return a failing setActiveCall
      useCoreStore.getState = jest.fn().mockReturnValue({
        setActiveCall: mockSetActiveCall,
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseToastStore.mockImplementation((selector: any) => {
        const store = { showToast: mockShowToast };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByTestId } = render(<CallDetail />);

      // Press the "Set Active" button
      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();
      fireEvent.press(setActiveButton);

      await waitFor(() => {
        // Should call setActiveCall with the call ID
        expect(mockSetActiveCall).toHaveBeenCalledWith(mockCall.CallId);

        // Should show error toast
        expect(mockShowToast).toHaveBeenCalledWith('error', 'call_detail.set_active_error');

        // Should not open status bottom sheet when there's an error
        expect(mockSetSelectedCall).not.toHaveBeenCalled();
        expect(mockSetIsOpen).not.toHaveBeenCalled();
      });
    });

    it('should select the first available status if no "En Route" status is found', async () => {
      const mockSetIsOpen = jest.fn();
      const mockSetSelectedCall = jest.fn();
      const mockSetActiveCall = jest.fn().mockResolvedValue(undefined);
      const mockShowToast = jest.fn();

      mockUseCallDetailStore.mockImplementation((selector: any) => {
        const store = {
          call: mockCall,
          callExtraData: null,
          callPriority: null,
          isLoading: false,
          error: null,
          fetchCallDetail: jest.fn(),
          reset: jest.fn(),
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseCoreStore.mockImplementation((selector: any) => {
        const store = {
          activeCall: { CallId: 'different-call-id' }, // Different call is active
          activeUnit: { UnitId: 'test-unit-id', Name: 'Unit 1' }, // Active unit exists
          activeStatuses: {
            UnitType: '1',
            StatusId: '1',
            Statuses: [
              { Id: 1, Type: 1, StateId: 1, Text: 'Available', BColor: '#449d44', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
              { Id: 3, Type: 1, StateId: 3, Text: 'On Scene', BColor: '#ed5565', Color: '#fff', Gps: false, Note: 0, Detail: 0 },
            ],
          },
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      // Mock the core store getState method
      useCoreStore.getState = jest.fn().mockReturnValue({
        setActiveCall: mockSetActiveCall,
      });

      mockUseStatusBottomSheetStore.mockImplementation((selector: any) => {
        const store = {
          setIsOpen: mockSetIsOpen,
          setSelectedCall: mockSetSelectedCall,
        };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      mockUseToastStore.mockImplementation((selector: any) => {
        const store = { showToast: mockShowToast };
        if (selector) {
          return selector(store);
        }
        return store;
      });

      const { getByTestId } = render(<CallDetail />);

      // Press the "Set Active" button
      const setActiveButton = getByTestId('button-call_detail.set_active');
      expect(setActiveButton).toBeTruthy();
      fireEvent.press(setActiveButton);

      await waitFor(() => {
        // Should call setActiveCall with the call ID
        expect(mockSetActiveCall).toHaveBeenCalledWith(mockCall.CallId);

        // Should call setSelectedCall with the current call
        expect(mockSetSelectedCall).toHaveBeenCalledWith(mockCall);

        // Should call setIsOpen with true but no pre-selected status (for status selection)
        expect(mockSetIsOpen).toHaveBeenCalledWith(true);

        // Should show success toast
        expect(mockShowToast).toHaveBeenCalledWith('success', 'call_detail.set_active_success');
      });
    });
  });

  describe('Destination POI', () => {
    const callWithDestination = {
      CallId: 'test-call-id',
      Name: 'Test Call',
      Number: 'C2024001',
      Priority: 2,
      Type: 'Emergency',
      Address: '123 Main St',
      Latitude: '40.7128',
      Longitude: '-74.0060',
      DestinationName: 'Central Hospital',
      DestinationAddress: '789 Hospital Rd',
      DestinationLatitude: 41.5,
      DestinationLongitude: -73.5,
      NotesCount: 0,
      ImgagesCount: 0,
      FileCount: 0,
    };

    const callWithoutDestination = {
      CallId: 'test-call-id',
      Name: 'Test Call',
      Number: 'C2024001',
      Priority: 2,
      Type: 'Emergency',
      Address: '123 Main St',
      Latitude: '40.7128',
      Longitude: '-74.0060',
      NotesCount: 0,
      ImgagesCount: 0,
      FileCount: 0,
    };

    const mockDetailStore = (call: unknown) => {
      const store = {
        call,
        callExtraData: null,
        callPriority: null,
        isLoading: false,
        error: null,
        fetchCallDetail: jest.fn(),
        reset: jest.fn(),
      };
      mockUseCallDetailStore.mockImplementation((selector: any) => (selector ? selector(store) : store));
    };

    it('should show the map toggle and destination route button when the call has a destination POI', async () => {
      mockDetailStore(callWithDestination);

      const { getByTestId } = render(<CallDetail />);

      await waitFor(() => {
        expect(getByTestId('call-detail-map-toggle-call')).toBeTruthy();
        expect(getByTestId('call-detail-map-toggle-destination')).toBeTruthy();
        expect(getByTestId('call-detail-route-destination-button')).toBeTruthy();
      });
    });

    it('should not show the map toggle or destination route button when the call has no destination POI', () => {
      mockDetailStore(callWithoutDestination);

      const { queryByTestId } = render(<CallDetail />);

      expect(queryByTestId('call-detail-map-toggle-call')).toBeNull();
      expect(queryByTestId('call-detail-map-toggle-destination')).toBeNull();
      expect(queryByTestId('call-detail-route-destination-button')).toBeNull();
    });

    it('should open the call location in the full-screen map when the static map is pressed', async () => {
      mockDetailStore(callWithoutDestination);

      const { getByTestId, queryByTestId } = render(<CallDetail />);

      expect(queryByTestId('full-screen-call-map')).toBeNull();
      fireEvent.press(await waitFor(() => getByTestId('call-detail-static-map')));

      const fullScreenMap = getByTestId('full-screen-call-map');
      expect(fullScreenMap.props).toMatchObject({
        latitude: 40.7128,
        longitude: -74.006,
        title: 'Test Call',
        address: '123 Main St',
      });
    });

    it('should route to the destination POI coordinates when the destination route button is pressed', async () => {
      mockDetailStore(callWithDestination);

      const { getByTestId } = render(<CallDetail />);

      const destinationButton = await waitFor(() => getByTestId('call-detail-route-destination-button'));
      fireEvent.press(destinationButton);

      await waitFor(() => {
        // Routes to the DESTINATION coordinates (41.5, -73.5), not the call's own location,
        // using the current user location (40.7128, -74.0060) as the origin.
        expect(mockOpenMapsWithDirections).toHaveBeenCalledWith(41.5, -73.5, 'Central Hospital', 40.7128, -74.006);
      });
    });
  });

  describe('Route to the call location', () => {
    type CallDetailState = ReturnType<typeof useCallDetailStore.getState>;
    type ToastState = ReturnType<typeof useToastStore.getState>;
    const mockShowToast = jest.fn();

    const renderWithCall = (call: Record<string, unknown>) => {
      // Only the fields the screen reads; the rest of the store is never touched by these tests.
      const store = {
        call: { CallId: 'test-call-id', Name: 'Test Call', Number: 'C2024001', Priority: 2, Type: 'Emergency', NotesCount: 0, ImgagesCount: 0, FileCount: 0, ...call },
        callExtraData: null,
        callPriority: null,
        isLoading: false,
        error: null,
        fetchCallDetail: jest.fn(),
        reset: jest.fn(),
      } as unknown as CallDetailState;
      mockUseCallDetailStore.mockImplementation((selector?: (state: CallDetailState) => unknown) => (selector ? selector(store) : store));
      const toastStore = { showToast: mockShowToast } as unknown as ToastState;
      mockUseToastStore.mockImplementation((selector?: (state: ToastState) => unknown) => (selector ? selector(toastStore) : toastStore));
      return render(<CallDetail />);
    };

    beforeEach(() => {
      mockShowToast.mockClear();
    });

    it('routes to the call coordinates with the address as label and fallback', async () => {
      const { getByTestId } = renderWithCall({ Address: '123 Main St', Latitude: '40.7128', Longitude: '-74.0060' });

      // The Button mock derives its testID from the label: 'button-' + ' common.route'.
      fireEvent.press(await waitFor(() => getByTestId('button--common.route')));

      await waitFor(() => {
        expect(mockOpenMapsWithDirections).toHaveBeenCalledWith(40.7128, -74.006, '123 Main St', 40.7128, -74.006, '123 Main St');
      });
    });

    it('routes by address when the call has no coordinates', async () => {
      const { getByTestId } = renderWithCall({ Address: 'Grand-Place 1, 1000 Bruxelles', Latitude: '', Longitude: '' });

      // The Button mock derives its testID from the label: 'button-' + ' common.route'.
      fireEvent.press(await waitFor(() => getByTestId('button--common.route')));

      await waitFor(() => {
        expect(mockOpenMapsWithDirections).toHaveBeenCalledWith(null, null, 'Grand-Place 1, 1000 Bruxelles', 40.7128, -74.006, 'Grand-Place 1, 1000 Bruxelles');
      });
      expect(mockShowToast).not.toHaveBeenCalledWith('error', 'call_detail.no_location_for_routing');
    });

    it('keeps a withheld address out of the navigation hand-off', async () => {
      const { getByTestId } = renderWithCall({ Address: 'REDACTED', RedactedFields: ['calls.address'], Latitude: '40.7128', Longitude: '-74.0060' });

      // The Button mock derives its testID from the label: 'button-' + ' common.route'.
      fireEvent.press(await waitFor(() => getByTestId('button--common.route')));

      await waitFor(() => {
        expect(mockOpenMapsWithDirections).toHaveBeenCalledWith(40.7128, -74.006, 'call_detail.call_location', 40.7128, -74.006, '');
      });
    });

    it('reports no location when there are neither coordinates nor a usable address', async () => {
      const { getByTestId } = renderWithCall({ Address: 'REDACTED', RedactedFields: ['calls.address'], Latitude: '', Longitude: '' });

      // The Button mock derives its testID from the label: 'button-' + ' common.route'.
      fireEvent.press(await waitFor(() => getByTestId('button--common.route')));

      await waitFor(() => {
        expect(mockShowToast).toHaveBeenCalledWith('error', 'call_detail.no_location_for_routing');
      });
      expect(mockOpenMapsWithDirections).not.toHaveBeenCalled();
    });
  });

  describe('Timeline activity link markers', () => {
    const renderTimeline = (activity: Record<string, unknown>[]) => {
      const store = {
        call: { CallId: 'test-call-id', Name: 'Test Call', Number: 'C2024001', Priority: 1, Type: 'Fire', Address: '123 Main St', Latitude: null, Longitude: null },
        callExtraData: { Protocols: [], Dispatches: [], Activity: activity },
        callPriority: { Name: 'High', Color: '#ff0000' },
        isLoading: false,
        error: null,
        fetchCallDetail: jest.fn(),
        reset: jest.fn(),
      };
      mockUseCallDetailStore.mockImplementation((selector: any) => (selector ? selector(store) : store));
      mockSelectedTabKey = 'timeline';

      return render(<CallDetail />);
    };

    const activityEntry = (StatusText: string, DestinationSource?: number | null) => ({
      Id: StatusText,
      Timestamp: '2024-01-01T12:00:00Z',
      Type: 'Unit',
      Name: 'Engine 1',
      Group: 'Station 1',
      Note: '',
      StatusText,
      StatusColor: '#000000',
      ...(DestinationSource === undefined ? {} : { DestinationSource }),
    });

    it.each([[2], [3], [4]])('should mark a status auto-linked from source %p', (source) => {
      const { getByTestId, queryByTestId, toJSON } = renderTimeline([activityEntry('Responding', source)]);

      // The mocked Text renders bare strings, so assert on the tree rather than getByText.
      expect(JSON.stringify(toJSON())).toContain('Responding');
      const marker = getByTestId('activity-link-marker-auto');
      expect(marker.props.accessibilityLabel).toBe('call_detail.activity_link.auto');
      expect(marker.props.accessibilityHint).toBe('call_detail.activity_link.auto_hint');
      expect(marker.findByType('badge-text' as any).props.children).toBe('call_detail.activity_link.auto');
      expect(queryByTestId('activity-link-marker-inferred')).toBeNull();
    });

    it('should mark an inferred status (source 5)', () => {
      const { getByTestId, queryByTestId } = renderTimeline([activityEntry('On Scene', 5)]);

      const marker = getByTestId('activity-link-marker-inferred');
      expect(marker.props.accessibilityLabel).toBe('call_detail.activity_link.inferred');
      expect(marker.props.accessibilityHint).toBe('call_detail.activity_link.inferred_hint');
      expect(marker.findByType('badge-text' as any).props.children).toBe('call_detail.activity_link.inferred');
      expect(queryByTestId('activity-link-marker-auto')).toBeNull();
    });

    it.each([[1], [null], [undefined]])('should not mark a status with source %p', (source) => {
      const { queryByTestId, toJSON } = renderTimeline([activityEntry('Available', source)]);

      expect(JSON.stringify(toJSON())).toContain('Available');
      expect(queryByTestId('activity-link-marker-auto')).toBeNull();
      expect(queryByTestId('activity-link-marker-inferred')).toBeNull();
    });

    it('should mark only the entries that were auto-linked or inferred', () => {
      const { getAllByTestId, toJSON } = renderTimeline([activityEntry('Available', 1), activityEntry('Responding', 3), activityEntry('On Scene', 5), activityEntry('Dispatched')]);

      expect(JSON.stringify(toJSON())).toContain('Dispatched');
      expect(getAllByTestId('activity-link-marker-auto')).toHaveLength(1);
      expect(getAllByTestId('activity-link-marker-inferred')).toHaveLength(1);
    });
  });

  describe('Dispatched tab unit type icons', () => {
    const renderDispatched = (dispatches: Record<string, unknown>[]) => {
      const store = {
        call: { CallId: 'test-call-id', Name: 'Test Call', Number: 'C2024001', Priority: 1, Type: 'Fire', Address: '123 Main St', Latitude: null, Longitude: null },
        callExtraData: { Protocols: [], Dispatches: dispatches, Activity: [] },
        callPriority: { Name: 'High', Color: '#ff0000' },
        isLoading: false,
        error: null,
        fetchCallDetail: jest.fn(),
        reset: jest.fn(),
      };
      mockUseCallDetailStore.mockImplementation((selector: any) => (selector ? selector(store) : store));
      mockSelectedTabKey = 'dispatched';

      return render(<CallDetail />);
    };

    // The icon is decorative (hidden from accessibility services), so queries must opt in to hidden elements.
    const hidden = { includeHiddenElements: true };

    it('shows the uploaded type icon for a unit row and nothing for other rows', () => {
      const { getByTestId, queryByTestId, toJSON } = renderDispatched([
        { Id: '1', Type: 'Unit', Name: 'Ambulance 1', Group: 'Station 1', TypeIconUrl: 'https://cdn.example.test/ambulance.png', TypeMapIcon: 'ambulance' },
        { Id: '2', Type: 'Personnel', Name: 'Jane Doe', Group: 'Station 1' },
      ]);

      expect(JSON.stringify(toJSON())).toContain('Ambulance 1');
      expect(getByTestId('dispatched-unit-type-icon-0', hidden).props.source).toEqual({ uri: 'https://cdn.example.test/ambulance.png' });
      expect(queryByTestId('dispatched-unit-type-icon-1', hidden)).toBeNull();
    });

    it('falls back to the built-in map icon when the type has no upload', () => {
      const { getByTestId } = renderDispatched([{ Id: '1', Type: 'Unit', Name: 'MUG 1', Group: 'Station 1', TypeIconUrl: null, TypeMapIcon: 'cartwo' }]);

      expect(getByTestId('dispatched-unit-type-icon-0', hidden).props.source).toBeTruthy();
      expect(getByTestId('dispatched-unit-type-icon-0', hidden).props.source).not.toEqual(expect.objectContaining({ uri: expect.any(String) }));
    });

    it('renders unit rows from older servers without the icon fields', () => {
      const { queryByTestId, toJSON } = renderDispatched([{ Id: '1', Type: 'Unit', Name: 'Engine 1', Group: 'Station 1' }]);

      expect(JSON.stringify(toJSON())).toContain('Engine 1');
      expect(queryByTestId('dispatched-unit-type-icon-0', hidden)).toBeNull();
    });
  });

  describe('Header call type icon', () => {
    const renderWithCall = (callOverrides: Record<string, unknown>) => {
      const store = {
        call: { CallId: 'test-call-id', Name: 'Test Call', Number: 'C2024001', Priority: 1, Type: 'Fire', Address: '123 Main St', Latitude: null, Longitude: null, ...callOverrides },
        callExtraData: { Protocols: [], Dispatches: [], Activity: [] },
        callPriority: { Name: 'High', Color: '#ff0000' },
        isLoading: false,
        error: null,
        fetchCallDetail: jest.fn(),
        reset: jest.fn(),
      };
      mockUseCallDetailStore.mockImplementation((selector: any) => (selector ? selector(store) : store));

      return render(<CallDetail />);
    };

    // The icon is decorative (hidden from accessibility services), so queries must opt in to hidden elements.
    const hidden = { includeHiddenElements: true };

    it('shows the uploaded call type icon next to the call name', () => {
      const { getByTestId } = renderWithCall({ TypeIconUrl: 'https://cdn.example.test/fire.png', TypeMapIcon: 'fire' });

      expect(getByTestId('call-detail-type-icon', hidden).props.source).toEqual({ uri: 'https://cdn.example.test/fire.png' });
    });

    it('shows no icon for a call from an older server', () => {
      const { queryByTestId, toJSON } = renderWithCall({});

      expect(JSON.stringify(toJSON())).toContain('Test Call');
      expect(queryByTestId('call-detail-type-icon', hidden)).toBeNull();
    });
  });
});
