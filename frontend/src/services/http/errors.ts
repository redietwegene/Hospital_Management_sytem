import type { ApiErrorDetail } from "../../types/api";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Message suitable for showing to the user, whatever was thrown.
export const errorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.code === "VALIDATION_ERROR" && error.details.length > 0) {
      return error.details.map((d) => (d.field ? `${d.field}: ${d.message ?? d.code}` : (d.message ?? d.code))).join("\n");
    }
    return error.message;
  }
  if (error instanceof TypeError) return "Cannot reach the server. Check the network connection.";
  return "Something went wrong";
};
