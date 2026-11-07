"use client";
export type CustomerDraft = { name: string; phone: string; email: string; document: string; notes: string };
export const emptyCustomer: CustomerDraft = { name: "", phone: "", email: "", document: "", notes: "" };
export function CustomerFields({ value, onChange }: { value: CustomerDraft; onChange: (v: CustomerDraft) => void }) {
  return <>{([['name','Nombre *'],['phone','Teléfono'],['email','Correo'],['document','Documento']] as const).map(([key,label]) => <label className={`field ${key === 'name' ? 'span-2' : ''}`} key={key}><span>{label}</span><input type={key === 'email' ? 'email' : 'text'} required={key === 'name'} value={value[key]} onChange={e => onChange({...value,[key]:e.target.value})}/></label>)}<label className="field span-2"><span>Notas</span><textarea value={value.notes} onChange={e => onChange({...value, notes:e.target.value})}/></label></>;
}
