"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { showLabel?: string };

export function PasswordInput({ showLabel = "contraseña", ...props }: Props) {
  const [visible, setVisible] = useState(false);
  return <span className="password-field">
    <input {...props} type={visible ? "text" : "password"}/>
    <button
      type="button"
      onClick={() => setVisible((current) => !current)}
      aria-label={`${visible ? "Ocultar" : "Mostrar"} ${showLabel}`}
      title={`${visible ? "Ocultar" : "Mostrar"} ${showLabel}`}
    >{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
  </span>;
}
