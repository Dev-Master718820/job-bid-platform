"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { CurrentAccount } from "@job-bid/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  ChevronDown,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { AppearanceSettings } from "./appearance-settings";
import { Brand } from "./brand";
import { Button, cn } from "@/components/ui/primitives";
import { browserAuth } from "@/lib/supabase/browser";

const Account = createContext<CurrentAccount | null>(null);
export function useAccount() {
  const account = useContext(Account);
  if (!account) throw new Error("The authenticated account is unavailable");
  return account;
}
const links = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Profile", href: "/profiles", icon: UserRound },
  { title: "Job Tracker", href: "/job-tracker", icon: ListChecks },
  { title: "Resume Generator", href: "/resume-generator", icon: FileText },
  { title: "Job Board", href: "/job-board", icon: BriefcaseBusiness },
  { title: "Admin", href: "/admin", icon: ShieldCheck, admin: true },
];

export function AppShell({
  account,
  children,
}: {
  account: CurrentAccount;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const query = useQueryClient();
  const title =
    links.find(
      ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
    )?.title ?? "Job Bid";
  const initials =
    account.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "U";

  async function signOut() {
    setSigningOut(true);
    try {
      const { error } = await browserAuth().auth.signOut({ scope: "local" });
      if (error) throw error;
      query.clear();
      router.replace("/signin");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Account.Provider value={account}>
      <div className={cn("app-shell", collapsed && "is-collapsed")}>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        {mobile && (
          <button
            className="mobile-backdrop"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          />
        )}
        <aside
          className={cn("sidebar", mobile && "sidebar-mobile-open")}
          aria-label="Application sidebar"
        >
          <div className="sidebar-brand">
            <Link href="/dashboard" onClick={() => setMobile(false)}>
              <Brand compact={collapsed && !mobile} />
            </Link>
            <Button
              flavor="ghost"
              className="mobile-close icon-button"
              aria-label="Close navigation"
              onClick={() => setMobile(false)}
            >
              <X size={19} />
            </Button>
          </div>
          <nav className="sidebar-nav" aria-label="Main navigation">
            {links
              .filter((item) => !item.admin || account.role === "admin")
              .map(({ title: label, href, icon: Icon }) => {
                const active =
                  pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    href={href}
                    key={href}
                    title={collapsed ? label : undefined}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobile(false)}
                    className={cn(active && "nav-active")}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                  </Link>
                );
              })}
          </nav>
          <div className="sidebar-bottom">
            <Button
              className="sidebar-toggle"
              flavor="ghost"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen size={19} />
              ) : (
                <PanelLeftClose size={19} />
              )}
              <span>Collapse sidebar</span>
            </Button>
          </div>
        </aside>
        <div className="shell-main">
          <header className="app-header">
            <div className="header-route">
              <Button
                flavor="ghost"
                className="mobile-menu icon-button"
                aria-label="Open navigation"
                aria-expanded={mobile}
                onClick={() => setMobile(!mobile)}
              >
                <Menu size={21} />
              </Button>
              <span>{title}</span>
            </div>
            <div className="header-actions">
              <AppearanceSettings />
              <Dropdown.Root>
                <Dropdown.Trigger asChild>
                  <Button
                    flavor="ghost"
                    className="account-trigger"
                    aria-label="Account menu"
                  >
                    <span className="avatar">{initials}</span>
                    <span className="account-label">
                      <strong>{account.name}</strong>
                      <small>{account.role}</small>
                    </span>
                    <ChevronDown size={15} className="muted" />
                  </Button>
                </Dropdown.Trigger>
                <Dropdown.Portal>
                  <Dropdown.Content
                    className="dropdown"
                    align="end"
                    sideOffset={8}
                  >
                    <Dropdown.Label className="dropdown-label">
                      {account.email}
                    </Dropdown.Label>
                    <Dropdown.Separator className="dropdown-separator" />
                    <Dropdown.Item
                      className="dropdown-item"
                      disabled={signingOut}
                      onSelect={() => void signOut()}
                    >
                      <LogOut size={16} /> Sign out
                    </Dropdown.Item>
                  </Dropdown.Content>
                </Dropdown.Portal>
              </Dropdown.Root>
            </div>
          </header>
          <main id="main-content" className="app-content">
            {children}
          </main>
        </div>
      </div>
    </Account.Provider>
  );
}

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-header">
      <h1>{title}</h1>
      {children}
    </div>
  );
}
