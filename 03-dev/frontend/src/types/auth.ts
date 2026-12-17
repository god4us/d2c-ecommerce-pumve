export type UserRole = "CUSTOMER" | "ADMIN";

export interface User {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  hasGoogleAuth?: boolean;
  createdAt: string;
}

export interface AuthPayload {
  token: string;
  user: User;
  isNewUser?: boolean;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  phone: string;
}

export interface UpdateProfileInput {
  fullName: string;
  phone: string;
}
