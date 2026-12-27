import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { StyleSheet, TextInput, type TextInputProps } from "react-native";

import { Field } from "@/components/workouts/forge-ui";
import { Q } from "@/constants/quiet";
import { round1 } from "@/services/forge/load";

export type DraftRegistry = {
  register: (commit: () => void) => () => void;
  flushAll: () => void;
};

export function createDraftRegistry(): DraftRegistry {
  const fields = new Set<() => void>();

  return {
    register: (commit) => {
      fields.add(commit);

      return () => {
        fields.delete(commit);
      };
    },
    flushAll: () => {
      for (const commit of [...fields]) commit();
    },
  };
}

export const DraftContext = createContext<DraftRegistry | null>(null);

export const DraftScope = DraftContext.Provider;

export function NumberField({
  value,
  placeholder,
  decimal,
  max,
  label,
  onCommit,
}: {
  value: number | undefined;
  placeholder: string;
  decimal?: boolean;
  /** Optional safety ceiling; values above this are clamped on commit. */
  max?: number;
  label: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const onCommitRef = useRef(onCommit);
  const decimalRef = useRef(decimal);
  const maxRef = useRef(max);
  const registry = useContext(DraftContext);
  const shown = draft ?? (value ? String(round1(value)) : "");

  useEffect(() => {
    onCommitRef.current = onCommit;
    decimalRef.current = decimal;
    maxRef.current = max;
  });

  const commit = useCallback(() => {
    const text = draftRef.current;

    if (text === null) return;

    draftRef.current = null;
    setDraft(null);

    const parsed = Number(text.replace(",", "."));

    if (text.trim() === "") {
      onCommitRef.current(0);
    } else if (Number.isFinite(parsed)) {
      const cap = maxRef.current;
      const bounded = cap !== undefined && parsed > cap ? cap : parsed;
      onCommitRef.current(
        decimalRef.current
          ? bounded
          : Math.max(0, Math.round(bounded)),
      );
    }
  }, []);

  useEffect(() => registry?.register(commit), [registry, commit]);
  useEffect(() => commit, [commit]);

  return (
    <TextInput
      accessibilityLabel={label}
      value={shown}
      placeholder={placeholder}
      placeholderTextColor={Q.color.mute}
      selectionColor={Q.accent.ember}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      onChangeText={(text) => {
        draftRef.current = text;
        setDraft(text);
      }}
      onBlur={commit}
      onEndEditing={commit}
      selectTextOnFocus
      style={styles.numberInput}
    />
  );
}

export function DraftTextField({
  value,
  onCommit,
  heading,
  ...input
}: Omit<
  TextInputProps,
  "value" | "defaultValue" | "onChangeText" | "onBlur" | "onEndEditing"
> & {
  value: string;
  onCommit: (text: string) => void;
  heading?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const onCommitRef = useRef(onCommit);
  const registry = useContext(DraftContext);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  const commit = useCallback(() => {
    const text = draftRef.current;

    if (text === null) return;

    draftRef.current = null;
    setDraft(null);
    onCommitRef.current(text);
  }, []);

  useEffect(() => registry?.register(commit), [registry, commit]);
  useEffect(() => commit, [commit]);

  const props: TextInputProps = {
    ...input,
    value: draft ?? value,
    onChangeText: (text) => {
      draftRef.current = text;
      setDraft(text);
    },
    onBlur: commit,
    onEndEditing: commit,
  };

  return heading ? <Field label={heading} {...props} /> : <TextInput {...props} />;
}

const styles = StyleSheet.create({
  numberInput: {
    width: 68,
    height: 44,
    borderRadius: 12,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    color: Q.color.ink,
    textAlign: "center",
    fontSize: 16,
    fontFamily: Q.font.sansMedium,
    fontWeight: "500",
  },
});
