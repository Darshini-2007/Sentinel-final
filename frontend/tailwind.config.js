/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        midnight: "#06080f",
        abyss: "#0c1324",
        glow: "#2ee7ff",
        ice: "#8bd5ff"
      },
      boxShadow: {
        glass: "0 8px 32px rgba(0, 0, 0, 0.35)",
        neon: "0 0 30px rgba(46, 231, 255, 0.35)"
      },
      backdropBlur: {
        glass: "16px"
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-8px)" }
        },
        pulseGlow: {
          "0%, 100%": { opacity: 0.6 },
          "50%": { opacity: 1 }
        }
      },
      animation: {
        float: "float 6s ease-in-out infinite",
        glow: "pulseGlow 4s ease-in-out infinite"
      }
    }
  },
  plugins: [require("@tailwindcss/forms")]
};
