import React from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { ModulePage } from "@/components/ds/module-page";
import { GuidesBrowser } from "@/components/guides/guides-browser";
import { Q } from "@/constants/quiet";
import type { GuideCategory } from "@/data/guides";

const VALID_CATS = new Set(["all", "training", "nutrition", "recovery", "tracking"]);

export default function GuidesScreen() {
  const router = useRouter();
  const { category } = useLocalSearchParams<{ category?: string }>();
  const initialCategory =
    category && VALID_CATS.has(category)
      ? (category as "all" | GuideCategory)
      : "all";

  return (
    <ModulePage
      title="Guides"
      accentColor={Q.accent.brass}
      onBack={() => router.back()}
    >
      <GuidesBrowser
        initialCategory={initialCategory}
        onNavigate={(route) => router.push(route as never)}
      />
    </ModulePage>
  );
}
