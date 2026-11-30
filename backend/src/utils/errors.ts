// Error codes are stable identifiers the frontend uses for translation. See docs/api.

export interface ErrorDetail {
  field?: string;
  code: string;
  message?: string;
}

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (code: string, message: string, details?: ErrorDetail[]) =>
  new AppError(400, code, message, details);

export const unauthorized = (code = "UNAUTHORIZED", message = "Authentication required") =>
  new AppError(401, code, message);

export const forbidden = (code = "FORBIDDEN", message = "You do not have permission to perform this action") =>
  new AppError(403, code, message);

export const notFound = (entity: string) => new AppError(404, "NOT_FOUND", `${entity} not found`);

export const conflict = (code: string, message: string, details?: ErrorDetail[]) =>
  new AppError(409, code, message, details);
