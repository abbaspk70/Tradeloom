import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { LoginCredentials, SignupData, UpdateProfileData } from '@/types';

// Auth API
export const authApi = {
  // A session only when the shop is approved at once; otherwise it waits for approval
  signup: (data: SignupData) =>
    fetchParsed(Contracts.SignupResultSchema, '/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: LoginCredentials) =>
    fetchParsed(Contracts.TokenResponseSchema, '/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  me: (token: string) =>
    fetchParsed(Contracts.CurrentUserResponseSchema, '/auth/me', { token }),

  refresh: (refreshToken: string) =>
    fetchParsed(Contracts.TokenResponseSchema, '/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  forgotPassword: (email: string) =>
    fetchParsed(Contracts.MessageResponseSchema, '/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    fetchParsed(Contracts.MessageResponseSchema, '/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  // The confirm link's page (docs/design/onboarding.md OB1)
  verifyEmail: (token: string) =>
    fetchParsed(Contracts.VerifyEmailResultSchema, '/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  // Send again: by address, answers the same whether or not one was sent
  resendVerification: (email: string) =>
    fetchParsed(Contracts.MessageResponseSchema, '/auth/verify-email/resend', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  updateProfile: (token: string, data: UpdateProfileData) =>
    fetchParsed(Contracts.UserResponseSchema, '/auth/profile', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  // Settings → Profile → Your data (docs/design/personal-data.md → A person's own data)
  myData: (token: string) => fetchParsed(Contracts.MyDataResponseSchema, '/auth/me/data', { token }),

  deleteMyAccount: (token: string, password: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, '/auth/me/delete', {
      method: 'POST',
      token,
      body: JSON.stringify({ password }),
    }),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    fetchParsed(Contracts.MessageResponseSchema, '/auth/password', {
      method: 'PUT',
      token,
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};
