import type { Preview } from "@storybook/nextjs-vite";
// Te same style (Tailwind + kolory gry) co w aplikacji
import "../src/app/globals.css";

const preview: Preview = {
  parameters: {
    layout: "padded",
    backgrounds: {
      options: {
        space: { name: "Space (game background)", value: "#060a14" },
      },
    },
  },
  initialGlobals: { backgrounds: { value: "space" } },
};

export default preview;
