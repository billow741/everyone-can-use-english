import { createContext, useContext, useEffect, useState } from "react";

type Theme = "dark" | "light" | "system";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  colorScheme?: Omit<Theme, "system">;
  setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
  theme: "light",
  setTheme: () => null,
};

export const ThemeProviderContext =
  createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "vite-ui-theme",
  ...props
}: ThemeProviderProps) {
  // 深色模式半成品（2026-12-11 Roger 定 A）：强制浅色，忽略存量/系统深色，开关已隐藏
  const [theme, setTheme] = useState<Theme>("light");
  const [colorScheme, setColorScheme] = useState<Omit<Theme, "system">>();

  useEffect(() => {
    const root = window.document.documentElement;

    root.classList.remove("light", "dark");

    root.classList.add("light");
    root.style.colorScheme = "light";
    setColorScheme("light");
  }, [theme]);

  const value = {
    theme,
    colorScheme,
    setTheme: (_theme: Theme) => {
      // 强制浅色期间忽略切换请求（深色全量做完再恢复）
      localStorage.setItem(storageKey, "light");
      setTheme("light");
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider");

  return context;
};
