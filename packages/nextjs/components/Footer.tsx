import React from "react";
import Link from "next/link";
import { CurrencyDollarIcon } from "@heroicons/react/24/outline";
import { SwitchTheme } from "~~/components/SwitchTheme";
import { useFetchHbarPrice } from "~~/hooks/scaffold-hbar";
import { IDS } from "~~/utils/docket/config";

/**
 * Site footer
 */
export const Footer = () => {
  const { price: nativeCurrencyPrice } = useFetchHbarPrice();

  return (
    <div className="min-h-0 py-5 px-1 mb-11 lg:mb-0">
      <div>
        <div className="fixed flex justify-between items-center w-full z-10 p-4 bottom-0 left-0 pointer-events-none">
          <div className="flex flex-col md:flex-row gap-2 pointer-events-auto">
            {nativeCurrencyPrice > 0 && (
              <div>
                <div className="btn btn-primary btn-sm font-normal gap-1 cursor-auto">
                  <CurrencyDollarIcon className="h-4 w-4" />
                  <span>{nativeCurrencyPrice.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
          <SwitchTheme className="pointer-events-auto" />
        </div>
      </div>
      <div className="w-full">
        <ul className="menu menu-horizontal w-full">
          <div className="flex flex-wrap justify-center items-center gap-3 text-sm w-full text-base-content/60">
            <a
              href={`https://hashscan.io/testnet/topic/${IDS.logTopic}`}
              target="_blank"
              rel="noopener noreferrer"
              className="link hover:text-primary"
            >
              HCS log
            </a>
            <span className="opacity-30">|</span>
            <a
              href={`https://hashscan.io/testnet/contract/${IDS.docketContract}`}
              target="_blank"
              rel="noopener noreferrer"
              className="link hover:text-primary"
            >
              Docket contract
            </a>
            <span className="opacity-30">|</span>
            <Link href="/proof" className="link hover:text-primary">
              What&apos;s real, what&apos;s staged
            </Link>
          </div>
        </ul>
      </div>
    </div>
  );
};
