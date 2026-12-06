import React, { createContext, useContext, useEffect, useState } from 'react';

type GlassTheme = 'light' | 'dark';

interface ThemeContextValue {
  theme: GlassTheme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {}
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<GlassTheme>(() => {
    const saved = localStorage.getItem('matibox_glass_theme_v2');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  });

  useEffect(() => {
    localStorage.setItem('matibox_glass_theme_v2', theme);
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('theme-dark', 'dark');
      root.classList.remove('theme-light');
    } else {
      root.classList.add('theme-light');
      root.classList.remove('theme-dark', 'dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F17' : '#F4F5F7');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      <div className={`app-canvas ${theme === 'dark' ? 'theme-dark dark' : 'theme-light'}`}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useGlassTheme = () => useContext(ThemeContext);
