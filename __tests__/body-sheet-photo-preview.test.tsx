import { createElement } from "react";

import { BodySheet } from "@/components/quick-add/body-sheet";
import { addProgressPhoto } from "@/storage/repositories/progress-photos";

jest.mock("expo-image", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");

  const Image = (props: Record<string, unknown>) =>
    React.createElement(View, props, null);
  Image.displayName = "MockExpoImage";

  return { Image };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const MockExpoImage = require("expo-image").Image;

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file:///tmp/picked-photo.jpg" }],
  })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock("@/storage/repositories/progress-photos", () => ({
  addProgressPhoto: jest.fn(),
}));

/* eslint-disable @typescript-eslint/no-require-imports */
// react-test-renderer ships with jest-expo (no @types), so load it untyped.
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => void | Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const addPhoto = addProgressPhoto as jest.Mock;

type Renderer = { root: any; unmount: () => void };

async function renderPhotoTab(): Promise<Renderer> {
  let renderer: Renderer | undefined;

  await act(async () => {
    renderer = TestRenderer.create(
      createElement(BodySheet, {
        visible: true,
        initialTab: "photo",
        onClose: jest.fn(),
      }),
    );
  });

  return renderer!;
}

const press = (renderer: Renderer, label: string) =>
  act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });

const preview = (renderer: Renderer) =>
  renderer.root.findAllByType(MockExpoImage);

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Body sheet photo flow", () => {
  it("shows nothing to save before a photo is picked", async () => {
    const renderer = await renderPhotoTab();

    expect(preview(renderer)).toHaveLength(0);
    expect(addPhoto).not.toHaveBeenCalled();
  });

  it("previews the picked photo before it is committed", async () => {
    const renderer = await renderPhotoTab();

    await press(renderer, "Choose from library");

    const [image] = preview(renderer);
    expect(image).toBeDefined();
    expect(image.props.source).toEqual({ uri: "file:///tmp/picked-photo.jpg" });
    // Selecting alone must not write anything.
    expect(addPhoto).not.toHaveBeenCalled();
  });

  it("discards the selection when the user removes it", async () => {
    const renderer = await renderPhotoTab();

    await press(renderer, "Choose from library");
    expect(preview(renderer)).toHaveLength(1);

    await press(renderer, "Remove selected photo");

    expect(preview(renderer)).toHaveLength(0);
    expect(addPhoto).not.toHaveBeenCalled();
  });

  it("saves the previewed photo once, with the chosen pose", async () => {
    addPhoto.mockResolvedValue({ id: "p1", uri: "file:///stored/p1.jpg" });
    const renderer = await renderPhotoTab();

    await press(renderer, "Choose from library");
    await press(renderer, "Save photo");

    expect(addPhoto).toHaveBeenCalledTimes(1);
    expect(addPhoto).toHaveBeenCalledWith(
      expect.objectContaining({ uri: "file:///tmp/picked-photo.jpg", pose: "front" }),
    );
  });

  it("ignores a second tap while the first save is still in flight", async () => {
    let release: (value: unknown) => void = () => undefined;
    addPhoto.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const renderer = await renderPhotoTab();

    await press(renderer, "Choose from library");

    // Two taps before the copy finishes: one photo, one record.
    await act(async () => {
      renderer.root.findByProps({ accessibilityLabel: "Save photo" }).props.onPress();
      renderer.root.findByProps({ accessibilityLabel: "Save photo" }).props.onPress();
    });

    await act(async () => {
      release({ id: "p1", uri: "file:///stored/p1.jpg" });
    });

    expect(addPhoto).toHaveBeenCalledTimes(1);
  });
});
