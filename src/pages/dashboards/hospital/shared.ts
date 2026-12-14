import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type HospitalMe = NonNullable<FunctionReturnType<typeof api.profiles.me>>;
export type HospitalOrg = HospitalMe["organization"] | undefined;
export type HospitalUser = HospitalMe["user"];

export type HospitalTab =
  | "overview"
  | "requests"
  | "new"
  | "storage"
  | "availability"
  | "tokens"
  | "doctors"
  | "patient-records"
  | "profile";

export type NavigateHospital = (tab: HospitalTab) => void;

export const today = () => new Date().toISOString().slice(0, 10);
export const plusDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
