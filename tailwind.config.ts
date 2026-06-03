import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1e2528",
        paper: "#f7f5ef",
        line: "#d8d4c9",
        accent: "#1f7a68",
        warning: "#b76b2b"
      },
      boxShadow: {
        focus: "0 0 0 3px rgba(31, 122, 104, 0.18)"
      }
    }
  },
  plugins: []
};

export default config;
