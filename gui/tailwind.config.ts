import tailwindcssAnimate from "tailwindcss-animate";
import type { Config } from "tailwindcss";

const withOpacity =
	(variable: string, fallback?: string) =>
	({ opacityValue }: { opacityValue?: string }) => {
		if (opacityValue !== undefined) {
			return `hsl(var(${variable}) / ${opacityValue})`;
		}

		if (fallback) {
			const fallbackValue = fallback.startsWith('--') ? `var(${fallback})` : fallback;
			return `hsl(var(${variable}) / ${fallbackValue})`;
		}

		return `hsl(var(${variable}))`;
	};

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				night: 'rgb(var(--accent-solid) / <alpha-value>)',
				'on-night': 'rgb(var(--on-accent) / <alpha-value>)',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))',
					glow: 'hsl(var(--primary-glow))'
				},
				ink: {
					DEFAULT: withOpacity('--ink', '--ink-opacity'),
					light: withOpacity('--ink-light', '--ink-light-opacity')
				},
				paper: 'hsl(var(--paper))',
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				terminal: {
					DEFAULT: 'hsl(var(--terminal))',
					border: 'hsl(var(--terminal-border))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				}
			},
			backdropBlur: {
				xs: '2px',
			},
			backgroundImage: {
				'gradient-primary': 'var(--gradient-primary)',
				'gradient-overlay': 'var(--gradient-overlay)',
			},
			boxShadow: {
				'ink': 'var(--shadow-ink)',
				'ink-lift': '0 18px 45px hsl(var(--ink) / 0.25)',
				'paper': 'var(--shadow-paper)',
			},
			fontFamily: {
				'cursive': ['Dancing Script', 'cursive'],
				'serif': ['Newsreader', 'serif'],
			},
			transitionProperty: {
				'smooth': 'var(--transition-smooth)',
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out'
			}
		}
	},
	plugins: [tailwindcssAnimate],
} satisfies Config;
