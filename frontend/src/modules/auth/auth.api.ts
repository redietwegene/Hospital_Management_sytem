import { api } from "../../services/http/client";
import type { Session } from "../../types/api";

export const authApi = {
  login: (username: string, password: string) => api.post<Session>("/auth/login", { username, password }),
  logout: () => api.post<void>("/auth/logout"),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post<Session>("/auth/change-password", { currentPassword, newPassword }),
  selectLocation: (locationId: string) => api.post<Omit<Session, "refreshToken">>("/auth/location", { locationId }),
};
