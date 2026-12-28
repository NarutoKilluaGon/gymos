import React, { useEffect as mockUseEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import SupplementsScreen from "@/app/supplements";
import { getSupplements } from "@/storage/repositories/supplements";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useFocusEffect: (callback: () => void) => mockUseEffect(callback, [callback]),
}));

type Node = { props: { placeholder?: string; contextText?: string; onContextPress?: () => void; onPress?: () => Promise<void>; onChangeText?: (text: string) => void; children?: string }; findAll: (predicate: (node: Node) => boolean) => Node[] };
type Renderer = { root: Node; unmount: () => void };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { create, act } = require("react-test-renderer") as {
  create: (element: React.ReactElement) => Renderer;
  act: (callback: () => unknown) => Promise<void>;
};

test("opens, fills and saves a supplement through the shared sheet", async () => {
  await AsyncStorage.clear();
  let view: Renderer | undefined;
  await act(async () => { view = create(<SupplementsScreen />); });
  const root = view!.root;
  await act(async () => root.findAll(n => n.props.contextText === "+ Add")[0].props.onContextPress?.());
  await act(async () => root.findAll(n => n.props.placeholder === "Name (e.g. Creatine)")[0].props.onChangeText?.("Creatine"));
  await act(async () => root.findAll(n => n.props.placeholder === "Dose (e.g. 5g, optional)")[0].props.onChangeText?.("5 g"));
  const button = root.findAll(n => Boolean(n.props.onPress) && n.findAll(child => child.props.children === "Add").length > 0)[0];
  expect(button).toBeDefined();
  await act(async () => button.props.onPress?.());
  expect(await getSupplements()).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Creatine", dosage: "5 g" })]));
  await act(async () => view?.unmount());
});
