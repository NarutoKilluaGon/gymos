import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";
import { Q } from "@/constants/quiet";

/**
 * Root HTML shell for Expo Router static web builds.
 * Declares `color-scheme: dark` explicitly so Chromium/mobile browsers do not
 * apply auto-dark-mode inversion to light/ivory buttons on dark backgrounds.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en" style={{ colorScheme: "dark" }}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content={Q.color.bg} />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              :root { color-scheme: dark; }
              html, body { background-color: ${Q.color.bg}; color: ${Q.color.ink}; margin: 0; padding: 0; }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
