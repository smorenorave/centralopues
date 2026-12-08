"use client";

import { CustomerAppointmentHistory } from "./CustomerAppointmentHistory";
import { CustomerFields } from "./CustomerFields";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Trash2, Edit3, Mail, Phone, Plus, Search, UserRound, UsersRound } from "lucide-react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { useBusinessMoney } from "./useBusinessMoney";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { Modal } from "./Modal";
import { PageHeader } from "./PageHeader";
import { ImportXmlLink } from "./ImportXmlLink";

type Customer = { id: string; name: string; phone: string|null; email: string|null; document: string|null; notes: string|null; appointmentCount: number; purchaseCount: number; totalPurchased: number; lastPurchase: string|null };
const empty = { name: "", phone: "", email: "", document: "", notes: "" };

export function CustomersManager() {
  const [historyId,setHistoryId] = useState<string|null>(null);
  const formatMoney = useBusinessMoney();
  const [customers, setCustomers] = useState<Customer[]>([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(""); const [selected, setSelected] = useState<Customer|null>(null); const [open, setOpen] = useState(false); const [form, setForm] = useState(empty); const [message, setMessage] = useState(""); const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(new Set<string>());
  const [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => { setLoading(true); try { setCustomers(await fetchJson<Customer[]>("/api/customers?directory=all")); } catch (error) { setMessage(error instanceof Error ? error.message : "Error al cargar clientes"); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => customers.filter((customer) => `${customer.name} ${customer.phone ?? ""} ${customer.email ?? ""} ${customer.document ?? ""}`.toLowerCase().includes(search.toLowerCase())), [customers, search]);
  function create() { setSelected(null); setForm(empty); setMessage(""); setOpen(true); }
  function edit(customer: Customer) { setSelected(customer); setForm({ name: customer.name, phone: customer.phone ?? "", email: customer.email ?? "", document: customer.document ?? "", notes: customer.notes ?? "" }); setMessage(""); setOpen(true); }
  async function save(event: FormEvent) { event.preventDefault(); setSaving(true); setMessage(""); try { await fetchJson(selected ? `/api/customers/${selected.id}` : "/api/customers", jsonRequest(selected ? "PATCH" : "POST", form)); setOpen(false); await load(); } catch (error) { setMessage(error instanceof Error ? error.message : "Error al guardar"); } finally { setSaving(false); } }
  const pageSize = 48;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(shown.length / pageSize) - 1));
  const visible = shown.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  function toggle(id: string) {
    setChecked(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  async function remove(ids: string[], label: string) {
    if (!confirm(`¿Eliminar ${label} de la lista de clientes activos? Se conservará su historial.`)) return;
    setDeleting(true);
    setMessage("");
    setNotice("");
    try {
      const { count } = await fetchJson<{ count: number }>("/api/customers", jsonRequest("DELETE", { ids }));
      const removed = new Set(ids);
      setCustomers(previous => previous.filter(customer => !removed.has(customer.id)));
      setChecked(previous => new Set([...previous].filter(id => !removed.has(id))));
      setNotice(`Clientes eliminados de la lista: ${count}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Error al eliminar clientes");
    } finally { setDeleting(false); }
  }
  if (loading) return <LoadingState label="Cargando clientes…"/>;
  return <>
  <PageHeader eyebrow="Relaciones" title="Clientes" description="Contactos, compras y citas." actions={<div className="page-button-group"><ImportXmlLink type="CUSTOMER"/><button className="button primary" onClick={create}><Plus size={18}/>Nuevo cliente</button></div>}/>
  {message && !open && <div className="alert danger">{message}</div>}
  <section className="summary-strip"><div><UsersRound size={20}/><span><strong>{customers.length}</strong> clientes activos</span></div><div><UserRound size={20}/><span><strong>{customers.filter((c) => c.purchaseCount > 1).length}</strong> clientes con compras recurrentes</span></div><div><strong>{formatMoney(customers.reduce((sum,c) => sum+c.totalPurchased,0))}</strong><span>valor histórico</span></div></section>
  <section className="toolbar"><label className="search-box"><Search size={18}/><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); setChecked(new Set()); }} placeholder="Buscar por nombre, teléfono, correo o documento…"/></label></section>
  {notice && <p role="status">{notice}</p>}
  {shown.length > 0 && <section className="toolbar">
    <label><input type="checkbox" disabled={deleting} checked={checked.size === shown.length}
      ref={input => { if (input) input.indeterminate = checked.size > 0 && checked.size < shown.length; }}
      onChange={event => setChecked(event.target.checked ? new Set(shown.map(customer => customer.id)) : new Set())}/>
      Seleccionar todos ({shown.length})</label>
    <button className="button secondary" disabled={!checked.size || deleting} onClick={() => void remove([...checked], `${checked.size} clientes`)}>Eliminar seleccionados ({checked.size})</button>
  </section>}
  {shown.length ? <div className="card-directory">{visible.map((customer) => <article key={customer.id} className="contact-card"><header><input type="checkbox" aria-label={`Seleccionar a ${customer.name}`} disabled={deleting} checked={checked.has(customer.id)} onChange={() => toggle(customer.id)}/><span className="contact-avatar">{customer.name.slice(0,2).toUpperCase()}</span><div><h3>{customer.name}</h3><small>{customer.document || "Sin documento"}</small></div><div className="row-actions"><button title="Editar" onClick={() => edit(customer)}><Edit3 size={17}/></button><button title="Eliminar cliente" disabled={deleting} onClick={() => void remove([customer.id], customer.name)}><Trash2 size={17}/></button></div></header><div className="contact-details">{customer.phone && <span><Phone size={15}/>{customer.phone}</span>}{customer.email && <span><Mail size={15}/>{customer.email}</span>}{!customer.phone && !customer.email && <span className="muted">Sin datos de contacto</span>}</div><div className="contact-metrics"><span><small>Total comprado</small><strong>{formatMoney(customer.totalPurchased)}</strong></span><span><small>Compras registradas</small><strong>{customer.purchaseCount}</strong></span><span><small>Última compra</small><strong>{customer.lastPurchase ? new Date(customer.lastPurchase).toLocaleDateString("es-CO") : "—"}</strong></span></div>{customer.notes && <p className="contact-note">{customer.notes}</p>}<button className="button secondary" onClick={() => setHistoryId(customer.id)}>Ver ficha, bonos y citas ({customer.appointmentCount})</button></article>)}</div> : <EmptyState icon={UsersRound} title="No encontramos clientes" description="Cambia la búsqueda o agrega el primer cliente." action={<button className="button primary" onClick={create}><Plus size={17}/>Crear cliente</button>}/>}
  {shown.length > pageSize && <nav className="toolbar" aria-label="Páginas de clientes">
    <button className="button secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Anterior</button>
    <span>Página {currentPage + 1} de {Math.ceil(shown.length / pageSize)}</span>
    <button className="button secondary" disabled={(currentPage + 1) * pageSize >= shown.length} onClick={() => setPage(currentPage + 1)}>Siguiente</button>
  </nav>}
  <Modal open={open} onClose={() => setOpen(false)} title={selected ? "Editar cliente" : "Nuevo cliente"} description="Guarda solo los datos útiles para atenderlo mejor."><form className="form-grid" onSubmit={save}>{message && <div className="alert danger span-2">{message}</div>}<CustomerFields value={form} onChange={setForm}/><div className="form-actions span-2"><button type="button" className="button secondary" onClick={() => setOpen(false)}>Cancelar</button><button className="button primary" disabled={saving}>{saving ? "Guardando…" : "Guardar cliente"}</button></div></form></Modal><Modal open={!!historyId} onClose={()=>setHistoryId(null)} title="Ficha individual del cliente" description={customers.find(c => c.id === historyId)?.name} size="wide">{historyId && <CustomerAppointmentHistory customerId={historyId}/>}</Modal></>;
}
