import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type BloodBankMe = NonNullable<FunctionReturnType<typeof api.profiles.me>>;
export type BloodBankOrg = BloodBankMe["organization"] | undefined;
export type BloodBankUser = BloodBankMe["user"];

export type BloodBankTab =
  | "overview"
  | "requests"
  | "new"
  | "inventory"
  | "camps"
  | "donors"
  | "audit";

export type NavigateBloodBank = (tab: BloodBankTab) => void;

export const today = () => new Date().toISOString().slice(0, 10);
export const plusDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
