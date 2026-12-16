import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import { useSession } from "@/lib/auth-client";
import { keepGuideSavedPrefs } from "@/lib/guide/launcher-storage";
import { EngagementService, type AccountPreferences } from "@/services/engagement/engagementService";
import { engagementKeys } from "./queryKeys";

/** The signed-in account's preferences. */
export function useAccountPreferences(options?: { enabled?: boolean }) {
  const ownerId = useSession().data?.user.id;
  return useQuery({
    queryKey: engagementKeys.preferences(ownerId),
    queryFn: () => EngagementService.preferences(),
    enabled: options?.enabled !== false && Boolean(ownerId),
    staleTime: 5 * 60_000,
  });
}

/** The setup checklist's progress from real data; read only while the checklist can show. */
export function useSetupProgress(options?: { enabled?: boolean }) {
  const ownerId = useSession().data?.user.id;
  return useQuery({
    queryKey: engagementKeys.setupProgress(ownerId),
    queryFn: () => EngagementService.setupProgress(),
    enabled: options?.enabled !== false && Boolean(ownerId),
    staleTime: 30_000,
  });
}

/** Close the setup checklist for good (every device). */
export function useDismissSetupChecklist() {
  const client = useQueryClient();
  const ownerId = useSession().data?.user.id;
  return useMutation({
    mutationFn: () => EngagementService.dismissSetupChecklist(),
    onSuccess: value => client.setQueryData(engagementKeys.preferences(ownerId), value),
  });
}

/** Show or hide the "Guide me" button; optimistic, with the device copy kept in step. */
export function useSetGuideLauncher() {
  const client = useQueryClient();
  const ownerId = useSession().data?.user.id;
  const key = engagementKeys.preferences(ownerId);
  return useMutation({
    mutationFn: (shown: boolean) => EngagementService.setGuideLauncher(shown),
    onMutate: async (shown: boolean) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<AccountPreferences>(key);
      client.setQueryData<AccountPreferences>(key, value => value ? { ...value, guideLauncher: shown } : value);
      if (ownerId) keepGuideSavedPrefs(ownerId, shown, previous?.guidesCompleted ?? []);
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (!context?.previous) return;
      client.setQueryData(key, context.previous);
      if (ownerId) keepGuideSavedPrefs(ownerId, context.previous.guideLauncher, context.previous.guidesCompleted);
    },
    onSuccess: value => { if (ownerId) keepGuideSavedPrefs(ownerId, value.guideLauncher, value.guidesCompleted); },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}

/** Record a finished live guide (append-only on the server). */
export function useCompleteGuide() {
  const client = useQueryClient();
  const ownerId = useSession().data?.user.id;
  return useMutation({
    mutationFn: (id: LiveGuideId) => EngagementService.completeGuide(id),
    onSuccess: value => {
      client.setQueryData(engagementKeys.preferences(ownerId), value);
      if (ownerId) keepGuideSavedPrefs(ownerId, value.guideLauncher, value.guidesCompleted);
    },
  });
}

const ACCOUNT_LOCALES = ["en", "ar", "fr", "de", "es"] as const;
/** Keep the account's email language in step with the language chosen in the app. */
export function useAccountLocaleSync() {
  const { i18n } = useTranslation();
  const preferences = useAccountPreferences();
  const client = useQueryClient();
  const ownerId = useSession().data?.user.id;
  const sent = useRef<string>();
  const language = (i18n.resolvedLanguage ?? i18n.language ?? "").slice(0, 2);
  useEffect(() => {
    const locale = ACCOUNT_LOCALES.find(value => value === language);
    if (!locale || !preferences.data || preferences.data.locale === locale || sent.current === locale) return;
    sent.current = locale;
    void EngagementService.syncLocale(locale).then(() => client.setQueryData<AccountPreferences>(engagementKeys.preferences(ownerId), value => value ? { ...value, locale } : value)).catch(() => { sent.current = undefined; });
  }, [client, language, ownerId, preferences.data]);
}
