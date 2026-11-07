"use client";
import { formatMoney } from "@/lib/money";
import { useBusinessPreferences } from "./BusinessPreferences";

export function useBusinessMoney() {
  const { currency = "COP" } = useBusinessPreferences();
  return (value: number | string, overrideCurrency = currency) => formatMoney(value, overrideCurrency);
}
