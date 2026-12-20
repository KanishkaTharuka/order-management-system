export const APP_NAME = 'PrivateProfit';
export const APP_SHORT_NAME = 'PrivateProfit';
export const APP_SELLER_BRAND = 'KaniBiz';
export const APP_VERSION = '0.1.0';

export const ORDER_STATUSES = [
  'PENDING',
  'CONTACTING_CUSTOMER',
  'CONFIRMED',
  'DISPATCHED',
  'RETURNED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  CONTACTING_CUSTOMER: 'Contacting Customer',
  CONFIRMED: 'Confirmed',
  DISPATCHED: 'Dispatched',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
};

export const RETURN_CONDITIONS = ['RESELLABLE', 'DAMAGED'] as const;

export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];

export const RETURN_CONDITION_LABELS: Record<ReturnCondition, string> = {
  RESELLABLE: 'Resellable',
  DAMAGED: 'Damaged',
};

export const ORDER_PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'] as const;

export type OrderPriority = (typeof ORDER_PRIORITIES)[number];

export const ORDER_PRIORITY_LABELS: Record<OrderPriority, string> = {
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export const CALL_OUTCOMES = [
  'NONE',
  'ANSWERED',
  'NO_ANSWER',
  'NUMBER_UNAVAILABLE',
  'CALL_BACK_LATER',
  'CUSTOMER_REQUESTED_CHANGES',
  'OTHER',
] as const;

export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  NONE: 'Not Called Yet',
  ANSWERED: 'Answered',
  NO_ANSWER: 'No Answer',
  NUMBER_UNAVAILABLE: 'Number Unavailable',
  CALL_BACK_LATER: 'Call Back Later',
  CUSTOMER_REQUESTED_CHANGES: 'Customer Requested Changes',
  OTHER: 'Other',
};

export const ORDER_SORT_OPTIONS = [
  'NEWEST',
  'OLDEST',
  'HIGH_PRIORITY_FIRST',
  'LOW_PRIORITY_FIRST',
  'RECENTLY_UPDATED',
] as const;

export type OrderSortOption = (typeof ORDER_SORT_OPTIONS)[number];

export const DEFAULT_BACKEND_HOST = '127.0.0.1';
export const DEFAULT_BACKEND_PORT = 43110;
export const DEFAULT_REFRESH_INTERVAL_MS = 8000;
export const RETURN_RATE_ALERT_THRESHOLD_PCT = 20;
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;
