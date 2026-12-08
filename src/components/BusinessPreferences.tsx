"use client";
import { createContext, useContext } from "react";
import { defaultAppearance, type Appearance, type BusinessMode } from "@/lib/business-preferences";
export type Preferences = { permissions?:string[]; appointmentScope?:string; appointmentsEnabled: boolean; currency?: string; businessMode: BusinessMode; appearance: Appearance; logoSize: number; logoUrl: string | null; role: string; timezone: string };
export const BusinessPreferencesContext = createContext<Preferences>({ appointmentsEnabled: true, businessMode: "BOTH", appearance: defaultAppearance, logoSize: 44, logoUrl: null, role: "STAFF", timezone: "America/Bogota" });
export const useBusinessPreferences = () => useContext(BusinessPreferencesContext);
