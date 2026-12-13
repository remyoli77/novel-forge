import type { Config } from 'tailwindcss';

/**
 * Lumen v3 — AI-Native UI tokens
 * See design-system/lumen/MASTER.md
 */
export default {
  content: ['./src/renderer/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg-base)',
        mist: 'var(--bg-mist)',
        glass: 'var(--glass-bg)',
        ink: {
          900: 'var(--ink-900)',
          600: 'var(--ink-600)',
          400: 'var(--ink-400)',
          300: 'var(--ink-300)'
        },
        primary: {
          DEFAULT: 'var(--primary)',
          soft: 'var(--primary-soft)',
          glow: 'var(--primary-glow)',
          deep: 'var(--primary-deep)'
        },
        secondary: 'var(--secondary)',
        accent: {
          DEFAULT: 'var(--accent)',
          soft: 'var(--accent-soft)',
          deep: 'var(--accent-deep)'
        },
        destructive: 'var(--destructive)',
        ring: 'var(--ring)'
      },
      fontFamily: {
        display: ['Inter', '"Inter Tight"', '"PingFang SC"', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"PingFang SC"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Fira Code"', 'Consolas', 'monospace']
      },
      borderRadius: {
        '2xl': '12px',
        '3xl': '16px',
        '4xl': '24px'
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
        glass: 'var(--glass-shadow)',
        'glass-lg': 'var(--glass-shadow-lg)',
        'glass-inset': 'var(--glass-inset)',
        primary: '0 8px 24px rgba(124, 58, 237, 0.32)',
        'primary-glow': '0 0 0 4px rgba(124, 58, 237, 0.16), 0 8px 24px rgba(124, 58, 237, 0.28)',
        accent: '0 8px 24px rgba(236, 72, 153, 0.32)'
      },
      backdropBlur: {
        glass: '20px',
        'glass-lg': '32px'
      },
      transitionTimingFunction: {
        soft: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)'
      },
      transitionDuration: {
        DEFAULT: '200ms'
      },
      keyframes: {
        drift: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(40px, -30px) scale(1.08)' },
          '66%': { transform: 'translate(-30px, 40px) scale(0.95)' }
        },
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        bubbleIn: {
          '0%': { opacity: '0', transform: 'translateY(6px) scale(0.98)', filter: 'blur(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)', filter: 'blur(0)' }
        },
        caret: {
          '0%, 50%': { opacity: '1' },
          '51%, 100%': { opacity: '0' }
        },
        pulseDot: {
          '0%, 100%': { transform: 'scale(1)', opacity: '1' },
          '50%': { transform: 'scale(1.4)', opacity: '0.6' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        morphIn: {
          '0%': { opacity: '0', transform: 'scale(0.94)' },
          '100%': { opacity: '1', transform: 'scale(1)' }
        }
      },
      animation: {
        drift: 'drift 32s ease-in-out infinite',
        'drift-slow': 'drift 56s ease-in-out infinite',
        fadeUp: 'fadeUp 480ms var(--ease-soft) both',
        bubbleIn: 'bubbleIn 360ms var(--ease-soft) both',
        caret: 'caret 1s steps(2) infinite',
        pulseDot: 'pulseDot 1.4s ease-in-out infinite',
        shimmer: 'shimmer 2.4s linear infinite',
        morphIn: 'morphIn 280ms var(--ease-soft) both'
      }
    }
  },
  plugins: []
} satisfies Config;