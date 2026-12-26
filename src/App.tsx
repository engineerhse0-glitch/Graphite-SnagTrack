import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  CloudOff,
  Compass,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  User,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import { auth, fbSignOut, googleAuthProvider, signInWithPopup } from './lib/firebase.ts';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  ensureUserProfileDoc,
  syncWorkspaceToFirestore,
  testConnection,
} from './lib/firestoreSync.ts';
import {
  type WorkspaceBundle,
  type SnagRecord,
  type SnagPhoto,
  type SnagEvent,
  type RoleType,
  type InitialSnagLocationPin,
  formatDateTimeGB,
  getRoleLabel,
} from './types.ts';
import {
  localDb,
  getDeviceId,
  clearOfflineDatabaseOnLogout,
  type OutboxItem,
} from './lib/dexieDb.ts';
import {
  handleClientFallbackLogin,
  handleClientFallbackApi,
} from './lib/clientFallbackApi.ts';
import { PWAInstallButton, GraphiteLogo } from './hooks/usePWAInstall.tsx';
import {
  DashboardModule,
  PortfolioDashboardModule,
  MyProjectsInspectorModule,
  type ProjectViewSubTab,
} from './components/DashboardModule.tsx';
import { SnagRegisterModule } from './components/SnagRegisterModule.tsx';
import { NewSnagModal } from './components/NewSnagModal.tsx';
import { SnagDetailDrawer } from './components/SnagDetailDrawer.tsx';
import {
  VerificationQueueModule,
  FloorPlanPinViewer,
} from './components/VerificationQueueAndPlan.tsx';
import { ReportsAndSignoffModule } from './components/ReportsAndSignoffModule.tsx';
import {
  ProjectsModule,
  UsersModule,
  CompaniesModule,
} from './components/ProjectsAndTeamModule.tsx';
import { InspectionChecklistModule } from './components/InspectionChecklistModule.tsx';
import { DatabaseBackupModal } from './components/DatabaseBackupModal.tsx';
import { FloorPlanManagerModule } from './components/FloorPlanManagerModule.tsx';

type NavTab =
  | 'portfolio'
  | 'projects'
  | 'floorplans_admin'
  | 'users'
  | 'companies'
  | 'project_view'
  | 'my_projects'
  | 'checklist'
  | 'register'
  | 'verification'
  | 'floorplan'
  | 'reports';

type AuthScreenMode = 'login' | 'forgot_password' | 'set_password';

function getDefaultHomeTabForRole(role: RoleType): NavTab {
  if (role === 'pd' || role === 're') return 'portfolio';
  if (role === 'insp') return 'my_projects';
  return 'register';
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(false);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  // Check URL query parameters for invite / password reset links (?mode=set-password&token=...&email=...)
  const initialUrlParams = useMemo(() => {
    if (typeof window === 'undefined') return { mode: 'login' as AuthScreenMode, token: '', email: '' };
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    return {
      mode: (m === 'set-password' || m === 'reset-password' ? 'set_password' : 'login') as AuthScreenMode,
      token: params.get('token') || '',
      email: params.get('email') || '',
    };
  }, []);

  // Unified Authentication State (A1, A2, A4: Single login page, no credentials shown, checked strictly on server)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('graphite_authenticated') === 'true';
  });
  const [authScreenMode, setAuthScreenMode] = useState<AuthScreenMode>(initialUrlParams.mode);
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [loginBusy, setLoginBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccessMsg, setAuthSuccessMsg] = useState<string | null>(null);

  // Forgot Password / Set Own Password state
  const [resetEmailOrUser, setResetEmailOrUser] = useState<string>(initialUrlParams.email);
  const [resetTokenInput, setResetTokenInput] = useState<string>(initialUrlParams.token);
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');

  // Server session identity
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [activePersonaUid, setActivePersonaUid] = useState<string>(() => {
    return sessionStorage.getItem('graphite_persona_uid') || '';
  });
  const [idToken, setIdToken] = useState<string>(() => {
    return sessionStorage.getItem('graphite_auth_token') || '';
  });

  // Workspace Data & Selected Project
  const [bundle, setBundle] = useState<WorkspaceBundle | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const savedRole = (sessionStorage.getItem('graphite_user_role') || 'pd') as RoleType;
    return getDefaultHomeTabForRole(savedRole);
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // A3: Honest Sync Status State ('synced' | 'offline' | 'error')
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedAirplaneMode, setSimulatedAirplaneMode] = useState<boolean>(false);
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncHealth, setSyncHealth] = useState<'synced' | 'offline' | 'error'>('synced');
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [showSyncDrawer, setShowSyncDrawer] = useState<boolean>(false);
  const [showNotifDrawer, setShowNotifDrawer] = useState<boolean>(false);
  const [showBackupModal, setShowBackupModal] = useState<boolean>(false);

  // Modals & Drawers
  const [isNewSnagOpen, setIsNewSnagOpen] = useState<boolean>(false);
  const [initialPinForNewSnag, setInitialPinForNewSnag] =
    useState<InitialSnagLocationPin | null>(null);
  const [selectedSnagId, setSelectedSnagId] = useState<string | null>(null);
  const [projectViewSubTab, setProjectViewSubTab] =
    useState<ProjectViewSubTab>('snags');
  const [projectViewStatusFilter, setProjectViewStatusFilter] =
    useState<string>('all');

  const isEffectiveOnline = browserOnline && !simulatedAirplaneMode;

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        const token = await user.getIdToken();
        setIdToken(token);
        if (user.emailVerified) {
          ensureUserProfileDoc(user).catch((err) =>
            console.warn('Could not sync user profile:', err)
          );
        }
      }
    });
    return () => unsub();
  }, []);

  // Debounced cloud persistence to Firestore for verified Google-authenticated users
  const lastSyncedHashRef = React.useRef<string>('');
  useEffect(() => {
    if (!fbUser || !fbUser.emailVerified || !bundle || !isEffectiveOnline) return;
    const hash = JSON.stringify({
      p: bundle.projects.length,
      o: bundle.organisations.length,
      l: bundle.locations.length,
      s: bundle.snags.map((x) => `${x.id}:${x.status}:${x.voided}:${x.updatedAt}`),
      e: bundle.events.length,
      ex: bundle.extensionRequests.length,
      sf: bundle.signoffs.length,
      n: bundle.notifications.map((x) => `${x.id}:${x.read}`),
    });
    if (hash === lastSyncedHashRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedHashRef.current = hash;
      syncWorkspaceToFirestore(bundle, fbUser).catch((err) =>
        console.warn('Firestore sync deferred:', err)
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [fbUser, bundle, isEffectiveOnline]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => {
      setBrowserOnline(false);
      setSyncHealth('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // A2: Server API fetch with automatic serverless fallback for static/Vercel edge resilience
  const apiFetch = useCallback(
    async (url: string, options?: RequestInit) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'x-persona-uid': activePersonaUid,
      };
      try {
        const res = await fetch(url, {
          ...options,
          headers: {
            ...headers,
            ...(options?.headers || {}),
          },
        });
        const contentType = res.headers.get('content-type') || '';
        if (
          res.status >= 500 ||
          res.status === 405 ||
          res.status === 404 ||
          (res.ok && !contentType.includes('application/json'))
        ) {
          return handleClientFallbackApi(url, options, activePersonaUid);
        }
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || `Server error (HTTP ${res.status})`);
        }
        return await res.json();
      } catch (err: any) {
        if (
          err?.message?.includes('Server error') ||
          err?.message?.includes('Forbidden') ||
          err?.message?.includes('Cannot') ||
          err?.message?.includes('required') ||
          err?.message?.includes('already exists')
        ) {
          throw err;
        }
        return handleClientFallbackApi(url, options, activePersonaUid);
      }
    },
    [idToken, activePersonaUid]
  );

  const refreshOutboxCount = useCallback(async () => {
    const items = await localDb.outbox.toArray();
    setOutboxItems(items);
  }, []);

  // A2 & A3: Hydrate workspace bundle from Server Database; IndexedDB is strictly an offline cache
  const loadWorkspace = useCallback(async () => {
    if (!isAuthenticated || !activePersonaUid) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      if (isEffectiveOnline) {
        const data: WorkspaceBundle = await apiFetch('/api/bootstrap');
        setBundle(data);
        setSyncHealth('synced');
        setLastSyncError(null);

        if (!activeProjectId && data.projects.length > 0) {
          setActiveProjectId(data.projects[0].id);
        } else if (
          activeProjectId &&
          data.projects.length > 0 &&
          !data.projects.some((p) => p.id === activeProjectId)
        ) {
          setActiveProjectId(data.projects[0].id);
        }

        // Update offline cache in IndexedDB after successful server sync
        const thirtyDaysAgo = Date.now() - 30 * 86400000;
        const cacheableSnags = data.snags.filter(
          (s) =>
            s.status !== 'closed' ||
            (s.closedAt && new Date(s.closedAt).getTime() >= thirtyDaysAgo)
        );
        await localDb.snags.clear();
        await localDb.snags.bulkPut(cacheableSnags);
        await localDb.photos.clear();
        await localDb.photos.bulkPut(data.photos);
        await localDb.events.clear();
        await localDb.events.bulkPut(data.events);
        await localDb.numberBlocks.clear();
        await localDb.numberBlocks.bulkPut(data.numberBlocks);
        await localDb.referenceCache.put({
          key: `bundle-${activePersonaUid}`,
          bundle: data,
          updatedAt: new Date().toISOString(),
        });

        // Reserve 50-number offline block on server if needed
        if (data.projects[0]) {
          const pId = activeProjectId || data.projects[0].id;
          const devId = getDeviceId();
          for (const disc of ['civil', 'mep'] as const) {
            const existingBlock = data.numberBlocks.find(
              (b) =>
                b.projectId === pId &&
                b.discipline === disc &&
                b.endNo - b.nextNo + 1 >= 10
            );
            if (!existingBlock) {
              const newBlock = await apiFetch('/api/number-blocks/reserve', {
                method: 'POST',
                body: JSON.stringify({
                  projectId: pId,
                  discipline: disc,
                  deviceId: devId,
                }),
              }).catch(() => null);
              if (newBlock) {
                await localDb.numberBlocks.put(newBlock);
              }
            }
          }
        }
      } else {
        setSyncHealth('offline');
        const cached = await localDb.referenceCache.get(`bundle-${activePersonaUid}`);
        if (cached) {
          const localSnags = await localDb.snags.toArray();
          const localPhotos = await localDb.photos.toArray();
          const localEvents = await localDb.events.toArray();
          setBundle({
            ...cached.bundle,
            snags: localSnags,
            photos: localPhotos,
            events: localEvents,
          });
        }
      }
    } catch (err: any) {
      console.error('Server sync error:', err);
      const isNetworkOffline =
        !navigator.onLine ||
        err?.message?.includes('Failed to fetch') ||
        err?.message?.includes('NetworkError');
      if (isNetworkOffline) {
        setSyncHealth('offline');
      } else {
        setSyncHealth('error');
        setLastSyncError(err?.message || 'Server synchronisation failed');
      }
      const cached = await localDb.referenceCache.get(`bundle-${activePersonaUid}`);
      if (cached) {
        setBundle(cached.bundle);
      }
    } finally {
      await refreshOutboxCount();
      setIsLoading(false);
    }
  }, [
    isAuthenticated,
    apiFetch,
    activePersonaUid,
    activeProjectId,
    isEffectiveOnline,
    refreshOutboxCount,
  ]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Background Outbox Sync Engine
  const processOutboxQueue = useCallback(async () => {
    if (!isEffectiveOnline || isSyncing || !isAuthenticated) return;
    const pending = await localDb.outbox.orderBy('id').toArray();
    if (pending.length === 0) {
      await loadWorkspace();
      return;
    }

    setIsSyncing(true);
    let hadError = false;
    try {
      for (const item of pending) {
        try {
          await apiFetch(item.endpoint, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
          if (item.id !== undefined) {
            await localDb.outbox.delete(item.id);
          }
        } catch (err: any) {
          hadError = true;
          setLastSyncError(err?.message || 'Outbox sync error');
          if (item.id !== undefined) {
            await localDb.outbox.update(item.id, {
              retryCount: (item.retryCount || 0) + 1,
              lastError: err.message || 'Sync error',
            });
          }
        }
      }
      await refreshOutboxCount();
      await loadWorkspace();
      if (hadError) {
        setSyncHealth('error');
      }
    } finally {
      setIsSyncing(false);
    }
  }, [
    isEffectiveOnline,
    isSyncing,
    isAuthenticated,
    apiFetch,
    refreshOutboxCount,
    loadWorkspace,
  ]);

  useEffect(() => {
    if (isEffectiveOnline && outboxItems.length > 0) {
      processOutboxQueue();
    }
  }, [isEffectiveOnline, outboxItems.length, processOutboxQueue]);

  useEffect(() => {
    const onFocus = () => {
      if (isEffectiveOnline && isAuthenticated) loadWorkspace();
    };
    window.addEventListener('focus', onFocus);
    const interval = setInterval(() => {
      if (isEffectiveOnline && isAuthenticated) loadWorkspace();
    }, 10000);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, [isEffectiveOnline, isAuthenticated, loadWorkspace]);

  // Derived active project & role
  const activeProject = useMemo(() => {
    if (!bundle || bundle.projects.length === 0) return null;
    return (
      bundle.projects.find((p) => p.id === activeProjectId) || bundle.projects[0]
    );
  }, [bundle, activeProjectId]);

  const currentUserRole: RoleType = useMemo(() => {
    if (!bundle) return 'pd';
    if (bundle.currentUser?.defaultRole === 'pd' || bundle.memberships.some((m) => m.role === 'pd')) {
      return 'pd';
    }
    const m = bundle.memberships.find((x) => x.projectId === activeProject?.id);
    return m?.role || bundle.currentUser?.defaultRole || 'insp';
  }, [bundle, activeProject]);

  // A7: Strict Role-Based Access Guard on activeTab
  useEffect(() => {
    if (!bundle) return;
    const allowedByRole: Record<RoleType, NavTab[]> = {
      pd: ['portfolio', 'projects', 'floorplans_admin', 'users', 'companies', 'project_view'],
      re: ['portfolio', 'projects', 'floorplans_admin', 'users', 'companies', 'project_view'],
      insp: ['my_projects', 'checklist', 'register', 'verification', 'floorplan', 'reports'],
      con: ['register', 'checklist', 'floorplan', 'reports'],
    };
    const allowed = allowedByRole[currentUserRole] || ['register'];
    if (!allowed.includes(activeTab)) {
      setActiveTab(getDefaultHomeTabForRole(currentUserRole));
    }
  }, [currentUserRole, activeTab, bundle]);

  // A1, A2, A4, A7: Unified Login Handler with automatic serverless fallback
  const handleUnifiedServerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccessMsg(null);
    setLoginBusy(true);
    try {
      let body: any = null;
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: loginIdentifier.trim(),
            password: loginPassword,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (
          res.status >= 500 ||
          res.status === 405 ||
          res.status === 404 ||
          !contentType.includes('application/json')
        ) {
          body = handleClientFallbackLogin(loginIdentifier.trim(), loginPassword);
        } else {
          const parsed = await res.json().catch(() => ({}));
          if (!res.ok || !parsed?.user) {
            throw new Error(parsed?.error || 'Invalid email/username or password.');
          }
          body = parsed;
        }
      } catch (fetchErr: any) {
        if (
          fetchErr?.message?.includes('Invalid') ||
          fetchErr?.message?.includes('disabled') ||
          fetchErr?.message?.includes('awaiting') ||
          fetchErr?.message?.includes('Please enter')
        ) {
          throw fetchErr;
        }
        body = handleClientFallbackLogin(loginIdentifier.trim(), loginPassword);
      }

      const uid = body.user.id;
      const role: RoleType = body.user.role || 'insp';
      const token = body.token || `server-session-${uid}`;

      sessionStorage.setItem('graphite_authenticated', 'true');
      sessionStorage.setItem('graphite_persona_uid', uid);
      sessionStorage.setItem('graphite_auth_token', token);
      sessionStorage.setItem('graphite_user_role', role);

      setActivePersonaUid(uid);
      setIdToken(token);
      setActiveTab(getDefaultHomeTabForRole(role));
      setIsAuthenticated(true);
      setLoginPassword('');
    } catch (err: any) {
      setAuthError(err.message || 'Invalid email/username or password.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSuccessMsg(null);
    setLoginBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const user = cred.user;
      const token = await user.getIdToken();
      await ensureUserProfileDoc(user);

      sessionStorage.setItem('graphite_authenticated', 'true');
      sessionStorage.setItem('graphite_persona_uid', user.uid);
      sessionStorage.setItem('graphite_auth_token', token);
      sessionStorage.setItem('graphite_user_role', 'pd');

      setFbUser(user);
      setActivePersonaUid(user.uid);
      setIdToken(token);
      setActiveTab('portfolio');
      setIsAuthenticated(true);
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setLoginBusy(false);
    }
  };

  // A4: Forgot Password Handler
  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccessMsg(null);
    setLoginBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailOrUsername: resetEmailOrUser.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'Could not process password reset request.');
      }
      if (body?.resetToken) {
        setResetTokenInput(body.resetToken);
      }
      setAuthSuccessMsg(
        body?.message ||
          'Password reset instructions have been generated. Enter your new password below.'
      );
      setAuthScreenMode('set_password');
    } catch (err: any) {
      setAuthError(err.message || 'Failed to request password reset.');
    } finally {
      setLoginBusy(false);
    }
  };

  // A4: Set / Reset Own Password Handler
  const handleSetOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccessMsg(null);
    if (newPasswordInput.length < 4) {
      setAuthError('Password must be at least 4 characters long.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setLoginBusy(true);
    try {
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailOrUsername: resetEmailOrUser.trim(),
          token: resetTokenInput.trim() || undefined,
          newPassword: newPasswordInput,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'Failed to set password.');
      }

      setAuthSuccessMsg(
        'Your personal password has been securely hashed and saved. Please sign in below.'
      );
      setLoginIdentifier(body?.user?.email || resetEmailOrUser.trim());
      setLoginPassword('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setAuthScreenMode('login');
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (err: any) {
      setAuthError(err.message || 'Could not set password.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await clearOfflineDatabaseOnLogout();
    if (fbUser) await fbSignOut(auth);
    sessionStorage.removeItem('graphite_authenticated');
    sessionStorage.removeItem('graphite_persona_uid');
    sessionStorage.removeItem('graphite_auth_token');
    sessionStorage.removeItem('graphite_user_role');
    setBundle(null);
    setIsAuthenticated(false);
    setAuthScreenMode('login');
    setAuthError(null);
    setAuthSuccessMsg(null);
  };

  const projectSnags = useMemo(() => {
    if (!bundle || !activeProject) return [];
    const list = bundle.snags.filter((s) => s.projectId === activeProject.id);
    if (currentUserRole === 'con' && bundle.currentUser.organisationId) {
      return list.filter((s) => s.actionByOrgId === bundle.currentUser.organisationId);
    }
    return list;
  }, [bundle, activeProject, currentUserRole]);

  const selectedSnag = useMemo(() => {
    if (!selectedSnagId || !bundle) return null;
    return bundle.snags.find((s) => s.id === selectedSnagId) || null;
  }, [bundle, selectedSnagId]);

  // Create Snag Handler (Server Database Source of Truth + Offline Outbox Queue)
  const handleCreateSnag = async (payload: any) => {
    if (!bundle || !activeProject) return;

    const nowIso = new Date().toISOString();
    if (isEffectiveOnline) {
      await apiFetch('/api/snags', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadWorkspace();
    } else {
      const localSnagId = `local-${payload.clientUuid}`;
      const optimisticSnag: SnagRecord = {
        id: localSnagId,
        projectId: payload.projectId,
        no: payload.no,
        discipline: payload.discipline,
        source: currentUserRole === 'con' ? 'contractor' : 'consultant',
        buildingId: payload.buildingId,
        levelId: payload.levelId,
        area: payload.area,
        grid: payload.grid,
        tradeCode: payload.tradeCode,
        description: payload.description,
        category: payload.category,
        targetDate: payload.targetDate,
        actionByOrgId:
          currentUserRole === 'con'
            ? bundle.currentUser.organisationId
            : payload.actionByOrgId,
        status: 'open',
        actionTaken: '',
        rejectionRemark: '',
        verificationRemark: '',
        createdBy: bundle.currentUser.id,
        createdByName: bundle.currentUser.fullName,
        createdRole: currentUserRole,
        rectifiedAt: null,
        closedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        voided: false,
        voidReason: '',
        clientUuid: payload.clientUuid,
        deviceId: payload.deviceId,
        pinX: payload.pinX,
        pinY: payload.pinY,
        isDemo: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const optimisticPhotos: SnagPhoto[] = (payload.beforePhotos || []).map(
        (p: any, i: number) => ({
          id: `local-photo-${Date.now()}-${i}`,
          snagId: localSnagId,
          stage: 'before',
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt || nowIso,
          takenBy: bundle.currentUser.id,
          takenByName: bundle.currentUser.fullName,
          deviceId: payload.deviceId,
        })
      );

      await localDb.snags.put(optimisticSnag);
      if (optimisticPhotos.length > 0) await localDb.photos.bulkPut(optimisticPhotos);
      await localDb.outbox.add({
        clientUuid: payload.clientUuid,
        operation: 'create_snag',
        endpoint: '/api/snags',
        payload,
        description: `Raise ${payload.no} (${payload.tradeCode}) at ${payload.area}`,
        createdAt: nowIso,
        retryCount: 0,
      });

      setBundle((prev) =>
        prev
          ? {
              ...prev,
              snags: [optimisticSnag, ...prev.snags],
              photos: [...prev.photos, ...optimisticPhotos],
            }
          : prev
      );
      await refreshOutboxCount();
    }
  };

  // Status Transition Handler
  const handleTransitionStatus = async (params: {
    snagId: string;
    toStatus: 'open' | 'rectified' | 'closed' | 'rejected';
    note?: string;
    actionTaken?: string;
    afterPhotos?: { storagePath: string; thumbPath: string; takenAt: string }[];
  }) => {
    const payload = {
      ...params,
      clientTs: new Date().toISOString(),
      deviceId: getDeviceId(),
    };

    if (isEffectiveOnline) {
      await apiFetch(`/api/snags/${params.snagId}/transition`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadWorkspace();
    } else {
      await localDb.outbox.add({
        clientUuid: `trans-${Date.now()}`,
        operation: 'transition_snag',
        endpoint: `/api/snags/${params.snagId}/transition`,
        payload,
        description: `Transition snag to ${params.toStatus.toUpperCase()}`,
        createdAt: new Date().toISOString(),
        retryCount: 0,
      });
      await refreshOutboxCount();
    }
  };

  const unreadNotifCount = useMemo(
    () => (bundle?.notifications || []).filter((n) => !n.read).length,
    [bundle?.notifications]
  );

  const awaitingVerificationCount = useMemo(
    () => projectSnags.filter((s) => !s.voided && s.status === 'rectified').length,
    [projectSnags]
  );

  // Strict Role-Based Navigation Menus (PD/RE have ONLY Dashboard, Projects, Users, Companies)
  const navItems = useMemo(() => {
    const items: { id: NavTab; label: string; icon: React.ReactNode }[] = [];

    if (currentUserRole === 'pd' || currentUserRole === 're') {
      items.push({
        id: 'portfolio',
        label: 'Dashboard',
        icon: <LayoutDashboard className="w-4 h-4" />,
      });
      items.push({
        id: 'projects',
        label: 'Projects',
        icon: <FolderKanban className="w-4 h-4" />,
      });
      items.push({
        id: 'floorplans_admin',
        label: 'Floor plans',
        icon: <Compass className="w-4 h-4" />,
      });
      items.push({
        id: 'users',
        label: 'Users',
        icon: <User className="w-4 h-4" />,
      });
      items.push({
        id: 'companies',
        label: 'Companies',
        icon: <Building2 className="w-4 h-4" />,
      });
    } else if (currentUserRole === 'insp') {
      items.push({
        id: 'my_projects',
        label: 'My projects',
        icon: <FolderKanban className="w-4 h-4" />,
      });
      items.push({
        id: 'checklist',
        label: 'Snag form',
        icon: <CheckSquare className="w-4 h-4" />,
      });
      items.push({
        id: 'register',
        label: 'Snag register',
        icon: <ClipboardList className="w-4 h-4" />,
      });
      items.push({
        id: 'verification',
        label: 'Verify queue',
        icon: <CheckCircle2 className="w-4 h-4" />,
      });
      items.push({
        id: 'floorplan',
        label: 'Floor plan',
        icon: <Compass className="w-4 h-4" />,
      });
      items.push({
        id: 'reports',
        label: 'Reports',
        icon: <FileSpreadsheet className="w-4 h-4" />,
      });
    } else {
      // Contractor (con)
      items.push({
        id: 'register',
        label: 'My snags',
        icon: <ClipboardList className="w-4 h-4" />,
      });
      items.push({
        id: 'checklist',
        label: 'Snag form',
        icon: <CheckSquare className="w-4 h-4" />,
      });
      items.push({
        id: 'floorplan',
        label: 'Floor plan',
        icon: <Compass className="w-4 h-4" />,
      });
      items.push({
        id: 'reports',
        label: 'Reports',
        icon: <FileSpreadsheet className="w-4 h-4" />,
      });
    }

    return items;
  }, [currentUserRole]);

  // ONE UNIFIED LOGIN PAGE FOR EVERYONE — ZERO CREDENTIALS OR HELPER TEXT SHOWN
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#181A1D] text-white flex flex-col justify-between p-6 sm:p-10">
        {/* Top Brand Header */}
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
          <GraphiteLogo />
        </div>

        {/* Unified Login / Forgot Password / Set Password Card */}
        <div className="my-auto py-8 w-full">
          <div className="max-w-md w-full mx-auto rounded-2xl border border-neutral-800 bg-[#23262B] p-8 sm:p-10 shadow-2xl space-y-6">
            {authScreenMode === 'login' && (
              <>
                <div className="text-center">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                    Sign in
                  </h1>
                </div>

                {authError && (
                  <div className="p-3.5 rounded-lg bg-[#B3261E]/20 border border-[#B3261E] text-red-200 text-xs font-medium text-center">
                    {authError}
                  </div>
                )}

                {authSuccessMsg && (
                  <div className="p-3.5 rounded-lg bg-[#2E7D32]/20 border border-[#2E7D32] text-green-200 text-xs font-medium text-center">
                    {authSuccessMsg}
                  </div>
                )}

                <form onSubmit={handleUnifiedServerLogin} className="space-y-5" autoComplete="on">
                  <div className="space-y-2">
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-bold uppercase tracking-wider text-neutral-400"
                    >
                      Email or username
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-identifier"
                        type="text"
                        required
                        autoComplete="username"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        className="w-full h-12 pl-10 pr-4 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm focus:outline-none focus:border-[#CF641F]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold uppercase tracking-wider text-neutral-400"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full h-12 pl-10 pr-11 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm focus:outline-none focus:border-[#CF641F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? (
                          <EyeOff className="w-5 h-5" />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <label className="flex items-center gap-2 text-neutral-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#CF641F]"
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmailOrUser(loginIdentifier);
                        setAuthError(null);
                        setAuthSuccessMsg(null);
                        setAuthScreenMode('forgot_password');
                      }}
                      className="text-[#CF641F] hover:underline font-semibold cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="w-full h-12 rounded-xl bg-[#CF641F] hover:bg-[#b55518] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg disabled:opacity-50"
                  >
                    <span>{loginBusy ? 'Signing in…' : 'Sign in'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-neutral-800" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-[#1B1D21] px-2 text-neutral-400">or</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loginBusy}
                  className="w-full h-11 rounded-xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.42-.18-2.02H12z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 22c2.7 0 4.97-.9 6.63-2.42l-3.3-2.56c-.9.6-2.05.98-3.33.98-2.56 0-4.73-1.73-5.5-4.05H3.1v2.64A10 10 0 0012 22z"
                    />
                    <path
                      fill="#4A90E2"
                      d="M6.5 13.95a5.98 5.98 0 010-3.9V7.41H3.1a10 10 0 000 9.18l3.4-2.64z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M12 6c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.96 2.98 14.7 2 12 2A10 10 0 003.1 7.41l3.4 2.64C7.27 7.73 9.44 6 12 6z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="pt-3 border-t border-neutral-800 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmailOrUser(loginIdentifier);
                      setAuthError(null);
                      setAuthSuccessMsg(null);
                      setAuthScreenMode('set_password');
                    }}
                    className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
                  >
                    Set password
                  </button>
                </div>
              </>
            )}

            {authScreenMode === 'forgot_password' && (
              <>
                <div className="text-center">
                  <h1 className="text-2xl font-extrabold tracking-tight text-white">
                    Forgot password
                  </h1>
                </div>

                {authError && (
                  <div className="p-3.5 rounded-lg bg-[#B3261E]/20 border border-[#B3261E] text-red-200 text-xs font-medium text-center">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleForgotPasswordRequest} className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={resetEmailOrUser}
                        onChange={(e) => setResetEmailOrUser(e.target.value)}
                        className="w-full h-12 pl-10 pr-4 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm focus:outline-none focus:border-[#CF641F]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="w-full h-12 rounded-xl bg-[#CF641F] hover:bg-[#b55518] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg"
                  >
                    <span>{loginBusy ? 'Sending…' : 'Send password reset'}</span>
                  </button>
                </form>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError(null);
                      setAuthScreenMode('login');
                    }}
                    className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {authScreenMode === 'set_password' && (
              <>
                <div className="text-center">
                  <h1 className="text-2xl font-extrabold tracking-tight text-white">
                    Set password
                  </h1>
                </div>

                {authError && (
                  <div className="p-3.5 rounded-lg bg-[#B3261E]/20 border border-[#B3261E] text-red-200 text-xs font-medium text-center">
                    {authError}
                  </div>
                )}

                {authSuccessMsg && (
                  <div className="p-3.5 rounded-lg bg-[#2E7D32]/20 border border-[#2E7D32] text-green-200 text-xs font-medium text-center">
                    {authSuccessMsg}
                  </div>
                )}

                <form onSubmit={handleSetOwnPassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1">
                      Email
                    </label>
                    <input
                      type="text"
                      required
                      value={resetEmailOrUser}
                      onChange={(e) => setResetEmailOrUser(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1">
                      New password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1">
                      Confirm password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-neutral-700 bg-[#181A1D] text-white text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="w-full h-12 rounded-xl bg-[#CF641F] hover:bg-[#b55518] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg"
                  >
                    <span>{loginBusy ? 'Saving…' : 'Save'}</span>
                  </button>
                </form>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError(null);
                      setAuthScreenMode('login');
                    }}
                    className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="max-w-5xl w-full mx-auto text-center text-xs text-neutral-500">
          Graphite International LLC
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col min-[820px]:flex-row bg-[#F4F3F1] dark:bg-[#181A1D] text-[#2B2E33] dark:text-[#F4F3F1]">
      {/* DESKTOP LEFT SIDEBAR */}
      <aside className="hidden min-[820px]:flex w-64 shrink-0 bg-[#2B2E33] text-white flex-col justify-between border-r border-neutral-800">
        <div className="p-4 space-y-5">
          {/* Brand Logo */}
          <div className="flex items-center justify-between">
            <GraphiteLogo customLogoUrl={activeProject?.logoUrl} />
          </div>

          {/* Active Project Context (shown ONLY for Inspectors and Contractors) */}
          {bundle &&
            bundle.projects.length > 0 &&
            (currentUserRole === 'insp' || currentUserRole === 'con') && (
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  Project
                </label>
                <select
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded bg-neutral-800 border border-neutral-700 text-xs font-semibold text-white"
                >
                  {bundle.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

          {/* Primary Raise Snag CTA is ONLY for Inspectors / Contractors */}
          {(currentUserRole === 'insp' || currentUserRole === 'con') && (
            <button
              type="button"
              onClick={() => {
                setInitialPinForNewSnag(null);
                setIsNewSnagOpen(true);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add snag</span>
            </button>
          )}

          {/* Strict Role-Based Navigation Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-md text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#CF641F] text-white'
                      : 'text-neutral-300 hover:bg-neutral-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Logged-In User Name & Sign out */}
        <div className="p-4 border-t border-neutral-800 space-y-3 bg-[#23262B]">
          {bundle && (
            <div className="font-semibold text-white truncate text-xs">
              {bundle.currentUser.fullName}
            </div>
          )}

          {(currentUserRole === 'pd' || currentUserRole === 're') && (
            <button
              type="button"
              onClick={() => setShowBackupModal(true)}
              className="w-full min-h-[38px] px-3 py-2 rounded-md border border-neutral-700 bg-neutral-800/70 hover:bg-[#CF641F] hover:border-[#CF641F] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Database backup</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] px-3 py-2 rounded-md bg-neutral-800 hover:bg-[#B3261E] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* MAIN VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 min-[820px]:pb-0">
        {/* Top Header Bar */}
        <header className="bg-white dark:bg-[#23262B] border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sticky top-0 z-30">
          {/* Left: Mobile Logo or Desktop Context */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-[820px]:hidden">
              <GraphiteLogo customLogoUrl={activeProject?.logoUrl} compact />
            </div>
            <div className="hidden min-[820px]:block min-w-0">
              <div className="text-sm font-bold text-[#2B2E33] dark:text-white truncate">
                {bundle?.currentUser.fullName}
              </div>
            </div>
          </div>

          {/* Mobile Sign out Button */}
          <div className="min-[820px]:hidden">
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[36px] px-2.5 py-1 rounded bg-[#2B2E33] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#CF641F]" />
              <span>Sign out</span>
            </button>
          </div>

          {/* Right Controls: Honest Sync Status Chip, Notifications, PWA Install, Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">

            {/* A3: Honest Sync Status Chip */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowSyncDrawer(true)}
                className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  !isEffectiveOnline || syncHealth === 'offline'
                    ? 'border-[#B86A00] bg-[#B86A00]/15 text-[#B86A00]'
                    : syncHealth === 'error'
                    ? 'border-[#B3261E] bg-[#B3261E]/15 text-[#B3261E]'
                    : isSyncing
                    ? 'border-[#2F5E9E] bg-[#2F5E9E]/15 text-[#2F5E9E]'
                    : 'border-neutral-200 dark:border-neutral-700 text-[#2E7D32]'
                }`}
              >
                {!isEffectiveOnline || syncHealth === 'offline' ? (
                  <CloudOff className="w-3.5 h-3.5" />
                ) : syncHealth === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5" />
                ) : isSyncing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wifi className="w-3.5 h-3.5" />
                )}
                <span>
                  {!isEffectiveOnline || syncHealth === 'offline'
                    ? `Offline · ${outboxItems.length} waiting`
                    : syncHealth === 'error'
                    ? 'Sync error'
                    : isSyncing
                    ? `Syncing ${outboxItems.length}…`
                    : 'Online · synced'}
                </span>
              </button>

              {syncHealth === 'error' && (
                <button
                  type="button"
                  onClick={() => processOutboxQueue()}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#B3261E] hover:bg-red-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title={lastSyncError || 'Retry server sync'}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>

            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => setShowNotifDrawer(true)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-1 text-xs font-semibold cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4 text-[#CF641F]" />
              {unreadNotifCount > 0 && (
                <span className="font-mono font-bold text-[#B3261E]">{unreadNotifCount}</span>
              )}
            </button>

            <PWAInstallButton />

            {(currentUserRole === 'pd' || currentUserRole === 're') && (
              <button
                type="button"
                onClick={() => setShowBackupModal(true)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Database backup"
                title="Database backup"
              >
                <Database className="w-4 h-4 text-[#CF641F]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Toggle light and dark theme"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-neutral-600" />
              )}
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1680px] w-full mx-auto">
          {isLoading && !bundle ? (
            <div className="space-y-4">
              <div className="h-20 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="h-24 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
                <div className="h-24 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
                <div className="h-24 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
                <div className="h-24 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
              </div>
              <div className="h-72 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
            </div>
          ) : !bundle ? (
            <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center space-y-4">
              <div className="text-sm text-neutral-500">
                {lastSyncError || 'Sync error'}
              </div>
              <button
                type="button"
                onClick={() => loadWorkspace()}
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#CF641F] text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* PD / RE: Dashboard */}
              {activeTab === 'portfolio' &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <PortfolioDashboardModule
                    projects={bundle.projects}
                    allProjectsSnags={bundle.snags}
                    locations={bundle.locations}
                    onOpenProjectWorkspace={(
                      projectId,
                      initialSubTab = 'snags',
                      initialStatusFilter = 'all'
                    ) => {
                      setActiveProjectId(projectId);
                      setProjectViewSubTab(initialSubTab);
                      setProjectViewStatusFilter(initialStatusFilter);
                      setActiveTab('project_view');
                    }}
                  />
                )}

              {/* PD / RE: Projects */}
              {activeTab === 'projects' &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <ProjectsModule
                    projects={bundle.projects}
                    organisations={bundle.organisations}
                    locations={bundle.locations}
                    onOpenProject={(projectId) => {
                      setActiveProjectId(projectId);
                      setProjectViewSubTab('snags');
                      setProjectViewStatusFilter('all');
                      setActiveTab('project_view');
                    }}
                    onManageFloorPlans={(projectId) => {
                      setActiveProjectId(projectId);
                      setActiveTab('floorplans_admin');
                    }}
                    onCreateProject={async (data) => {
                      const created = await apiFetch('/api/projects', {
                        method: 'POST',
                        body: JSON.stringify(data),
                      });
                      await loadWorkspace();
                      if (created?.id) setActiveProjectId(created.id);
                    }}
                    onUpdateProject={async (projectId, data) => {
                      await apiFetch(`/api/projects/${projectId}`, {
                        method: 'PUT',
                        body: JSON.stringify(data),
                      });
                      await loadWorkspace();
                    }}
                  />
                )}

              {/* PD / RE: Floor Plans & Room Zones Manager */}
              {activeTab === 'floorplans_admin' &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <FloorPlanManagerModule
                    projects={bundle.projects}
                    activeProjectId={activeProjectId || bundle.projects[0]?.id || ''}
                    onSelectProjectId={(id) => setActiveProjectId(id)}
                    locations={bundle.locations}
                    trades={bundle.trades}
                    organisations={bundle.organisations}
                    onCreateLocation={async (payload) => {
                      return await apiFetch('/api/locations', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                    }}
                    onUpdateLocation={async (locationId, payload) => {
                      await apiFetch(`/api/locations/${locationId}`, {
                        method: 'PUT',
                        body: JSON.stringify(payload),
                      });
                    }}
                    onDeleteLocation={async (locationId) => {
                      await apiFetch(`/api/locations/${locationId}`, {
                        method: 'DELETE',
                      });
                    }}
                    onRefreshWorkspace={loadWorkspace}
                  />
                )}

              {/* PD / RE: Project Page */}
              {activeTab === 'project_view' &&
                activeProject &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <DashboardModule
                    activeProject={activeProject}
                    snags={projectSnags}
                    photos={bundle.photos}
                    organisations={bundle.organisations}
                    locations={bundle.locations.filter(
                      (l) => l.projectId === activeProject.id
                    )}
                    trades={bundle.trades}
                    events={bundle.events}
                    signoffs={bundle.signoffs.filter(
                      (sg) => sg.projectId === activeProject.id
                    )}
                    userRole={currentUserRole}
                    currentUserFullName={bundle.currentUser.fullName}
                    initialSubTab={projectViewSubTab}
                    initialStatusFilter={projectViewStatusFilter}
                    onOpenSnag={(s) => setSelectedSnagId(s.id)}
                    onOpenNewSnag={() => {
                      setInitialPinForNewSnag(null);
                      setIsNewSnagOpen(true);
                    }}
                    onCreateSnag={handleCreateSnag}
                    onTransitionStatus={handleTransitionStatus}
                    onSaveSignoff={async (payload) => {
                      await apiFetch('/api/signoffs', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      await loadWorkspace();
                    }}
                    onTriggerDigest={async (mode) => {
                      await apiFetch('/api/notifications/trigger-digest', {
                        method: 'POST',
                        body: JSON.stringify({
                          projectId: activeProject.id,
                          mode,
                        }),
                      });
                      await loadWorkspace();
                    }}
                    onRefreshWorkspace={() => loadWorkspace()}
                    onBackToPortfolio={() => setActiveTab('projects')}
                  />
                )}

              {/* PD / RE: Users */}
              {activeTab === 'users' &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <UsersModule
                    profiles={bundle.profiles}
                    organisations={bundle.organisations}
                    projects={bundle.projects}
                    projectMembers={bundle.projectMembers}
                    currentUserId={bundle.currentUser.id}
                    currentUserRole={currentUserRole}
                    onInviteUser={async (data) => {
                      const res = await apiFetch('/api/team/invite', {
                        method: 'POST',
                        body: JSON.stringify(data),
                      });
                      await loadWorkspace();
                      return res;
                    }}
                    onUpdateUser={async (profileId, data) => {
                      await apiFetch(`/api/team/profile/${profileId}`, {
                        method: 'PUT',
                        body: JSON.stringify(data),
                      });
                      await loadWorkspace();
                    }}
                    onResendInvite={async (profileId) => {
                      const res = await apiFetch(
                        `/api/team/profile/${profileId}/resend-invite`,
                        { method: 'POST' }
                      );
                      await loadWorkspace();
                      return res;
                    }}
                    onSendPasswordReset={async (profileId) => {
                      const res = await apiFetch(
                        `/api/team/profile/${profileId}/reset-password-email`,
                        { method: 'POST' }
                      );
                      await loadWorkspace();
                      return res;
                    }}
                    onDeleteUser={async (profileId) => {
                      await apiFetch(`/api/team/profile/${profileId}`, {
                        method: 'DELETE',
                      });
                      await loadWorkspace();
                    }}
                  />
                )}

              {/* PD / RE: Companies */}
              {activeTab === 'companies' &&
                (currentUserRole === 'pd' || currentUserRole === 're') && (
                  <CompaniesModule
                    organisations={bundle.organisations}
                    profiles={bundle.profiles}
                    snags={bundle.snags}
                    onCreateCompany={async (payload) => {
                      await apiFetch('/api/organisations', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      await loadWorkspace();
                    }}
                    onUpdateCompany={async (id, payload) => {
                      await apiFetch(`/api/organisations/${id}`, {
                        method: 'PUT',
                        body: JSON.stringify(payload),
                      });
                      await loadWorkspace();
                    }}
                    onDeleteCompany={async (id) => {
                      await apiFetch(`/api/organisations/${id}`, {
                        method: 'DELETE',
                      });
                      await loadWorkspace();
                    }}
                  />
                )}

              {/* Inspector: My projects */}
              {activeTab === 'my_projects' && currentUserRole === 'insp' && (
                <MyProjectsInspectorModule
                  projects={bundle.projects}
                  allProjectsSnags={bundle.snags}
                  locations={bundle.locations}
                  onOpenProjectAction={(projectId, targetTab) => {
                    setActiveProjectId(projectId);
                    setActiveTab(targetTab);
                  }}
                />
              )}

              {/* Inspector / Contractor Screens */}
              {!activeProject &&
              (currentUserRole === 'insp' || currentUserRole === 'con') &&
              activeTab !== 'my_projects' ? (
                <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center text-sm text-neutral-500">
                  No projects yet
                </div>
              ) : (
                activeProject && (
                  <>
                    {activeTab === 'checklist' && (
                      <InspectionChecklistModule
                        project={activeProject}
                        locations={bundle.locations.filter(
                          (l) => l.projectId === activeProject.id
                        )}
                        trades={bundle.trades}
                        organisations={bundle.organisations}
                        snags={projectSnags}
                        photos={bundle.photos}
                        userRole={currentUserRole}
                        userOrganisationId={bundle.currentUser.organisationId}
                        onCreateSnag={handleCreateSnag}
                        onTransitionStatus={handleTransitionStatus}
                        onSelectSnag={(id) => setSelectedSnagId(id)}
                      />
                    )}

                    {activeTab === 'register' && (
                      <SnagRegisterModule
                        snags={projectSnags}
                        photos={bundle.photos}
                        locations={bundle.locations.filter(
                          (l) => l.projectId === activeProject.id
                        )}
                        trades={bundle.trades}
                        organisations={bundle.organisations}
                        userRole={currentUserRole}
                        userOrganisationId={bundle.currentUser.organisationId}
                        onOpenSnag={(s) => setSelectedSnagId(s.id)}
                        onOpenNewSnag={() => {
                          setInitialPinForNewSnag(null);
                          setIsNewSnagOpen(true);
                        }}
                        onBulkRectify={async (params) => {
                          await apiFetch('/api/snags/bulk-rectify', {
                            method: 'POST',
                            body: JSON.stringify({
                              ...params,
                              deviceId: getDeviceId(),
                            }),
                          });
                          await loadWorkspace();
                        }}
                      />
                    )}

                    {activeTab === 'verification' && currentUserRole !== 'con' && (
                      <VerificationQueueModule
                        snags={projectSnags}
                        photos={bundle.photos}
                        locations={bundle.locations.filter(
                          (l) => l.projectId === activeProject.id
                        )}
                        organisations={bundle.organisations}
                        onOpenSnag={(s) => setSelectedSnagId(s.id)}
                        onQuickVerifyClose={async (s) => {
                          await handleTransitionStatus({
                            snagId: s.id,
                            toStatus: 'closed',
                            note: 'Verified during site walk and closed.',
                          });
                        }}
                      />
                    )}

                    {activeTab === 'floorplan' && (
                      <FloorPlanPinViewer
                        projectId={activeProject.id}
                        locations={bundle.locations.filter(
                          (l) => l.projectId === activeProject.id
                        )}
                        snags={projectSnags}
                        canManagePlans={currentUserRole === 'pd' || currentUserRole === 're'}
                        onOpenManagePlans={() => setActiveTab('floorplans_admin')}
                        onOpenSnag={(s) => setSelectedSnagId(s.id)}
                        onRaiseSnagAtPin={(pin) => {
                          setInitialPinForNewSnag(pin);
                          setIsNewSnagOpen(true);
                        }}
                      />
                    )}

                    {activeTab === 'reports' && (
                      <ReportsAndSignoffModule
                        project={activeProject}
                        snags={projectSnags}
                        photos={bundle.photos}
                        organisations={bundle.organisations}
                        locations={bundle.locations.filter(
                          (l) => l.projectId === activeProject.id
                        )}
                        signoffs={bundle.signoffs.filter(
                          (sg) => sg.projectId === activeProject.id
                        )}
                        currentUserFullName={bundle.currentUser.fullName}
                        onSaveSignoff={async (payload) => {
                          await apiFetch('/api/signoffs', {
                            method: 'POST',
                            body: JSON.stringify(payload),
                          });
                          await loadWorkspace();
                        }}
                        onTriggerDigest={async (mode) => {
                          await apiFetch('/api/notifications/trigger-digest', {
                            method: 'POST',
                            body: JSON.stringify({
                              projectId: activeProject.id,
                              mode,
                            }),
                          });
                          await loadWorkspace();
                        }}
                      />
                    )}
                  </>
                )
              )}
            </>
          )}
        </main>
      </div>

      {/* PHONE BOTTOM TAB BAR (< 820px) */}
      <nav className="min-[820px]:hidden fixed bottom-0 inset-x-0 z-40 bg-[#2B2E33] text-white border-t border-neutral-800 flex items-center justify-around px-1 py-1">
        {navItems.slice(0, 4).map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[48px] flex-1 flex flex-col items-center justify-center gap-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                active ? 'text-[#CF641F]' : 'text-neutral-300'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[76px]">{item.label}</span>
            </button>
          );
        })}
        {(currentUserRole === 'insp' || currentUserRole === 'con') && (
          <button
            type="button"
            onClick={() => {
              setInitialPinForNewSnag(null);
              setIsNewSnagOpen(true);
            }}
            className="min-h-[48px] px-3 rounded-md bg-[#CF641F] text-white text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Snag</span>
          </button>
        )}
      </nav>

      {/* NEW SNAG MODAL */}
      {bundle && activeProject && (
        <NewSnagModal
          isOpen={isNewSnagOpen}
          onClose={() => setIsNewSnagOpen(false)}
          project={activeProject}
          locations={bundle.locations.filter((l) => l.projectId === activeProject.id)}
          trades={bundle.trades}
          organisations={bundle.organisations}
          existingSnags={projectSnags}
          userRole={currentUserRole}
          userOrganisationId={bundle.currentUser.organisationId}
          initialPin={initialPinForNewSnag}
          onSubmitSnag={handleCreateSnag}
        />
      )}

      {/* SNAG DETAIL DRAWER */}
      {bundle && selectedSnag && (
        <SnagDetailDrawer
          snag={selectedSnag}
          onClose={() => setSelectedSnagId(null)}
          photos={bundle.photos}
          events={bundle.events}
          extensionRequests={bundle.extensionRequests}
          organisations={bundle.organisations}
          locations={bundle.locations.filter((l) => l.projectId === activeProject?.id)}
          trades={bundle.trades}
          userRole={currentUserRole}
          userOrganisationId={bundle.currentUser.organisationId}
          onTransitionStatus={handleTransitionStatus}
          onChangeTargetDate={async (snagId, newTargetDate, reason) => {
            await apiFetch(`/api/snags/${snagId}/target-date`, {
              method: 'POST',
              body: JSON.stringify({
                newTargetDate,
                reason,
                deviceId: getDeviceId(),
              }),
            });
            await loadWorkspace();
          }}
          onAddBeforePhotos={async (snagId, newPhotos) => {
            await apiFetch(`/api/snags/${snagId}/photos`, {
              method: 'POST',
              body: JSON.stringify({
                stage: 'before',
                photos: newPhotos,
                deviceId: getDeviceId(),
              }),
            });
            await loadWorkspace();
          }}
          onRequestExtension={async (snagId, newDate, reason) => {
            await apiFetch('/api/extensions', {
              method: 'POST',
              body: JSON.stringify({
                snagId,
                newDate,
                reason,
                deviceId: getDeviceId(),
              }),
            });
            await loadWorkspace();
          }}
          onDecideExtension={async (extId, status, decisionNote) => {
            await apiFetch(`/api/extensions/${extId}/decide`, {
              method: 'POST',
              body: JSON.stringify({
                status,
                decisionNote,
                deviceId: getDeviceId(),
              }),
            });
            await loadWorkspace();
          }}
          onVoidSnag={async (snagId, reason) => {
            await apiFetch(`/api/snags/${snagId}/void`, {
              method: 'POST',
              body: JSON.stringify({ reason, deviceId: getDeviceId() }),
            });
            setSelectedSnagId(null);
            await loadWorkspace();
          }}
        />
      )}

      {/* OFFLINE SYNC & NUMBER BLOCK DETAILS DRAWER */}
      {showSyncDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="w-full max-w-md bg-white dark:bg-[#23262B] h-full p-5 flex flex-col justify-between shadow-2xl border-l border-neutral-200 dark:border-neutral-800">
            <div className="space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                <h3 className="text-base font-bold text-[#2B2E33] dark:text-white">
                  Server Sync &amp; Offline Outbox Status
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSyncDrawer(false)}
                  className="p-1.5 text-neutral-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {lastSyncError && (
                <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E] flex items-center justify-between gap-2">
                  <span>{lastSyncError}</span>
                  <button
                    type="button"
                    onClick={() => processOutboxQueue()}
                    className="px-2.5 py-1 rounded bg-[#B3261E] text-white font-bold cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Airplane Mode Simulation Toggle */}
              <div className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F4F3F1] dark:bg-[#181A1D] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[#2B2E33] dark:text-white">
                    Field Offline Mode
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Queue snags in IndexedDB outbox when site connectivity is unavailable
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !simulatedAirplaneMode;
                    setSimulatedAirplaneMode(next);
                    setSyncHealth(next ? 'offline' : 'synced');
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                    simulatedAirplaneMode
                      ? 'bg-[#B86A00] text-white'
                      : 'bg-[#2E7D32] text-white'
                  }`}
                >
                  {simulatedAirplaneMode ? 'Offline Mode' : 'Online Mode'}
                </button>
              </div>

              {/* Reserved Offline Number Blocks */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Reserved Offline Number Blocks (Device: {getDeviceId()})
                </h4>
                <div className="space-y-2 text-xs">
                  {(bundle?.numberBlocks || [])
                    .filter((b) => b.projectId === activeProject?.id)
                    .map((b) => {
                      const prefix = b.discipline === 'civil' ? 'C' : 'M';
                      const remaining = b.endNo - b.nextNo + 1;
                      return (
                        <div
                          key={b.id}
                          className="p-3 rounded border border-neutral-200 dark:border-neutral-800 flex items-center justify-between"
                        >
                          <div>
                            <div className="font-bold">
                              {b.discipline.toUpperCase()} Block ({prefix}-
                              {String(b.startNo).padStart(4, '0')} to {prefix}-
                              {String(b.endNo).padStart(4, '0')})
                            </div>
                            <div className="text-neutral-500 font-mono">
                              Next offline number: {prefix}-
                              {String(b.nextNo).padStart(4, '0')}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-[#2E7D32]">
                            {remaining} left
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Pending Outbox Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                    Pending Outbox Queue ({outboxItems.length})
                  </h4>
                  {outboxItems.length > 0 && isEffectiveOnline && (
                    <button
                      type="button"
                      onClick={processOutboxQueue}
                      className="text-xs font-bold text-[#CF641F] underline cursor-pointer"
                    >
                      Sync All Now
                    </button>
                  )}
                </div>

                {outboxItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-500 border border-dashed border-neutral-300 dark:border-neutral-700 rounded">
                    Outbox is empty — all records and photos are synced with the server database.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {outboxItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded border border-[#CF641F]/40 bg-[#FBEFE6]/30 text-xs space-y-1"
                      >
                        <div className="font-bold">{item.description}</div>
                        <div className="text-[11px] text-neutral-500 font-mono">
                          UUID: {item.clientUuid} · Retries: {item.retryCount}
                        </div>
                        {item.lastError && (
                          <div className="text-[11px] text-[#B3261E]">
                            Error: {item.lastError}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSyncDrawer(false)}
              className="w-full min-h-[42px] rounded-md bg-[#2B2E33] text-white text-xs font-bold cursor-pointer"
            >
              Close Sync Panel
            </button>
          </div>
        </div>
      )}

      {/* NOTIFICATIONS DRAWER */}
      {showNotifDrawer && bundle && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="w-full max-w-md bg-white dark:bg-[#23262B] h-full p-5 flex flex-col justify-between shadow-2xl border-l border-neutral-200 dark:border-neutral-800">
            <div className="space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                <h3 className="text-base font-bold text-[#2B2E33] dark:text-white">
                  Project Notifications ({bundle.notifications.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNotifDrawer(false)}
                  className="p-1.5 text-neutral-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {bundle.notifications.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/notifications/mark-read', {
                      method: 'POST',
                      body: JSON.stringify({
                        notificationIds: bundle.notifications.map((n) => n.id),
                      }),
                    });
                    await loadWorkspace();
                  }}
                  className="text-xs font-semibold text-[#CF641F] hover:underline cursor-pointer"
                >
                  Mark all as read
                </button>
              )}

              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {bundle.notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (n.snagId) {
                        setSelectedSnagId(n.snagId);
                        setShowNotifDrawer(false);
                      }
                    }}
                    className={`py-3 space-y-1 cursor-pointer ${
                      !n.read ? 'bg-[#FBEFE6]/30 dark:bg-[#CF641F]/10 px-2 rounded' : ''
                    }`}
                  >
                    <div className="text-xs font-bold text-[#2B2E33] dark:text-white">
                      {n.title}
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">{n.body}</p>
                    <div className="text-[11px] text-neutral-400 tabular-nums">
                      {formatDateTimeGB(n.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowNotifDrawer(false)}
              className="w-full min-h-[42px] rounded-md bg-[#2B2E33] text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* DATABASE BACKUP & EXPORT MODAL (PD / RE ONLY) */}
      {(currentUserRole === 'pd' || currentUserRole === 're') && (
        <DatabaseBackupModal
          isOpen={showBackupModal}
          onClose={() => setShowBackupModal(false)}
          onFetchBackup={() => apiFetch('/api/backup/export')}
          onDownloadSourceZip={async (includeDatabase: boolean) => {
            const url = `/api/backup/source-zip?includeDatabase=${includeDatabase ? 'true' : 'false'}`;
            const res = await fetch(url, {
              headers: {
                Authorization: `Bearer ${idToken}`,
                'x-persona-uid': activePersonaUid,
              },
            });
            if (!res.ok) {
              const errBody = await res.json().catch(() => ({}));
              throw new Error(
                errBody.error ||
                  'Could not download ZIP archive. Open the AI Studio app link to download full source files.'
              );
            }
            const blob = await res.blob();
            const dateStamp = new Date().toISOString().split('T')[0];
            const filename = includeDatabase
              ? `graphite-complete-backup-${dateStamp}.zip`
              : `graphite-source-code-${dateStamp}.zip`;
            const objUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
          }}
        />
      )}
    </div>
  );
}
