import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { SNAPSHOT_NOTE } from "~~/hooks/docket/useDocket";

/** Shown whenever the page is displaying recorded data instead of live data. */
export const SnapshotBanner = ({ show }: { show: boolean }) =>
  show ? (
    <div role="status" className="alert alert-warning text-sm">
      <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
      <span>{SNAPSHOT_NOTE}</span>
    </div>
  ) : null;

/** A failed load with nothing to show instead. */
export const LoadError = ({ message }: { message: string }) => (
  <div role="alert" className="alert alert-error text-sm">
    <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
    <span>{message}</span>
  </div>
);
