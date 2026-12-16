import { LIVE_GUIDE_IDS } from "@sdkdue/db/guide-ids";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { useAccountPreferences, useSetGuideLauncher } from "@/hooks/engagement/useEngagement";

/** "Show the Guide me button" (saved immediately, optimistic). The guides stay reachable from search and Help. */
export function GuideLauncherPreference() {
  const { t } = useTranslation("common");
  const preferences = useAccountPreferences();
  const update = useSetGuideLauncher();
  const value = preferences.data;
  // No live guide in the registry: there is no button to show or hide.
  if (!value || LIVE_GUIDE_IDS.length === 0) return null;
  return (
    <div className="grid gap-1 rounded-md border p-3" data-guide-launcher-preference>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor="guide-launcher-preference" className="text-sm font-medium">{t("preferences.guide.label")}</label>
        <Switch id="guide-launcher-preference" checked={value.guideLauncher} disabled={update.isPending} onCheckedChange={checked => update.mutate(checked)} aria-describedby="guide-launcher-help" />
      </div>
      <p id="guide-launcher-help" className="text-sm text-muted-foreground">{t("preferences.guide.hint")}</p>
      {update.isError && <p role="alert" className="text-sm text-destructive">{t("preferences.guide.error")}</p>}
    </div>
  );
}
