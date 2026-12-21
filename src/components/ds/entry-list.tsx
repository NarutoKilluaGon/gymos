import React from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { Q } from "@/constants/quiet";

export type EntryListItem = {
  id: string;
  title: string;
  sub?: string;
  value?: string | number;
  valueSub?: string;
  onPress?: () => void;
  actions?: React.ReactNode;
};

export type EntryListProps = {
  items: EntryListItem[];
  emptyMessage?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function EntryList({
  items,
  emptyMessage,
  style,
  testID,
}: EntryListProps) {
  if (items.length === 0) {
    if (!emptyMessage) return null;
    return (
      <View style={[styles.emptyContainer, style]} testID={testID}>
        <Text style={styles.emptyText}>{emptyMessage}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, style]} testID={testID}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        const RowComponent = item.onPress ? Pressable : View;

        return (
          <View key={item.id} style={styles.itemWrapper}>
            <RowComponent
              onPress={item.onPress}
              style={({ pressed }: { pressed?: boolean } = {}) => [
                styles.row,
                pressed && styles.rowPressed,
              ]}
              accessibilityRole={item.onPress ? "button" : undefined}
            >
              <View style={styles.leftCol}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                {item.sub ? (
                  <Text style={styles.sub} numberOfLines={1}>
                    {item.sub}
                  </Text>
                ) : null}
              </View>

              <View style={styles.rightCol}>
                {item.value !== undefined ? (
                  <Text style={styles.value} numberOfLines={1}>
                    {item.value}
                  </Text>
                ) : null}
                {item.valueSub ? (
                  <Text style={styles.valueSub} numberOfLines={1}>
                    {item.valueSub}
                  </Text>
                ) : null}
                {item.actions ? (
                  <View style={styles.actionsContainer}>{item.actions}</View>
                ) : null}
              </View>
            </RowComponent>
            {!isLast ? <View style={styles.hairline} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: "100%",
  },
  itemWrapper: {
    width: "100%",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Q.space[3],
    minHeight: 52,
  },
  rowPressed: {
    opacity: 0.7,
  },
  leftCol: {
    flex: 1,
    paddingRight: Q.space[3],
  },
  title: {
    fontFamily: Q.font.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "500",
    color: Q.color.ink,
  },
  sub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Q.color.mute,
    marginTop: 2,
  },
  rightCol: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  value: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  valueSub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    color: Q.color.mute,
    marginTop: 2,
  },
  actionsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: Q.space[3],
    marginTop: 4,
  },
  hairline: {
    height: 1,
    backgroundColor: Q.color.line,
    width: "100%",
  },
  emptyContainer: {
    paddingVertical: Q.space[6],
    alignItems: "center",
  },
  emptyText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    textAlign: "center",
  },
});
