// THIS FILE IS READ ONLY. Do not touch this file unless you are correctly adding a new auth provider in accordance to the vly auth documentation

import { convexAuth } from "@convex-dev/auth/server";
import { emailOtp } from "./auth/emailOtp";
import { Password } from "@convex-dev/auth/providers/Password";

/**
 * Registered-account authentication with password and email OTP support.
 *
 * LifeLink uses passwordless email verification as the primary flow, with password
 * as an alternative sign-in method. All sessions come from authenticated accounts.
 */
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [emailOtp, Password()],
});
