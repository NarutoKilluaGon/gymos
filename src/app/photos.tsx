import { Redirect } from "expo-router";

/** Photos are merged into the unified Body & Photos screen with measurement captions. */
export default function PhotosRedirect() {
  return <Redirect href={"/body?tab=photos" as never} />;
}
