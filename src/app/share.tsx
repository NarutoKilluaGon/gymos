import React, { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, Share, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";
import { ChevronLeft } from "lucide-react-native";

import { Screen } from "@/components/ds/screen";
import { Q } from "@/constants/quiet";
import { loadCompassDataContext } from "@/services/compass/engine";
import { buildYourWeek } from "@/services/compass/v2-builders";
import { buildSeasonWrap } from "@/services/season-wrap";
import { getTargets } from "@/services/targets";
import {
  buildSharePlainText,
  type ShareCardInput,
  type ShareCardType,
} from "@/services/share/card-builders";
import { addDaysToKey } from "@/utils/date";
import { showToast } from "@/utils/toast";

const TABS: { id: ShareCardType; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "then-now", label: "Then and now" },
  { id: "milestone", label: "Milestone" },
  { id: "season", label: "Season" },
];

export default function ShareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const initialType: ShareCardType = TABS.some((t) => t.id === params.type)
    ? (params.type as ShareCardType)
    : "week";

  const [tab, setTab] = useState<ShareCardType>(initialType);
  const [hideBodyNumbers, setHideBodyNumbers] = useState(false);
  const [includePhoto, setIncludePhoto] = useState(false);
  const [cardInput, setCardInput] = useState<ShareCardInput>({
    type: initialType,
    title: "Your week",
    subtitle: "Loading…",
    accent: Q.accent.brass,
    stats: [],
  });
  const [sharing, setSharing] = useState(false);
  const svgRef = useRef<{ toDataURL?: (cb: (data: string) => void) => void } | null>(null);

  const load = useCallback(async () => {
    const [ctx, targets] = await Promise.all([
      loadCompassDataContext(),
      getTargets(),
    ]);

    if (tab === "week") {
      const week = buildYourWeek({ ctx, targets });
      setCardInput({
        type: "week",
        title: week.title,
        subtitle: `Week ending ${ctx.today}`,
        accent: Q.accent.brass,
        stats: week.tiles.map((t) => ({ label: t.label, value: t.value })),
        weightUnit: ctx.weightUnit,
        lengthUnit: ctx.lengthUnit,
      });
      return;
    }

    if (tab === "season") {
      const fromDate = addDaysToKey(ctx.today, -55);
      const wrap = buildSeasonWrap({
        sessions: ctx.sessions,
        photos: ctx.photos.filter((p) => p.kind !== "workout"),
        fromDate,
        toDate: ctx.today,
        periodLabel: "Last 8 weeks",
      });
      setCardInput({
        type: "season",
        title: "Last 8 weeks",
        subtitle: `${fromDate} to ${ctx.today}`,
        accent: Q.accent.brass,
        stats: [
          { label: "Sessions", value: String(wrap.workoutCount) },
          { label: "PRs", value: String(wrap.prCount) },
          { label: "Exercises", value: String(wrap.uniqueExercises) },
          { label: "Photos", value: String(wrap.photoCount) },
        ],
        exerciseName: wrap.signatureExercise ?? undefined,
        photoUri: wrap.latestPhoto?.uri ?? null,
      });
      return;
    }

    if (tab === "then-now") {
      const progress = ctx.photos.filter((p) => p.kind !== "workout");
      setCardInput({
        type: "then-now",
        title: "Then and now",
        subtitle: progress.length >= 2 ? `${progress.at(-1)?.date} to ${progress[0]?.date}` : "Progress photos",
        accent: Q.accent.brass,
        stats: [
          { label: "Progress photos", value: String(progress.length) },
          { label: "Sessions", value: String(ctx.sessions.filter((s) => Boolean(s.endedAt)).length) },
        ],
        bodyDirectionOnly: ctx.northStar?.direction === "down" ? "Moving down" : "Moving steadily",
        bodyValue: ctx.northStar?.title,
        photoUri: progress[0]?.uri ?? null,
      });
      return;
    }

    // Milestone
    const latestPr = ctx.sessions
      .filter((s) => (s.prs?.length ?? 0) > 0)
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0]?.prs?.[0];
    setCardInput({
      type: "milestone",
      title: "New milestone",
      subtitle: ctx.today,
      accent: Q.accent.ember,
      stats: latestPr
        ? [{ label: "Lift", value: `${latestPr.weight} ${latestPr.unit} × ${latestPr.reps}` }]
        : [{ label: "Sessions", value: String(ctx.sessions.filter((s) => Boolean(s.endedAt)).length) }],
      exerciseName: latestPr?.exerciseId,
    });
  }, [tab]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const effectiveInput = useMemo<ShareCardInput>(
    () => ({ ...cardInput, hideBodyNumbers, includePhoto }),
    [cardInput, hideBodyNumbers, includePhoto],
  );

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const available = await Sharing.isAvailableAsync().catch(() => false);
      const canExportPng = available && typeof svgRef.current?.toDataURL === "function";

      if (canExportPng && svgRef.current?.toDataURL) {
        const base64 = await new Promise<string | null>((resolve) => {
          svgRef.current!.toDataURL!((data) => resolve(data || null));
        });
        if (base64) {
          const out = new File(Paths.cache, `gymos-share-${Date.now()}.png`);
          try {
            out.create({ overwrite: true });
            out.write(base64, { encoding: "base64" });
            await Sharing.shareAsync(out.uri, {
              mimeType: "image/png",
              dialogTitle: "Share GymOS card",
            });
            return;
          } finally {
            try {
              if (out.exists) out.delete();
            } catch {
              // Best-effort cache cleanup
            }
          }
        }
      }

      await Share.share({
        message: buildSharePlainText(effectiveInput),
        title: `GymOS · ${effectiveInput.title}`,
      });
    } catch {
      showToast("Couldn't share card");
    } finally {
      setSharing(false);
    }
  };

  const accent = effectiveInput.accent ?? Q.accent.brass;
  const bodyDisplay = hideBodyNumbers
    ? effectiveInput.bodyDirectionOnly
    : effectiveInput.bodyValue;

  return (
    <Screen contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        style={styles.backRow}
        hitSlop={8}
      >
        <ChevronLeft size={18} color={Q.color.mute} />
        <Text style={styles.mute}>Back</Text>
      </Pressable>

      <Text style={styles.title}>Share</Text>

      <View style={styles.tabsRow}>
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(t.id)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.previewWrap}>
        <Svg
          ref={svgRef as never}
          width="100%"
          height={360}
          viewBox="0 0 1080 1350"
        >
          <Rect width="1080" height="1350" fill={Q.color.bg} />
          <Rect
            x="48"
            y="48"
            width="984"
            height="1254"
            rx="28"
            fill="none"
            stroke={Q.color.line}
            strokeWidth="2"
          />
          <SvgText x="84" y="138" fill={accent} fontSize="32" fontWeight="600">
            {`Compass · ${effectiveInput.type}`}
          </SvgText>
          <SvgText x="84" y="250" fill={Q.color.ink} fontSize="72" fontWeight="600">
            {effectiveInput.title}
          </SvgText>
          {effectiveInput.subtitle ? (
            <SvgText x="84" y="320" fill={Q.color.mute} fontSize="34">
              {effectiveInput.subtitle}
            </SvgText>
          ) : null}
          {bodyDisplay ? (
            <SvgText x="84" y="420" fill={accent} fontSize="48" fontWeight="600">
              {bodyDisplay}
            </SvgText>
          ) : null}
          {effectiveInput.stats.slice(0, 4).map((s, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const x = col === 0 ? 84 : 564;
            const y = 600 + row * 220;
            return (
              <React.Fragment key={`${s.label}-${idx}`}>
                <Rect
                  x={x}
                  y={y}
                  width="432"
                  height="176"
                  rx="18"
                  fill={Q.color.surface}
                  stroke={Q.color.line}
                  strokeWidth="2"
                />
                <SvgText x={x + 32} y={y + 58} fill={accent} fontSize="28" fontWeight="500">
                  {s.label}
                </SvgText>
                <SvgText x={x + 32} y={y + 128} fill={Q.color.ink} fontSize="54" fontWeight="600">
                  {s.value}
                </SvgText>
              </React.Fragment>
            );
          })}
          <Line x1="84" y1="1180" x2="996" y2="1180" stroke={Q.color.line} strokeWidth="2" />
          <SvgText x="84" y="1244" fill={Q.color.ink} fontSize="34" fontWeight="600">
            GymOS
          </SvgText>
          <SvgText x="996" y="1244" textAnchor="end" fill={Q.color.mute} fontSize="26">
            Private · Local only
          </SvgText>
        </Svg>
      </View>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleLabel}>Hide body numbers</Text>
        <Switch
          accessibilityLabel="Hide body numbers"
          value={hideBodyNumbers}
          onValueChange={setHideBodyNumbers}
        />
      </View>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleLabel}>Include photo</Text>
        <Switch
          accessibilityLabel="Include photo"
          value={includePhoto}
          onValueChange={setIncludePhoto}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share card"
        disabled={sharing}
        onPress={() => void handleShare()}
        style={[styles.primaryBtn, { backgroundColor: accent }]}
      >
        <Text style={styles.primaryBtnText}>{sharing ? "Preparing…" : "Share"}</Text>
      </Pressable>

      <Text style={styles.footer}>
        Nothing leaves your phone until you tap.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: Q.space[4] },
  backRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  title: { ...Q.type.titleLarge, color: Q.accent.brass },
  tabsRow: { flexDirection: "row", flexWrap: "wrap", gap: Q.space[2] },
  tab: {
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.md,
    paddingHorizontal: Q.space[3],
    paddingVertical: Q.space[2],
  },
  tabActive: { borderColor: Q.accent.brass, backgroundColor: Q.tint.brass },
  tabText: { ...Q.type.captionMedium, color: Q.color.mute },
  tabTextActive: { color: Q.accent.brass },
  previewWrap: {
    borderWidth: 1,
    borderColor: Q.color.line,
    borderRadius: Q.radius.lg,
    overflow: "hidden",
    backgroundColor: Q.color.bg,
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: Q.space[2],
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  toggleLabel: { ...Q.type.body, color: Q.color.ink },
  primaryBtn: {
    borderRadius: Q.radius.md,
    paddingVertical: Q.space[3],
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  primaryBtnText: { ...Q.type.bodyMedium, color: Q.color.bg },
  footer: { ...Q.type.caption, color: Q.color.mute, textAlign: "center" },
  mute: { ...Q.type.body, color: Q.color.mute },
});
