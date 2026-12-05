import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: [
          '"Instrument Serif"',
          '"Noto Serif SC"',
          "Georgia",
          "serif",
        ],
        sans: [
          '"Plus Jakarta Sans"',
          '"Noto Sans SC"',
          "ui-sans-serif",
          "-apple-system",
          "sans-serif",
        ],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        paper: {
          DEFAULT: "#F6F3EC",
          card: "#FBF9F4",
          warm: "#EFEAE0",
          deep: "#E6E0D3",
        },
        ink: {
          DEFAULT: "#161513",
          soft: "#3A3732",
          muted: "#746E64",
        },
        "stone-muted": "#9A9387",
        obsidian: {
          DEFAULT: "#151412",
          elevated: "#201E1B",
          border: "#2E2B27",
        },
        hairline: {
          DEFAULT: "#E4DFD4",
          strong: "#CFC8B8",
        },
        vermilion: {
          DEFAULT: "#D9411E",
          deep: "#B83214",
          soft: "#FCECE7",
        },
        verdigris: {
          DEFAULT: "#1B7A56",
          soft: "#E6F4EE",
        },
        ochre: {
          DEFAULT: "#C47F17",
          soft: "#FDF4E3",
        },
        cobalt: {
          DEFAULT: "#2452B3",
          soft: "#EAF0FC",
        },
      },
      boxShadow: {
        editorial: "0 1px 2px rgba(22, 21, 19, 0.04), 0 8px 24px -12px rgba(22, 21, 19, 0.08)",
        "editorial-hover": "0 2px 4px rgba(22, 21, 19, 0.06), 0 16px 36px -14px rgba(22, 21, 19, 0.14)",
        "obsidian-float": "0 24px 64px -16px rgba(14, 13, 11, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.06)",
      },
      animation: {
        "reveal-up": "revealUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both",
        "fade-in": "fadeIn 0.25s ease-out both",
        "stamp-in": "stampIn 0.4s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
      keyframes: {
        revealUp: {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        stampIn: {
          from: { opacity: "0", transform: "scale(1.18) rotate(-6deg)" },
          to: { opacity: "1", transform: "scale(1) rotate(-3deg)" },
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};

export default config;
