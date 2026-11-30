import { AsyncLocalStorage } from "node:async_hooks";

// Per-request data available anywhere in the call stack (used by the audit log),
// so services don't need to receive the Express request.
export interface RequestContext {
  requestId: string;
  ip?: string;
  userAgent?: string;
  userId?: string;
  locationId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const runWithContext = <T>(context: RequestContext, fn: () => T) => storage.run(context, fn);

export const getContext = (): RequestContext | undefined => storage.getStore();

export const setContextUser = (userId: string, locationId?: string) => {
  const context = storage.getStore();
  if (context) {
    context.userId = userId;
    context.locationId = locationId;
  }
};
