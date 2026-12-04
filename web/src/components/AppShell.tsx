import {
  BellRing,
  CalendarDays,
  CreditCard,
  History,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  Music2,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { cn } from "../lib/cn";
import { Avatar } from "./ui";

const adminNav = [
  { to: "/", label: "Panoramica", icon: LayoutDashboard, end: true },
  { to: "/members", label: "Membri", icon: Users },
  { to: "/periods", label: "Periodi", icon: CalendarDays },
  { to: "/payments", label: "Pagamenti", icon: CreditCard },
  { to: "/reports", label: "Segnalazioni", icon: Inbox },
  { to: "/reminders", label: "Solleciti", icon: BellRing },
  { to: "/emails", label: "Email", icon: Mail },
  { to: "/settings", label: "Impostazioni", icon: Settings },
];

const memberNav = [
  { to: "/me", label: "La mia situazione", icon: Wallet, end: true },
  { to: "/me/history", label: "Storico", icon: History },
];

function ThemeToggle() {
  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute("data-theme") ?? "dark",
  );

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("sfd-theme", next);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      onClick={toggle}
      title={theme === "dark" ? "Tema chiaro" : "Tema scuro"}
      aria-label={theme === "dark" ? "Attiva tema chiaro" : "Attiva tema scuro"}
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const items = user?.role === "ADMIN" ? adminNav : memberNav;

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <span
          className="flex h-10 w-10 items-center justify-center rounded-xl"
          style={{ background: "var(--brand)", color: "var(--brand-contrast)" }}
        >
          <Music2 className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-tight">Spotify Family</p>
          <p className="truncate text-[11px]" style={{ color: "var(--muted)" }}>
            {user?.role === "ADMIN" ? "Dashboard admin" : "Area membro"}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3" aria-label="Navigazione principale">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className="nav-link"
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t p-3" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center gap-2 rounded-xl px-2 py-2">
          <Avatar name={user?.name ?? "?"} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold">{user?.name}</p>
            <p className="truncate text-[11px]" style={{ color: "var(--muted)" }}>
              {user?.email}
            </p>
          </div>
          <ThemeToggle />
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={handleLogout}
            title="Esci"
            aria-label="Esci"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside
        className="sticky top-0 hidden h-screen border-r lg:block"
        style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}
      >
        <SidebarContent />
      </aside>

      <div className="min-w-0">
        <header
          className="sticky top-0 z-30 flex items-center gap-3 border-b px-4 py-3 backdrop-blur lg:hidden"
          style={{
            borderColor: "var(--border)",
            background: "color-mix(in srgb, var(--bg) 88%, transparent)",
          }}
        >
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setDrawerOpen(true)}
            aria-label="Apri menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: "var(--brand)", color: "var(--brand-contrast)" }}
          >
            <Music2 className="h-4 w-4" />
          </span>
          <p className="text-sm font-extrabold tracking-tight">Spotify Family</p>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            className={cn("absolute inset-y-0 left-0 w-[280px] border-r")}
            style={{ background: "var(--bg-soft)", borderColor: "var(--border)" }}
          >
            <button
              type="button"
              className="btn btn-ghost btn-icon absolute right-2 top-3"
              onClick={() => setDrawerOpen(false)}
              aria-label="Chiudi menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
