"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  listMyWorkspaces,
  type Workspace,
} from "@/lib/repositories/workspace";
import {
  currentPeriod,
  formatPeriodKey,
  normalizePeriod,
  shiftPeriod,
  type PeriodDate,
} from "@/lib/formatters";
import { AppRoutes } from "@/lib/routes";
import { mapAppError, type AppFailure } from "@/lib/errors";

// ----- Toast Context -----
interface ToastItem {
  id: number;
  message: string;
  tone: "default" | "success" | "error";
}

interface ToastContextValue {
  showToast: (message: string, tone?: "default" | "success" | "error") => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

// ----- Period Context -----
interface PeriodContextValue {
  period: PeriodDate;
  periodKey: string;
  previousMonth: () => void;
  nextMonth: () => void;
  setPeriod: (p: PeriodDate) => void;
}

const PeriodContext = createContext<PeriodContextValue>({
  period: currentPeriod(),
  periodKey: formatPeriodKey(currentPeriod()),
  previousMonth: () => {},
  nextMonth: () => {},
  setPeriod: () => {},
});

export function usePeriod() {
  return useContext(PeriodContext);
}

const PERIOD_STORAGE_KEY = "allamanda_selected_period";
const periodListeners = new Set<() => void>();

function emitPeriodChange() {
  for (const fn of periodListeners) fn();
}

function subscribePeriod(cb: () => void) {
  periodListeners.add(cb);
  return () => {
    periodListeners.delete(cb);
  };
}

function getClientPeriodKey(): string {
  try {
    const saved = window.sessionStorage.getItem(PERIOD_STORAGE_KEY);
    if (saved && /^\d{4}-\d{2}$/.test(saved)) return saved;
  } catch {
    // ignore storage failures
  }
  return formatPeriodKey(currentPeriod());
}

const SERVER_PERIOD_KEY = formatPeriodKey(currentPeriod());

function PeriodProvider({ children }: { children: ReactNode }) {
  const periodKey = useSyncExternalStore(
    subscribePeriod,
    getClientPeriodKey,
    () => SERVER_PERIOD_KEY,
  );
  const period = useMemo(() => normalizePeriod(periodKey), [periodKey]);

  const setPeriod = useCallback((p: PeriodDate) => {
    const norm = normalizePeriod(p);
    try {
      window.sessionStorage.setItem(PERIOD_STORAGE_KEY, formatPeriodKey(norm));
    } catch {
      // ignore
    }
    emitPeriodChange();
  }, []);

  const previousMonth = useCallback(() => {
    const next = shiftPeriod(normalizePeriod(getClientPeriodKey()), -1);
    try {
      window.sessionStorage.setItem(PERIOD_STORAGE_KEY, formatPeriodKey(next));
    } catch {
      // ignore
    }
    emitPeriodChange();
  }, []);

  const nextMonth = useCallback(() => {
    const next = shiftPeriod(normalizePeriod(getClientPeriodKey()), 1);
    try {
      window.sessionStorage.setItem(PERIOD_STORAGE_KEY, formatPeriodKey(next));
    } catch {
      // ignore
    }
    emitPeriodChange();
  }, []);

  const value = useMemo<PeriodContextValue>(
    () => ({
      period,
      periodKey,
      previousMonth,
      nextMonth,
      setPeriod,
    }),
    [period, periodKey, previousMonth, nextMonth, setPeriod],
  );

  return (
    <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
  );
}

// ----- Workspace / Auth Context -----
interface WorkspaceContextValue {
  userEmail: string | null;
  userId: string | null;
  authChecked: boolean;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  isLoading: boolean;
  error: AppFailure | null;
  refreshWorkspaces: () => Promise<void>;
  signOut: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue>({
  userEmail: null,
  userId: null,
  authChecked: false,
  workspaces: [],
  activeWorkspace: null,
  isLoading: true,
  error: null,
  refreshWorkspaces: async () => {},
  signOut: async () => {},
});

export function useWorkspace() {
  return useContext(WorkspaceContext);
}

function WorkspaceProviderInner({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUserId(data.user?.id ?? null);
      setUserEmail(data.user?.email ?? null);
      setAuthChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      setUserEmail(session?.user?.email ?? null);
      setAuthChecked(true);
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  const wsQuery = useQuery({
    queryKey: ["workspaces", userId],
    enabled: authChecked && Boolean(userId),
    staleTime: 60_000,
    queryFn: () => listMyWorkspaces(createClient()),
  });

  const workspaces = useMemo(() => wsQuery.data ?? [], [wsQuery.data]);
  const activeWorkspace = useMemo(() => {
    const prod = workspaces.find((w) => !w.isDemo);
    return prod ?? workspaces[0] ?? null;
  }, [workspaces]);

  const refreshWorkspaces = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
  }, [queryClient]);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    queryClient.clear();
    setUserId(null);
    setUserEmail(null);
    router.replace(AppRoutes.login);
    router.refresh();
  }, [queryClient, router]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      userEmail,
      userId,
      authChecked,
      workspaces,
      activeWorkspace,
      isLoading: !authChecked || (Boolean(userId) && wsQuery.isLoading),
      error: wsQuery.error ? mapAppError(wsQuery.error) : null,
      refreshWorkspaces,
      signOut,
    }),
    [
      userEmail,
      userId,
      authChecked,
      workspaces,
      activeWorkspace,
      wsQuery.isLoading,
      wsQuery.error,
      refreshWorkspaces,
      signOut,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 15_000,
          },
        },
      }),
  );

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback(
    (message: string, tone: "default" | "success" | "error" = "default") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastContext.Provider value={{ showToast }}>
        <PeriodProvider>
          <WorkspaceProviderInner>
            {children}
            <div
              aria-live="polite"
              className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4"
            >
              {toasts.map((t) => (
                <div
                  key={t.id}
                  className={`pointer-events-auto rounded-[8px] px-4 py-3 text-[13px] font-medium shadow-lg ${
                    t.tone === "error"
                      ? "border border-danger-border bg-danger text-background"
                      : t.tone === "success"
                        ? "bg-ink text-background"
                        : "bg-ink text-background"
                  }`}
                >
                  {t.message}
                </div>
              ))}
            </div>
          </WorkspaceProviderInner>
        </PeriodProvider>
      </ToastContext.Provider>
    </QueryClientProvider>
  );
}
