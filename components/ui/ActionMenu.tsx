"use client";

import React, { useId, useRef } from "react";
import Link from "next/link";
import { Ellipsis, type LucideIcon } from "lucide-react";

export interface ActionMenuItem {
  label: string;
  icon: LucideIcon;
  onSelect?: () => void;
  href?: string;
  newTab?: boolean;
  tone?: "danger";
}

const MENU_WIDTH = 240;
const EDGE = 8;

/** Overflow actions for a row or card. The native popover sits in the top layer, so no container can clip it. */
export function ActionMenu({
  label,
  items,
  icon: TriggerIcon = Ellipsis,
}: {
  label: string;
  items: ActionMenuItem[];
  icon?: LucideIcon;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const place = (event: React.ToggleEvent<HTMLDivElement>) => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (event.newState !== "open" || !menu || !trigger) return;
    const rect = trigger.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = rect.bottom + 4;
    const top = below + height > window.innerHeight - EDGE ? Math.max(EDGE, rect.top - height - 4) : below;
    const left = Math.min(Math.max(EDGE, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - EDGE);
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
    menu.style.visibility = "visible";
    menu.querySelector<HTMLElement>("button, a")?.focus();
  };

  const close = () => menuRef.current?.hidePopover();
  const itemClass = (tone?: "danger") =>
    `flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors ${
      tone === "danger"
        ? "text-brand-danger hover:bg-brand-danger/10 active:bg-brand-danger/15"
        : "text-brand-text hover:bg-brand-text/5 active:bg-brand-text/10"
    }`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={id}
        aria-label={label}
        title={label}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-brand-muted transition-colors hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10 md:h-9 md:w-9"
      >
        <TriggerIcon className="h-5 w-5" aria-hidden="true" />
      </button>
      <div
        ref={menuRef}
        id={id}
        popover="auto"
        onToggle={place}
        style={{ width: MENU_WIDTH, visibility: "hidden" }}
        className="fixed inset-auto m-0 rounded-xl border border-brand-border bg-brand-surface p-1.5 text-brand-text shadow-lg"
      >
        {items.map(({ label: itemLabel, icon: Icon, onSelect, href, newTab, tone }) => {
          const content = (
            <>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {itemLabel}
            </>
          );
          return href ? (
            <Link
              key={itemLabel}
              href={href}
              onClick={close}
              className={itemClass(tone)}
              {...(newTab ? { target: "_blank", rel: "noreferrer" } : {})}
            >
              {content}
            </Link>
          ) : (
            <button
              key={itemLabel}
              type="button"
              className={itemClass(tone)}
              onClick={() => {
                close();
                onSelect?.();
              }}
            >
              {content}
            </button>
          );
        })}
      </div>
    </>
  );
}
