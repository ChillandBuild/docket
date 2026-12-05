import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { SNAPSHOT_NOTE } from "~~/hooks/docket/useDocket";

/** Shown whenever the page is displaying recorded data, or live data that has stopped updating. */
export const SnapshotBanner = ({ show, stale = false }: { show: boolean; stale?: boolean }) =>
  show || stale ? (
    <div role="status" className="alert alert-warning text-sm">
      <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
      <span>{show ? SNAPSHOT_NOTE : "Live updates paused: the agent stopped answering. Showing the last data it sent."}</span>
    </div>
  ) : null;

/** A failed load with nothing to show instead. */
export const LoadError = ({ message }: { message: string }) => (
  <div role="alert" className="alert alert-error text-sm">
    <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
    <span>{message}</span>
  </div>
);
