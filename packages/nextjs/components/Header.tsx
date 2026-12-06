"use client";

import React, { useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bars3Icon } from "@heroicons/react/24/outline";
import { useOutsideClick } from "~~/hooks/scaffold-hbar";

type HeaderMenuLink = {
  label: string;
  href: string;
};

// The scaffold's Debug and Block Explorer pages still exist at /debug and /blockexplorer, just not in the nav.
export const menuLinks: HeaderMenuLink[] = [
  { label: "Check a token", href: "/#check" },
  { label: "Cases", href: "/#cases" },
  { label: "Replays", href: "/replays" },
  { label: "Proof", href: "/proof" },
  { label: "Docs", href: "/docs" },
];

export const HeaderMenuLinks = () => {
  const pathname = usePathname();

  return (
    <>
      {menuLinks.map(({ label, href }) => {
        const isActive =
          href === "/#cases" ? pathname.startsWith("/case") : !href.startsWith("/#") && pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              className={`${
                isActive ? "text-base-content" : "text-base-content/60 hover:text-base-content"
              } px-3 py-2.5 text-sm transition-colors rounded-md`}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </>
  );
};

/**
 * Site header
 */
export const Header = () => {
  const burgerMenuRef = useRef<HTMLDetailsElement>(null);
  useOutsideClick(burgerMenuRef, () => {
    burgerMenuRef?.current?.removeAttribute("open");
  });

  return (
    <header className="sticky top-0 z-20 border-b border-base-300 bg-base-200/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-5">
        <div className="flex items-center gap-2">
          <details className="dropdown lg:hidden" ref={burgerMenuRef}>
            <summary className="btn btn-ghost btn-sm px-2" aria-label="menu">
              <Bars3Icon className="h-5 w-5" />
            </summary>
            <ul
              className="menu dropdown-content mt-3 w-52 rounded-box border border-base-300 bg-base-100 p-2 shadow-sm"
              onClick={() => burgerMenuRef?.current?.removeAttribute("open")}
            >
              <HeaderMenuLinks />
            </ul>
          </details>
          <Link href="/" className="flex items-center gap-2.5">
            <span className="relative h-6 w-6">
              <Image alt="" className="dark:hidden" fill src="/Hedera-Icon-Dark.svg" />
              <Image alt="" className="hidden dark:block" fill src="/Hedera-Icon-White.svg" />
            </span>
            <span className="text-[15px] font-medium tracking-tight">Docket</span>
          </Link>
          <ul className="ml-6 hidden items-center gap-1 lg:flex">
            <HeaderMenuLinks />
          </ul>
        </div>
        <Link
          href="/proof"
          className="mono flex items-center gap-2 rounded-md border border-base-300 px-2.5 py-1 text-[11px] text-base-content/60 hover:text-base-content"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />
          <span className="hidden sm:inline">testnet + Sepolia · </span>STAGED demo
        </Link>
      </div>
    </header>
  );
};
