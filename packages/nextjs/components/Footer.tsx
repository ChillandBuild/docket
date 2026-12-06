import React from "react";
import Link from "next/link";
import { SwitchTheme } from "~~/components/SwitchTheme";
import { IDS } from "~~/utils/docket/config";

/**
 * Site footer
 */
export const Footer = () => {
  return (
    <footer className="mt-16 border-t border-base-300">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm text-base-content/60">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="text-base-content">Docket</span>
          <a href={`https://hashscan.io/testnet/topic/${IDS.logTopic}`} target="_blank" rel="noopener noreferrer" className="draw py-3">
            HCS decision log
          </a>
          <a
            href={`https://hashscan.io/testnet/contract/${IDS.docketContract}`}
            target="_blank"
            rel="noopener noreferrer"
            className="draw py-3"
          >
            Docket contract
          </a>
          <Link href="/proof" className="draw py-3">
            What&apos;s real, what&apos;s staged
          </Link>
        </div>
        <div className="flex items-center gap-4">
          <span className="mono text-xs">Hedera testnet · Sepolia ENS · mainnet reads only</span>
          <SwitchTheme />
        </div>
        <p className="m-0 w-full text-xs text-base-content/45">
          Claude mark: Gil Barbara&apos;s logos (CC0). Brand marks belong to their owners.
        </p>
      </div>
    </footer>
  );
};
