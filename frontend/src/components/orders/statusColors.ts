import { OrderStatus } from '@privateprofit/shared';

export interface StatusColorTokens {
  row: string;
  rowSelected: string;
  borderLeft: string;
  stickyOverlay: string;
  badge: string;
  dot: string;
}

export const statusColors: Record<OrderStatus, StatusColorTokens> = {
  PENDING: {
    row: 'bg-amber-500/[0.08] hover:bg-amber-500/[0.15] dark:bg-amber-400/[0.13] dark:hover:bg-amber-400/[0.21]',
    rowSelected:
      'bg-amber-500/[0.18] dark:bg-amber-400/[0.24] ring-1 ring-inset ring-amber-500/40 dark:ring-amber-400/45',
    borderLeft: 'border-l-[3px] border-l-amber-500 dark:border-l-amber-400',
    stickyOverlay:
      'before:bg-amber-500/[0.08] group-hover:before:bg-amber-500/[0.15] dark:before:bg-amber-400/[0.13] dark:group-hover:before:bg-amber-400/[0.21]',
    badge:
      'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300',
    dot: 'bg-amber-500 dark:bg-amber-400',
  },
  CONTACTING_CUSTOMER: {
    row: 'bg-sky-500/[0.08] hover:bg-sky-500/[0.15] dark:bg-sky-400/[0.13] dark:hover:bg-sky-400/[0.21]',
    rowSelected:
      'bg-sky-500/[0.18] dark:bg-sky-400/[0.24] ring-1 ring-inset ring-sky-500/40 dark:ring-sky-400/45',
    borderLeft: 'border-l-[3px] border-l-sky-500 dark:border-l-sky-400',
    stickyOverlay:
      'before:bg-sky-500/[0.08] group-hover:before:bg-sky-500/[0.15] dark:before:bg-sky-400/[0.13] dark:group-hover:before:bg-sky-400/[0.21]',
    badge:
      'border-sky-300/80 bg-sky-50 text-sky-800 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-300',
    dot: 'bg-sky-500 dark:bg-sky-400',
  },
  CONFIRMED: {
    row: 'bg-indigo-500/[0.08] hover:bg-indigo-500/[0.15] dark:bg-indigo-400/[0.13] dark:hover:bg-indigo-400/[0.21]',
    rowSelected:
      'bg-indigo-500/[0.18] dark:bg-indigo-400/[0.24] ring-1 ring-inset ring-indigo-500/40 dark:ring-indigo-400/45',
    borderLeft: 'border-l-[3px] border-l-indigo-500 dark:border-l-indigo-400',
    stickyOverlay:
      'before:bg-indigo-500/[0.08] group-hover:before:bg-indigo-500/[0.15] dark:before:bg-indigo-400/[0.13] dark:group-hover:before:bg-indigo-400/[0.21]',
    badge:
      'border-indigo-300/80 bg-indigo-50 text-indigo-800 dark:border-indigo-700/60 dark:bg-indigo-950/50 dark:text-indigo-300',
    dot: 'bg-indigo-500 dark:bg-indigo-400',
  },
  DISPATCHED: {
    row: 'bg-emerald-500/[0.08] hover:bg-emerald-500/[0.15] dark:bg-emerald-400/[0.13] dark:hover:bg-emerald-400/[0.21]',
    rowSelected:
      'bg-emerald-500/[0.18] dark:bg-emerald-400/[0.24] ring-1 ring-inset ring-emerald-500/40 dark:ring-emerald-400/45',
    borderLeft: 'border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400',
    stickyOverlay:
      'before:bg-emerald-500/[0.08] group-hover:before:bg-emerald-500/[0.15] dark:before:bg-emerald-400/[0.13] dark:group-hover:before:bg-emerald-400/[0.21]',
    badge:
      'border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  RETURNED: {
    row: 'bg-orange-500/[0.08] hover:bg-orange-500/[0.15] dark:bg-orange-400/[0.13] dark:hover:bg-orange-400/[0.21]',
    rowSelected:
      'bg-orange-500/[0.18] dark:bg-orange-400/[0.24] ring-1 ring-inset ring-orange-500/40 dark:ring-orange-400/45',
    borderLeft: 'border-l-[3px] border-l-orange-500 dark:border-l-orange-400',
    stickyOverlay:
      'before:bg-orange-500/[0.08] group-hover:before:bg-orange-500/[0.15] dark:before:bg-orange-400/[0.13] dark:group-hover:before:bg-orange-400/[0.21]',
    badge:
      'border-orange-300/80 bg-orange-50 text-orange-800 dark:border-orange-700/60 dark:bg-orange-950/50 dark:text-orange-300',
    dot: 'bg-orange-500 dark:bg-orange-400',
  },
  CANCELLED: {
    row: 'bg-slate-500/[0.08] hover:bg-slate-500/[0.14] dark:bg-slate-400/[0.12] dark:hover:bg-slate-400/[0.19]',
    rowSelected:
      'bg-slate-500/[0.17] dark:bg-slate-400/[0.22] ring-1 ring-inset ring-slate-500/40 dark:ring-slate-400/45',
    borderLeft: 'border-l-[3px] border-l-slate-400 dark:border-l-slate-500',
    stickyOverlay:
      'before:bg-slate-500/[0.08] group-hover:before:bg-slate-500/[0.14] dark:before:bg-slate-400/[0.12] dark:group-hover:before:bg-slate-400/[0.19]',
    badge:
      'border-slate-300/80 bg-slate-100 text-slate-700 dark:border-slate-700/60 dark:bg-slate-800/70 dark:text-slate-300',
    dot: 'bg-slate-400 dark:bg-slate-500',
  },
};
